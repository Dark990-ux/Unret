import { Controller, Get, Injectable, Module, NotFoundException, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { CategoriesService } from '../categories/categories.service';
import { StorageService } from '../files/storage.service';

type ServiceRow = { categoryId: string; instantBook: boolean; pricingType: string; indicativePriceMinor: number | null; durationMinutes: number | null; currency: string; customName: string | null; isPrimary: boolean };

/** The service can be booked straight away ("Book now") — same rule as the public profile. */
const bookNow = (s: ServiceRow | undefined, accepting: boolean) =>
  s && s.instantBook && s.pricingType === 'FIXED' && s.indicativePriceMinor && s.durationMinutes && accepting
    ? { categoryId: s.categoryId, priceMinor: s.indicativePriceMinor, currency: s.currency, durationMinutes: s.durationMinutes }
    : null;

/**
 * "Book again": customers rebook a professional they already used (cleaning, gardening, …) in one tap.
 * - /rebook/professionals: the people they hired before (latest job first), then the ones they only saved
 * - /rebook/jobs/:id: everything needed to repeat a past job (service, description, address, payment)
 * If the professional sells that service with "Book now", the apps open the booking screen; otherwise a request
 * pre-filled with the old details goes straight to that professional.
 */
@Injectable()
export class RebookService {
  constructor(private prisma: PrismaService, private categories: CategoriesService, private storage: StorageService) {}

  private async locale(userId: string) {
    return (await this.prisma.user.findUnique({ where: { id: userId }, select: { preferredLanguage: true } }))?.preferredLanguage ?? 'ro';
  }

  async professionals(user: AuthUser) {
    const locale = await this.locale(user.id);
    const [jobs, saved] = await Promise.all([
      this.prisma.job.findMany({
        where: { customerId: user.id, status: 'COMPLETED' },
        orderBy: [{ completedAt: 'desc' }, { createdAt: 'desc' }],
        take: 200,
        select: { id: true, professionalId: true, completedAt: true, createdAt: true, agreedPriceMinor: true, currency: true, request: { select: { title: true, categoryId: true, category: { include: { translations: true } } } } },
      }),
      this.prisma.savedProfessional.findMany({ where: { userId: user.id }, select: { professionalId: true, createdAt: true } }),
    ]);
    const ids = [...new Set([...jobs.map((j) => j.professionalId), ...saved.map((s) => s.professionalId)])];
    if (!ids.length) return [];
    const pros = await this.prisma.professionalProfile.findMany({
      where: { id: { in: ids } },
      include: { user: { select: { name: true, avatarKey: true, status: true } }, services: { include: { category: { include: { translations: true } } } } },
    });
    const byId = new Map(pros.map((p) => [p.id, p]));
    const rows = ids.map((id) => {
      const p = byId.get(id);
      if (!p || p.user.status !== 'ACTIVE' || p.visibility === 'HIDDEN') return null;
      const mine = jobs.filter((j) => j.professionalId === id);
      const last = mine[0];
      const service = (last && p.services.find((s) => s.categoryId === last.request.categoryId)) ?? p.services.find((s) => s.isPrimary) ?? p.services[0];
      const savedAt = saved.find((s) => s.professionalId === id)?.createdAt;
      return {
        professionalId: id,
        name: p.businessName ?? p.user.name,
        avatarUrl: this.storage.signedUrl(p.user.avatarKey),
        city: p.city,
        ratingAvg: p.ratingAvg,
        ratingCount: p.ratingCount,
        saved: !!savedAt,
        timesHired: mine.length,
        acceptingRequests: p.acceptingRequests,
        lastJob: last ? { id: last.id, title: last.request.title, categoryId: last.request.categoryId, categoryName: this.categories.pickName(last.request.category, locale).name, at: last.completedAt ?? last.createdAt, priceMinor: last.agreedPriceMinor, currency: last.currency } : null,
        service: service ? { categoryId: service.categoryId, name: service.customName ?? this.categories.pickName(service.category, locale).name } : null,
        bookNow: bookNow(service, p.acceptingRequests),
        // Professionals already hired come first (latest job first), then saved ones (latest saved first).
        sortAt: last ? 1e15 + (last.completedAt ?? last.createdAt).getTime() : (savedAt ?? new Date(0)).getTime(),
      };
    }).filter((r): r is NonNullable<typeof r> => !!r);
    return rows.sort((a, b) => b.sortAt - a.sortAt).map(({ sortAt, ...r }) => r);
  }

  async job(user: AuthUser, jobId: string) {
    const j = await this.prisma.job.findUnique({
      where: { id: jobId },
      include: {
        request: true,
        professional: { include: { user: { select: { name: true, status: true } }, services: true } },
      },
    });
    if (!j || j.customerId !== user.id) throw new NotFoundException('Job not found');
    const p = j.professional;
    const service = p.services.find((s) => s.categoryId === j.request.categoryId);
    const available = p.user.status === 'ACTIVE' && p.visibility !== 'HIDDEN' && p.acceptingRequests && !!service;
    return {
      jobId: j.id,
      professionalId: p.id,
      professionalName: p.businessName ?? p.user.name,
      available,
      /** Why it cannot go to the same professional (the apps then offer a normal request instead). */
      reason: available ? null : !service ? 'This professional no longer offers this service' : 'This professional is not taking new requests at the moment',
      categoryId: j.request.categoryId,
      title: j.request.title,
      description: j.request.instantBooking ? '' : j.request.description,
      serviceMode: j.request.serviceMode,
      city: j.request.city,
      lat: j.request.lat,
      lng: j.request.lng,
      addressText: j.request.addressText,
      paymentMethod: j.paymentMethod,
      lastPriceMinor: j.agreedPriceMinor,
      currency: j.currency,
      bookNow: available ? bookNow(service, p.acceptingRequests) : null,
    };
  }
}

@ApiTags('rebook')
@ApiBearerAuth()
@Controller('rebook')
export class RebookController {
  constructor(private rebook: RebookService) {}

  @Get('professionals')
  professionals(@CurrentUser() u: AuthUser) {
    return this.rebook.professionals(u);
  }

  @Get('jobs/:id')
  job(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.rebook.job(u, id);
  }
}

@Module({ controllers: [RebookController], providers: [RebookService] })
export class RebookModule {}
