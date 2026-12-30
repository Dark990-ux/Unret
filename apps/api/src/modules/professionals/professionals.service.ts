import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, ProfileVisibility } from '@prisma/client';
import { CITIES, MATCH_WEIGHTS } from '@unret/shared';
import { AuditService } from '../../common/audit.service';
import { haversineKm } from '../../common/geo';
import { pageResult } from '../../common/pagination';
import { PrismaService } from '../../common/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { CategoriesService } from '../categories/categories.service';
import { StorageService } from '../files/storage.service';
import { phoneMissing } from '../phone/phone-rules';
import { ContactsService } from '../contacts/contacts.module';
import { OnboardDto, PortfolioDto, SearchQuery, ServiceItemDto, UpdateProfileDto } from './professionals.dto';

export interface Badges {
  identity: boolean;
  business: boolean;
  qualifications: { categoryId: string | null; name: string }[];
  additional: boolean;
}

/** Bayesian-smoothed rating so one 5★ review does not outrank fifty 4.8★ reviews. */
export function smoothedRating(avg: number, count: number, prior = 4.0, weight = 3) {
  return (prior * weight + avg * count) / (weight + count);
}

@Injectable()
export class ProfessionalsService {
  constructor(
    private prisma: PrismaService,
    private categories: CategoriesService,
    private availability: AvailabilityService,
    private storage: StorageService,
    private audit: AuditService,
    private contacts: ContactsService,
  ) {}

  // ───────── Onboarding & editing ─────────

  async onboard(userId: string, dto: OnboardDto) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, include: { professional: true, country: true } });
    if (user.professional) throw new ConflictException('You already have a professional profile');
    if (dto.accountType === 'COMPANY' && (!dto.businessName || !dto.registrationNumber))
      throw new BadRequestException('Company accounts require a business name and registration number');
    const other = dto.otherService?.trim();
    if (!dto.categoryIds.length && !other) throw new BadRequestException('Choose at least one service, or describe yours under "Other service"');
    for (const id of dto.categoryIds) await this.categories.getForCountry(id, user.countryCode);
    const otherCat = other ? await this.prisma.serviceCategory.findUnique({ where: { slug: 'other' } }) : null;
    const serviceRows = dto.categoryIds.filter((id) => id !== otherCat?.id).map((categoryId) => ({ categoryId, customName: null as string | null }));
    if (other && otherCat) serviceRows.push({ categoryId: otherCat.id, customName: other });

    const pro = await this.prisma.$transaction(async (tx) => {
      let companyId: string | undefined;
      if (dto.accountType === 'COMPANY') {
        const company = await tx.company.create({
          data: {
            ownerUserId: userId, legalName: dto.businessName!, displayName: dto.businessName!,
            registrationCountry: user.countryCode, registrationNumber: dto.registrationNumber!,
            members: { create: { userId, role: 'OWNER' } },
          },
        });
        companyId = company.id;
      }
      const p = await tx.professionalProfile.create({
        data: {
          userId, accountType: dto.accountType, businessName: dto.businessName, city: dto.city,
          baseLat: dto.lat, baseLng: dto.lng, serviceRadiusKm: dto.serviceRadiusKm ?? 25,
          remoteAvailable: dto.remoteAvailable ?? false, countryCode: user.countryCode,
          timezone: user.country.defaultTimezone, languages: [user.preferredLanguage], companyId,
          services: {
            create: serviceRows.map((s, i) => ({ categoryId: s.categoryId, customName: s.customName, currency: user.country.currency, isPrimary: i === 0 })),
          },
        },
      });
      await this.audit.log({ actorId: userId, action: 'professional.onboard', entityType: 'ProfessionalProfile', entityId: p.id, metadata: { accountType: dto.accountType } }, tx);
      return p;
    });
    await this.recomputeVisibility(pro.id);
    return this.getMine(pro.id);
  }

  async update(pid: string, dto: UpdateProfileDto) {
    // The public profile is seen before any job: contact details go through UNRET.
    const owner = (await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, select: { userId: true } })).userId;
    dto = (await this.contacts.cleanFields(dto, ['headline', 'biography', 'businessName'] as any, owner, 'profile')).value;
    await this.prisma.professionalProfile.update({ where: { id: pid }, data: dto });
    await this.recomputeVisibility(pid);
    return this.getMine(pid);
  }

  async setServices(pid: string, items: ServiceItemDto[]) {
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, include: { user: { include: { country: true } } } });
    const ids = new Set<string>();
    for (const s of items) {
      if (ids.has(s.categoryId)) throw new BadRequestException('Duplicate service category');
      ids.add(s.categoryId);
      const { required } = await this.categories.getForCountry(s.categoryId, pro.countryCode);
      if (s.instantBook) {
        if (s.pricingType !== 'FIXED' || !s.indicativePriceMinor) throw new BadRequestException('"Book now" needs a fixed price for the service');
        if (!s.durationMinutes || s.durationMinutes % 30) throw new BadRequestException('"Book now" needs how long the job takes (in steps of 30 minutes)');
        if (required.length) {
          const ok = await this.prisma.verification.findMany({ where: { professionalId: pid, status: 'APPROVED', type: { in: required }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] }, select: { type: true, categoryId: true } });
          if (required.some((type) => !ok.some((v) => v.type === type && (type !== 'QUALIFICATION' || v.categoryId === null || v.categoryId === s.categoryId))))
            throw new BadRequestException('"Book now" is available for this service once your qualification is verified');
        }
      }
    }
    for (const s of items) s.description = (await this.contacts.clean(s.description, pro.userId, 'profile.service')).text || s.description;
    const primaryIdx = Math.max(items.findIndex((s) => s.isPrimary), 0);
    await this.prisma.$transaction([
      this.prisma.professionalService.deleteMany({ where: { professionalId: pid, categoryId: { notIn: [...ids] } } }),
      ...items.map((s, i) =>
        this.prisma.professionalService.upsert({
          where: { professionalId_categoryId: { professionalId: pid, categoryId: s.categoryId } },
          create: { professionalId: pid, categoryId: s.categoryId, description: s.description, pricingType: s.pricingType, indicativePriceMinor: s.indicativePriceMinor, currency: pro.user.country.currency, isPrimary: i === primaryIdx, customName: s.customName?.trim() || null, instantBook: !!s.instantBook, durationMinutes: s.durationMinutes ?? null },
          update: { description: s.description, pricingType: s.pricingType, indicativePriceMinor: s.indicativePriceMinor ?? null, isPrimary: i === primaryIdx, customName: s.customName?.trim() || null, instantBook: !!s.instantBook, durationMinutes: s.durationMinutes ?? null },
        }),
      ),
    ]);
    await this.recomputeVisibility(pid);
    return this.getMine(pid);
  }

  async addPortfolio(userId: string, pid: string, dto: PortfolioDto) {
    this.storage.assertOwned(dto.fileKey, userId, 'portfolio');
    const count = await this.prisma.portfolioItem.count({ where: { professionalId: pid } });
    if (count >= 50) throw new BadRequestException('Portfolio limit reached (50 items)');
    const item = await this.prisma.portfolioItem.create({ data: { ...dto, professionalId: pid } });
    return { ...item, url: this.storage.signedUrl(item.fileKey) };
  }

  async removePortfolio(pid: string, id: string) {
    const item = await this.prisma.portfolioItem.findFirst({ where: { id, professionalId: pid } });
    if (!item) throw new NotFoundException();
    await this.prisma.portfolioItem.delete({ where: { id } });
    await this.storage.remove(item.fileKey);
    if (item.beforeFileKey) await this.storage.remove(item.beforeFileKey);
    return { ok: true };
  }

  // ───────── Dashboard (Home of the professional app) ─────────

  /**
   * What a professional needs when opening the app: today's visits, the week ahead, money earned,
   * how their offers do, and the latest review. Days are counted in the professional's time zone.
   */
  async dashboard(pid: string) {
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, select: { timezone: true, avgResponseMinutes: true, ratingAvg: true, ratingCount: true, completedJobs: true } });
    const tz = p.timezone || 'Europe/Bucharest';
    const dayOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const now = new Date();
    const today = dayOf(now);
    const days = Array.from({ length: 7 }, (_, i) => dayOf(new Date(now.getTime() + i * 864e5)));

    const [upcoming, payments, offers, review] = await Promise.all([
      this.prisma.job.findMany({
        where: { professionalId: pid, status: { in: ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS'] }, scheduledStartAt: { gte: new Date(now.getTime() - 864e5), lt: new Date(now.getTime() + 8 * 864e5) } },
        orderBy: { scheduledStartAt: 'asc' },
        select: { id: true, status: true, scheduledStartAt: true, scheduledEndAt: true, request: { select: { title: true, city: true, addressText: true } }, customer: { select: { name: true } } },
      }),
      this.prisma.payment.findMany({
        where: { job: { professionalId: pid }, status: { in: ['CONFIRMED', 'SUCCEEDED', 'RECORDED', 'PARTIALLY_REFUNDED'] }, createdAt: { gte: new Date(now.getFullYear(), now.getMonth() - 5, 1) } },
        select: { method: true, status: true, grossMinor: true, payoutMinor: true, refundedMinor: true, payoutStatus: true, currency: true, confirmedAt: true, createdAt: true },
      }),
      this.prisma.offer.findMany({ where: { professionalId: pid, createdAt: { gte: new Date(now.getTime() - 30 * 864e5) } }, select: { status: true } }),
      this.prisma.review.findFirst({ where: { professionalId: pid, status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, select: { id: true, overall: true, text: true, createdAt: true, professionalResponse: true, customer: { select: { name: true } } } }),
    ]);

    const visits = upcoming.filter((j) => j.scheduledStartAt).map((j) => ({
      id: j.id, status: j.status, startsAt: j.scheduledStartAt, endsAt: j.scheduledEndAt, day: dayOf(j.scheduledStartAt!),
      title: j.request.title, city: j.request.city, customerName: j.customer.name.split(' ')[0],
    }));

    // Money the professional received: cash/transfer confirmed by them, or paid out by UNRET (after the fee), minus refunds.
    const earned = (x: (typeof payments)[number]) => (x.method === 'PLATFORM' ? x.payoutMinor ?? 0 : x.grossMinor ?? 0) - (x.method === 'PLATFORM' ? 0 : x.refundedMinor ?? 0);
    const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const months = Array.from({ length: 6 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)));
    const byMonth = Object.fromEntries(months.map((m) => [m, 0]));
    let held = 0;
    for (const x of payments) {
      if (x.method === 'PLATFORM' && x.payoutStatus === 'HELD') { held += x.payoutMinor ?? 0; continue; }
      const k = monthKey(x.confirmedAt ?? x.createdAt);
      if (k in byMonth) byMonth[k] += earned(x);
    }
    const currency = payments[0]?.currency ?? 'RON';
    const sent = offers.length, won = offers.filter((o) => o.status === 'ACCEPTED').length;

    return {
      today, timezone: tz,
      todayVisits: visits.filter((v) => v.day === today),
      week: days.map((d) => ({ day: d, visits: visits.filter((v) => v.day === d).length })),
      nextVisit: visits.find((v) => new Date(v.startsAt!).getTime() > now.getTime() - 3600e3) ?? null,
      earnings: { currency, thisMonthMinor: byMonth[months[5]], lastMonthMinor: byMonth[months[4]], heldMinor: held, months: months.map((m) => ({ month: m, minor: byMonth[m] })) },
      offers30d: { sent, won, pending: offers.filter((o) => ['PENDING', 'MODIFICATION_REQUESTED'].includes(o.status)).length, winRate: sent ? Math.round((won / sent) * 100) : null },
      performance: { avgResponseMinutes: p.avgResponseMinutes, ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, completedJobs: p.completedJobs },
      latestReview: review ? { id: review.id, overall: review.overall, text: review.text, createdAt: review.createdAt, answered: !!review.professionalResponse, customerName: review.customer.name.split(' ')[0] } : null,
    };
  }

  // ───────── Completeness & visibility ─────────

  completeness(p: {
    services: unknown[]; baseLat: number | null; baseLng: number | null; remoteAvailable: boolean;
    headline: string | null; biography: string | null; availabilityRules: unknown[]; user: { avatarKey: string | null; phoneRequired?: boolean; phoneVerifiedAt?: Date | null };
    portfolio: unknown[];
  }) {
    const checks = [
      { key: 'phone', label: 'Phone number confirmed', essential: true, done: !phoneMissing(p.user) },
      { key: 'services', label: 'At least one service', essential: true, done: p.services.length > 0 },
      { key: 'location', label: 'Service location', essential: true, done: (p.baseLat !== null && p.baseLng !== null) || p.remoteAvailable },
      { key: 'headline', label: 'Short headline', essential: false, done: !!p.headline },
      { key: 'biography', label: 'Description of your services and experience', essential: false, done: (p.biography?.length ?? 0) >= 50 },
      { key: 'availability', label: 'Working hours', essential: false, done: p.availabilityRules.length > 0 },
      { key: 'photo', label: 'Profile photo or logo', essential: false, done: !!p.user.avatarKey },
      { key: 'portfolio', label: 'Portfolio photos', essential: false, done: p.portfolio.length > 0, optional: true },
    ];
    const required = checks.filter((c) => !c.optional);
    return { checks, percent: Math.round((checks.filter((c) => c.done).length / checks.length) * 100), essentialsDone: required.filter((c) => c.essential).every((c) => c.done), allDone: required.every((c) => c.done) };
  }

  /**
   * HIDDEN  — essentials missing: not matched, not searchable.
   * LIMITED — essentials present: receives matching requests, not listed in public search.
   * PUBLIC  — full profile (headline, description, working hours, photo): listed in search.
   */
  async recomputeVisibility(pid: string) {
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({
      where: { id: pid },
      include: { services: true, availabilityRules: true, portfolio: { take: 1 }, user: { select: { avatarKey: true, status: true, phoneRequired: true, phoneVerifiedAt: true } } },
    });
    const c = this.completeness(p);
    let visibility: ProfileVisibility = c.allDone ? 'PUBLIC' : c.essentialsDone ? 'LIMITED' : 'HIDDEN';
    if (p.user.status !== 'ACTIVE' || p.adminHiddenAt) visibility = 'HIDDEN';
    if (visibility !== p.visibility) await this.prisma.professionalProfile.update({ where: { id: pid }, data: { visibility } });
    return visibility;
  }

  // ───────── Reputation ─────────

  badges(verifications: { type: string; status: string; categoryId: string | null; expiresAt: Date | null; category?: { translations: any[]; slug: string } | null }[], locale = 'ro'): Badges {
    const valid = verifications.filter((v) => v.status === 'APPROVED' && (!v.expiresAt || v.expiresAt > new Date()));
    return {
      identity: valid.some((v) => v.type === 'IDENTITY'),
      business: valid.some((v) => v.type === 'BUSINESS'),
      // A qualification badge is only ever derived from an approved QUALIFICATION record.
      qualifications: valid
        .filter((v) => v.type === 'QUALIFICATION')
        .map((v) => ({ categoryId: v.categoryId, name: v.category ? this.categories.pickName(v.category, locale).name : 'Qualification' })),
      additional: valid.some((v) => v.type === 'ADDITIONAL'),
    };
  }

  /** Recomputes rating, job counters, response time and reliability. */
  async recomputeReputation(pid: string) {
    const [ratings, completed, cancelledByPro, responses] = await Promise.all([
      this.prisma.review.aggregate({ where: { professionalId: pid, status: 'PUBLISHED' }, _avg: { overall: true }, _count: true }),
      this.prisma.job.count({ where: { professionalId: pid, status: 'COMPLETED' } }),
      this.prisma.jobEvent.count({ where: { type: 'CANCELLED_BY_PROFESSIONAL', job: { professionalId: pid } } }),
      this.prisma.$queryRaw<{ avg: number | null }[]>`
        SELECT AVG(EXTRACT(EPOCH FROM (o."createdAt" - m."notifiedAt")) / 60)::float AS avg
        FROM "Offer" o JOIN "RequestMatch" m ON m."requestId" = o."requestId" AND m."professionalId" = o."professionalId"
        WHERE o."professionalId" = ${pid} AND m."notifiedAt" IS NOT NULL AND o."createdAt" > now() - interval '180 days'`,
    ]);
    const avgResponse = responses[0]?.avg ?? null;
    const completionRate = (completed + 3 * 0.8) / (completed + cancelledByPro + 3);
    const responseFactor = avgResponse === null ? 0.8 : avgResponse <= 60 ? 1 : avgResponse <= 240 ? 0.9 : avgResponse <= 1440 ? 0.75 : 0.6;
    await this.prisma.professionalProfile.update({
      where: { id: pid },
      data: {
        ratingAvg: Math.round((ratings._avg.overall ?? 0) * 100) / 100,
        ratingCount: ratings._count,
        completedJobs: completed,
        cancelledJobs: cancelledByPro,
        avgResponseMinutes: avgResponse === null ? null : Math.round(avgResponse),
        reliabilityScore: Math.round(completionRate * responseFactor * 1000) / 1000,
      },
    });
  }

  // ───────── Reading ─────────

  async getMine(pid: string) {
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({
      where: { id: pid },
      include: {
        services: { include: { category: { include: { translations: true } } }, orderBy: { isPrimary: 'desc' } },
        portfolio: { orderBy: { createdAt: 'desc' } },
        availabilityRules: true,
        verifications: { include: { category: { include: { translations: true } } }, orderBy: { createdAt: 'desc' } },
        company: true,
        user: { select: { name: true, avatarKey: true, preferredLanguage: true, phoneRequired: true, phoneVerifiedAt: true } },
      },
    });
    const locale = p.user.preferredLanguage;
    return {
      ...p,
      displayName: p.businessName ?? p.user.name,
      avatarUrl: this.storage.signedUrl(p.user.avatarKey),
      services: p.services.map((s) => ({ ...s, categoryName: s.customName ?? this.categories.pickName(s.category, locale).name, category: undefined })),
      portfolio: p.portfolio.map((i) => ({ ...i, url: this.storage.signedUrl(i.fileKey), beforeUrl: i.beforeFileKey ? this.storage.signedUrl(i.beforeFileKey) : null, fromJob: !!i.jobId })),
      verifications: p.verifications.map((v) => ({ id: v.id, type: v.type, status: v.status, categoryId: v.categoryId, documentName: v.documentName, reviewNote: v.reviewNote, createdAt: v.createdAt, reviewedAt: v.reviewedAt })),
      badges: this.badges(p.verifications, locale),
      completeness: this.completeness(p),
    };
  }

  async publicProfile(id: string, locale: string, viewer?: { id: string; role: string }) {
    const p = await this.prisma.professionalProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, name: true, avatarKey: true, status: true } },
        services: { include: { category: { include: { translations: true } } }, orderBy: { isPrimary: 'desc' } },
        portfolio: { orderBy: { createdAt: 'desc' }, take: 30 },
        availabilityRules: { where: { isEmergency: false }, orderBy: [{ weekday: 'asc' }, { startTime: 'asc' }] },
        verifications: { where: { status: 'APPROVED' }, include: { category: { include: { translations: true } } } },
        company: { select: { id: true, displayName: true, logoKey: true } },
        reviews: {
          where: { status: 'PUBLISHED' }, orderBy: { createdAt: 'desc' }, take: 20,
          include: { customer: { select: { name: true } }, job: { select: { request: { select: { category: { include: { translations: true } } } } } } },
        },
      },
    });
    const isOwnerOrAdmin = viewer && (viewer.role === 'ADMIN' || viewer.id === p?.user.id);
    if (!p || p.user.status !== 'ACTIVE' || (p.visibility === 'HIDDEN' && !isOwnerOrAdmin)) throw new NotFoundException('Professional not found');

    const sub = await this.prisma.review.aggregate({
      where: { professionalId: id, status: 'PUBLISHED' },
      _avg: { communication: true, quality: true, punctuality: true },
    });
    let saved = false;
    if (viewer) saved = !!(await this.prisma.savedProfessional.findUnique({ where: { userId_professionalId: { userId: viewer.id, professionalId: id } } }));

    return {
      id: p.id,
      displayName: p.businessName ?? p.user.name,
      accountType: p.accountType,
      headline: p.headline,
      biography: p.biography,
      experienceYears: p.experienceYears,
      languages: p.languages,
      city: p.city,
      countryCode: p.countryCode,
      serviceRadiusKm: p.serviceRadiusKm,
      remoteAvailable: p.remoteAvailable,
      emergencyAvailable: p.emergencyAvailable,
      acceptingRequests: p.acceptingRequests,
      timezone: p.timezone,
      avatarUrl: this.storage.signedUrl(p.user.avatarKey),
      company: p.company ? { ...p.company, logoUrl: this.storage.signedUrl(p.company.logoKey) } : null,
      services: p.services.map((s) => ({
        categoryId: s.categoryId, categorySlug: s.category.slug, categoryName: s.customName ?? this.categories.pickName(s.category, locale).name, isCustom: !!s.customName,
        description: s.description, pricingType: s.pricingType, indicativePriceMinor: s.indicativePriceMinor, currency: s.currency, isPrimary: s.isPrimary,
        instantBook: s.instantBook && s.pricingType === 'FIXED' && !!s.indicativePriceMinor && !!s.durationMinutes && p.acceptingRequests, durationMinutes: s.durationMinutes,
      })),
      portfolio: p.portfolio.map((i) => ({ id: i.id, title: i.title, description: i.description, url: this.storage.signedUrl(i.fileKey), beforeUrl: i.beforeFileKey ? this.storage.signedUrl(i.beforeFileKey) : null, fromJob: !!i.jobId })),
      workingHours: p.availabilityRules.map((r) => ({ weekday: r.weekday, startTime: r.startTime, endTime: r.endTime })),
      badges: this.badges(p.verifications, locale),
      stats: {
        ratingAvg: p.ratingAvg, ratingCount: p.ratingCount, completedJobs: p.completedJobs, avgResponseMinutes: p.avgResponseMinutes,
        communication: sub._avg.communication, quality: sub._avg.quality, punctuality: sub._avg.punctuality,
        memberSince: p.createdAt,
      },
      reviews: p.reviews.map((r) => ({
        id: r.id, overall: r.overall, communication: r.communication, quality: r.quality, punctuality: r.punctuality,
        text: r.text, isVerifiedJob: r.isVerifiedJob, createdAt: r.createdAt, customerName: shortName(r.customer.name),
        professionalResponse: r.professionalResponse, respondedAt: r.respondedAt,
        serviceName: this.categories.pickName(r.job.request.category, locale).name,
      })),
      saved,
      visibility: isOwnerOrAdmin ? p.visibility : undefined,
    };
  }

  // ───────── Search & discovery (PRD §13) ─────────

  /** The largest service radius among public professionals of a country (one index lookup). */
  private async maxRadiusKm(country: string): Promise<number> {
    const agg = await this.prisma.professionalProfile.aggregate({ where: { countryCode: country, visibility: 'PUBLIC' }, _max: { serviceRadiusKm: true } });
    return Math.max(agg._max.serviceRadiusKm ?? 0, 1);
  }

  async search(q: SearchQuery, viewerCountry = 'RO') {
    const country = (q.country ?? viewerCountry).toUpperCase();
    const locale = q.locale ?? 'ro';
    let lat = q.lat, lng = q.lng;
    if ((lat === undefined || lng === undefined) && q.city) {
      const c = CITIES.find((x) => x.name.toLowerCase() === q.city!.toLowerCase() && x.countryCode === country);
      if (c) { lat = c.lat; lng = c.lng; }
    }
    // "Other service" (and its group) searches every professional: the words typed decide who matches.
    const anyService = q.category === 'other' || q.category === 'other-services';
    const categoryIds = q.category && !anyService ? await this.resolveCategory(q.category) : null;
    const words = searchWords(q.q);

    const where: Prisma.ProfessionalProfileWhereInput = {
      countryCode: country,
      visibility: 'PUBLIC',
      user: { status: 'ACTIVE' },
      ...(categoryIds ? { services: { some: { categoryId: { in: categoryIds } } } } : {}),
      ...(q.minRating ? { ratingAvg: { gte: q.minRating } } : {}),
      ...(q.remote === 'true' ? { remoteAvailable: true } : {}),
      ...(q.verified
        ? { verifications: { some: { status: 'APPROVED', type: q.verified.toUpperCase() as any, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] } } }
        : {}),
    };

    // Only professionals whose service area can reach the searcher are read from the database (a box around the
    // searcher as wide as the largest service radius in the country), plus those without a location and, when asked,
    // those who work remotely. Without this, a country with many professionals would return an arbitrary subset.
    if (lat !== undefined && lng !== undefined) {
      const reachKm = await this.maxRadiusKm(country);
      const dLat = reachKm / 111;
      const dLng = reachKm / (111 * Math.max(Math.cos((lat * Math.PI) / 180), 0.01));
      where.AND = [{ OR: [
        { baseLat: null },
        { baseLng: null },
        { baseLat: { gte: lat - dLat, lte: lat + dLat }, baseLng: { gte: lng - dLng, lte: lng + dLng } },
        ...(q.remote === 'true' ? [{ remoteAvailable: true }] : []),
      ] }];
    }

    const candidates = await this.prisma.professionalProfile.findMany({
      where,
      // When there are more candidates than are read, the most reliable and best-rated come first.
      orderBy: [{ reliabilityScore: 'desc' }, { ratingCount: 'desc' }, { id: 'asc' }],
      // Text matching happens below (word by word, without diacritics), so more candidates are read when words were typed.
      take: words.length ? 3000 : 500,
      include: {
        user: { select: { name: true, avatarKey: true } },
        services: { include: { category: { include: { translations: true } } } },
        verifications: { where: { status: 'APPROVED' }, include: { category: { include: { translations: true } } } },
      },
    });

    type Scored = { p: (typeof candidates)[number]; distanceKm: number | null; relevance: number; location: number; service?: (typeof candidates)[number]['services'][number] };
    const scored: Scored[] = [];
    // Regulated services (e.g. electrical work): only professionals with the required verified qualification are listed,
    // the same rule as for sending them a request.
    const required = new Map<string, string[]>();
    if (categoryIds) for (const id of categoryIds) required.set(id, (await this.categories.getForCountry(id, viewerCountry).catch(() => ({ required: [] as string[] }))).required);
    const qualifiedFor = (p: (typeof candidates)[number], categoryId: string) => (required.get(categoryId) ?? []).every((type) =>
      p.verifications.some((v) => v.type === type && (!v.expiresAt || v.expiresAt > new Date()) && (type !== 'QUALIFICATION' || v.categoryId === null || v.categoryId === categoryId)));
    for (const p of candidates) {
      const text = words.length ? textMatch(words, p) : null;
      if (text && text.score === 0) continue;
      const service = categoryIds ? p.services.find((s) => categoryIds.includes(s.categoryId) && qualifiedFor(p, s.categoryId)) : text?.service ?? p.services.find((s) => s.isPrimary) ?? p.services[0];
      if (categoryIds && !service) continue;
      let distanceKm: number | null = null;
      let location = 0.5;
      if (lat !== undefined && lng !== undefined && p.baseLat !== null && p.baseLng !== null) {
        distanceKm = haversineKm(lat, lng, p.baseLat, p.baseLng);
        const onSiteOk = distanceKm <= p.serviceRadiusKm;
        if (!onSiteOk && !(q.remote === 'true' && p.remoteAvailable)) continue;
        location = onSiteOk ? 1 - (distanceKm / Math.max(p.serviceRadiusKm, 1)) * 0.7 : 0.4;
      }
      if (q.maxPriceMinor !== undefined && service?.indicativePriceMinor != null && service.indicativePriceMinor > q.maxPriceMinor) continue;
      const catRelevance = !categoryIds ? 0.7 : service?.categoryId === categoryIds[0] ? (service.isPrimary ? 1 : 0.85) : 0.7;
      // Typed words weigh most: a professional matching every word comes first.
      const relevance = text ? 0.3 * catRelevance + 0.7 * text.score : catRelevance;
      scored.push({ p, distanceKm, relevance, location, service });
    }

    // Availability is the expensive criterion: evaluate it for the best candidates only.
    const pre = (s: Scored) =>
      MATCH_WEIGHTS.serviceRelevance * s.relevance + MATCH_WEIGHTS.location * s.location +
      MATCH_WEIGHTS.reliability * s.p.reliabilityScore + MATCH_WEIGHTS.rating * (smoothedRating(s.p.ratingAvg, s.p.ratingCount) / 5);
    scored.sort((a, b) => pre(b) - pre(a));
    const date = q.availableOn ? new Date(q.availableOn + 'T12:00:00Z') : null;
    const evaluated = scored.slice(0, 120);
    const withAvail: (Scored & { availability: number; score: number })[] = [];
    // A few at a time instead of one after another: a search page waits for the slowest group, not the sum.
    for (let i = 0; i < evaluated.length; i += 10) {
      const group = evaluated.slice(i, i + 10);
      const scores = await Promise.all(group.map((s) => this.availability.availabilityScore(s.p.id, date, false, s.p.emergencyAvailable)));
      group.forEach((s, k) => {
        const availability = scores[k];
        if (date && availability < 1) return;
        withAvail.push({ ...s, availability: s.p.acceptingRequests ? availability : availability * 0.5, score: pre(s) + MATCH_WEIGHTS.availability * availability + (words.length ? s.relevance : 0) });
      });
    }
    const sorters: Record<string, (a: (typeof withAvail)[number], b: (typeof withAvail)[number]) => number> = {
      relevance: (a, b) => b.score - a.score,
      rating: (a, b) => smoothedRating(b.p.ratingAvg, b.p.ratingCount) - smoothedRating(a.p.ratingAvg, a.p.ratingCount),
      distance: (a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9),
      price: (a, b) => (a.service?.indicativePriceMinor ?? 1e12) - (b.service?.indicativePriceMinor ?? 1e12),
    };
    withAvail.sort(sorters[q.sort ?? 'relevance']);

    const start = (q.page - 1) * q.pageSize;
    const items = withAvail.slice(start, start + q.pageSize).map((s) => ({
      id: s.p.id,
      displayName: s.p.businessName ?? s.p.user.name,
      headline: s.p.headline,
      avatarUrl: this.storage.signedUrl(s.p.user.avatarKey),
      city: s.p.city,
      distanceKm: s.distanceKm === null ? null : Math.round(s.distanceKm * 10) / 10,
      mainService: s.service ? s.service.customName ?? this.categories.pickName(s.service.category, locale).name : null,
      indicativePriceMinor: s.service?.indicativePriceMinor ?? null,
      pricingType: s.service?.pricingType ?? null,
      /** The service shown can be booked right away ("Book now"). */
      instantBook: !!(s.service?.instantBook && s.service.pricingType === 'FIXED' && s.service.indicativePriceMinor && s.service.durationMinutes && s.p.acceptingRequests),
      currency: s.service?.currency ?? null,
      ratingAvg: s.p.ratingAvg,
      ratingCount: s.p.ratingCount,
      completedJobs: s.p.completedJobs,
      remoteAvailable: s.p.remoteAvailable,
      acceptingRequests: s.p.acceptingRequests,
      availability: s.availability >= 1 ? 'available' : s.availability >= 0.6 ? 'this_week' : s.availability > 0.3 ? 'limited' : 'unknown',
      badges: this.badges(s.p.verifications, locale),
      score: Math.round(s.score * 1000) / 1000,
    }));
    return pageResult(items, withAvail.length, q);
  }

  private async resolveCategory(idOrSlug: string) {
    const cat = await this.prisma.serviceCategory.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] } });
    if (!cat) return [];
    return this.categories.descendantIds(cat.id);
  }

  assertOwner(pid: string | null | undefined, target: string) {
    if (pid !== target) throw new ForbiddenException();
  }
}

export function shortName(name: string) {
  const [first, ...rest] = name.trim().split(/\s+/);
  return rest.length ? `${first} ${rest[rest.length - 1][0]}.` : first;
}

// ── Search words ──

const STOP = new Set(['si', 'de', 'la', 'in', 'pe', 'cu', 'un', 'o', 'a', 'al', 'ale', 'ai', 'din', 'pentru', 'sau', 'mi', 'imi', 'am', 'vreau', 'caut', 'nevoie', 'the', 'and', 'for', 'of', 'to', 'my', 'i', 'need', 'want', 'someone', 'an']);
/** Lowercase, without diacritics (ș→s, ă→a…), so "instalatii" finds "Instalații". */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export function searchWords(q?: string) {
  if (!q) return [];
  return [...new Set(fold(q).split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !STOP.has(w)))].slice(0, 8);
}
/** English words people type → the Romanian words most profiles use (and a few Romanian synonyms). */
export const SYNONYMS: Record<string, string[]> = {
  chimney: ['cos', 'horn'], sweep: ['curatare'], piano: ['pian', 'pianine'], tuning: ['acordaj'], bike: ['biciclete', 'bicicleta'], bicycle: ['biciclete'],
  upholstery: ['tapiterie'], knife: ['cutite'], knives: ['cutite'], sharpening: ['ascutire'], decorations: ['decoratiuni'], decoration: ['decoratiuni'],
  lessons: ['lectii', 'cursuri'], lesson: ['lectie', 'lectii'], english: ['engleza'], german: ['germana'], math: ['matematica'], maths: ['matematica'], tutor: ['meditatii', 'profesor'],
  cleaning: ['curatenie'], cleaner: ['curatenie'], plumber: ['instalator', 'sanitare'], plumbing: ['sanitare', 'instalator'], electrician: ['electrice', 'electrician'],
  painter: ['zugrav', 'zugraveli'], painting: ['zugraveli', 'vopsitorii'], repair: ['reparatii', 'repar'], repairs: ['reparatii'], wedding: ['nunta', 'nunti', 'mirese'],
  photographer: ['fotograf', 'fotografie'], car: ['auto', 'masina'], tires: ['anvelope'], locksmith: ['lacatus'], garden: ['gradina', 'gazon'], moving: ['mutari'],
  roof: ['acoperis'], windows: ['ferestre', 'termopan'], heating: ['centrale', 'termice'], boiler: ['centrala'], massage: ['masaj'], babysitter: ['bona'], nanny: ['bona'],
  dog: ['caini'], pets: ['animale'], cook: ['bucatar'], chef: ['bucatar'], lawyer: ['avocat'], accountant: ['contabil', 'contabilitate'], website: ['site', 'site-uri'],
  phone: ['telefoane', 'telefon'], laptop: ['laptop', 'calculatoare'], computer: ['calculatoare', 'pc'], tiles: ['faianta', 'gresie'], floor: ['parchet'], furniture: ['mobilier', 'mobila'],
  instalatii: ['instalator'], instalator: ['instalatii'], zugrav: ['zugraveli'], meditatii: ['lectii', 'profesor'],
};

/**
 * A typed word matches the start of a word in the text ("pian" → "pianine"). Short words (≤ 3 letters, e.g. "cos")
 * must be the whole word; longer ones also match by their stem ("lectii" ~ "lectie", "electrician" ~ "electrice").
 */
function hit(w: string, hay: string): number {
  const words = hay.split(/[^a-z0-9]+/);
  if (w.length <= 3) return words.includes(w) ? 1 : 0;
  if (words.some((x) => x.startsWith(w))) return 1;
  const stems = [...(w.length >= 5 ? [w.slice(0, w.length - 1)] : []), ...(w.length >= 6 ? [w.slice(0, w.length - 2)] : []), ...(w.length >= 9 ? [w.slice(0, 6)] : [])];
  return words.some((x) => stems.some((st) => x.startsWith(st))) ? 0.85 : 0;
}

type TextPro = {
  businessName: string | null; headline: string | null; biography: string | null; city: string | null; user: { name: string };
  services: { categoryId: string; customName: string | null; description: string | null; isPrimary: boolean; category: { slug: string; translations: { name: string }[] } }[];
};
/**
 * How well a professional matches the typed words (0 = not at all, 1 = every word in a strong place).
 * Names and services count most, the headline less, the description least. Also returns the best-matching service.
 */
export function textMatch<P extends TextPro>(words: string[], p: P): { score: number; service?: P['services'][number] } {
  const strong = fold([p.businessName, p.user.name].filter(Boolean).join(' '));
  const head = fold(p.headline ?? '');
  const low = fold([p.biography, p.city].filter(Boolean).join(' '));
  const svc = p.services.map((s) => ({ s, name: fold([s.customName, ...s.category.translations.map((t) => t.name), s.category.slug.replace(/-/g, ' ')].filter(Boolean).join(' ')), desc: fold(s.description ?? '') }));
  let total = 0;
  const serviceHits = new Map<P['services'][number], number>();
  for (const typed of words) {
    let best = 0;
    // The word itself, or one of its translations / synonyms.
    for (const w of [typed, ...(SYNONYMS[typed] ?? [])]) {
      best = Math.max(best, hit(w, strong));
      for (const x of svc) {
        const v = Math.max(hit(w, x.name), 0.6 * hit(w, x.desc));
        if (v) serviceHits.set(x.s, Math.max(serviceHits.get(x.s) ?? 0, v));
        best = Math.max(best, v);
      }
      best = Math.max(best, 0.8 * hit(w, head), 0.4 * hit(w, low));
    }
    total += best;
  }
  const service = [...serviceHits.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  return { score: total / words.length, service };
}
