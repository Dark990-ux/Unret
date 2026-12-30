import { BadRequestException, Body, Controller, Get, Injectable, Module, NotFoundException, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { formatMoney } from '@unret/shared';
import { jobEventNote } from '@unret/shared';
import { ev } from '../../common/job-event';
import { IsDateString, IsIn, IsLatitude, IsLongitude, IsOptional, IsString, IsUUID, Length, MaxLength } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { haversineKm } from '../../common/geo';
import { PrismaService } from '../../common/prisma.service';
import { AvailabilityService } from '../availability/availability.service';
import { CategoriesService } from '../categories/categories.service';
import { ConversationsService } from '../conversations/conversations.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RequestsModule } from '../requests/requests.module';
import { PhoneService } from '../phone/phone.module';
import { RequestsService } from '../requests/requests.service';
import { IsPaymentMethod } from '../../common/online-payments';

/** Bookings must start at least this many hours from now, so the professional can get there. */
export const INSTANT_MIN_LEAD_HOURS = Number(process.env.INSTANT_MIN_LEAD_HOURS ?? 3);
/** How far ahead customers can book. */
export const INSTANT_MAX_DAYS = 30;

class SlotsQuery {
  @IsUUID() professionalId: string;
  @IsUUID() categoryId: string;
  /** First day to look at (YYYY-MM-DD); default today. */
  @IsOptional() @IsDateString() from?: string;
}

class BookDto {
  @IsUUID() professionalId: string;
  @IsUUID() categoryId: string;
  /** Start of one of the free slots returned by GET /bookings/slots */
  @IsDateString() startsAt: string;
  @IsString() @Length(2, 120) city: string;
  @IsLatitude() lat: number;
  @IsLongitude() lng: number;
  @IsOptional() @IsString() @MaxLength(300) addressText?: string;
  /** Anything the professional should know ("3rd floor, the socket in the kitchen"). */
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
  @IsPaymentMethod() paymentMethod: PaymentMethod;
}

/**
 * Instant booking ("Book now – 150 lei"): for simple jobs a professional sells at a fixed price, the customer
 * picks a free slot and the job is booked straight away — no waiting for offers. Under the hood it is the
 * normal flow in one step (request → offer at the listed price → accepted job with the slot reserved), so jobs,
 * chat, payments, changes, cancellation and reviews all work exactly as for any other job.
 */
@Injectable()
export class BookingsService {
  constructor(
    private prisma: PrismaService,
    private availability: AvailabilityService,
    private categories: CategoriesService,
    private conversations: ConversationsService,
    private notifications: NotificationsService,
    private requests: RequestsService,
    private audit: AuditService,
    private phone: PhoneService,
  ) {}

  private async service(professionalId: string, categoryId: string) {
    const s = await this.prisma.professionalService.findUnique({
      where: { professionalId_categoryId: { professionalId, categoryId } },
      include: { category: { include: { translations: true } }, professional: { include: { user: { select: { id: true, name: true, status: true, preferredLanguage: true } } } } },
    });
    if (!s || !s.instantBook || s.pricingType !== 'FIXED' || !s.indicativePriceMinor || !s.durationMinutes || !s.professional.acceptingRequests || s.professional.visibility !== 'PUBLIC')
      throw new NotFoundException('This service cannot be booked instantly');
    return s;
  }

  private earliest() {
    return new Date(Date.now() + INSTANT_MIN_LEAD_HOURS * 3600e3);
  }

  /** Free start times for the service (its own duration), from `from` for 14 days, grouped by the professional's day. */
  async slots(q: SlotsQuery) {
    const s = await this.service(q.professionalId, q.categoryId);
    const day = q.from ? new Date(`${q.from.slice(0, 10)}T00:00:00Z`) : new Date();
    const last = Date.now() + INSTANT_MAX_DAYS * 864e5;
    const from = new Date(Math.max(day.getTime() - 3 * 3600e3, this.earliest().getTime())); // local midnight in Romania is 21:00–22:00 UTC the day before
    const to = new Date(Math.min(from.getTime() + 15 * 864e5, last));
    const list = to > from ? await this.availability.freeSlots(q.professionalId, from, to, s.durationMinutes!, 400) : [];
    const tz = s.professional.timezone;
    const localDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const days: Record<string, { startsAt: string; endsAt: string }[]> = {};
    for (const x of list) (days[localDay(x.start)] ??= []).push({ startsAt: x.start.toISOString(), endsAt: x.end.toISOString() });
    return {
      priceMinor: s.indicativePriceMinor, currency: s.currency, durationMinutes: s.durationMinutes, timezone: tz,
      days: Object.entries(days).map(([date, slots]) => ({ date, slots })),
    };
  }

  async book(user: AuthUser, dto: BookDto) {
    await this.phone.assertConfirmed(user.id);
    const s = await this.service(dto.professionalId, dto.categoryId);
    const pro = s.professional;
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, include: { country: true } });
    await this.requests.assertDirectTarget(user, pro.id, s.categoryId, u.countryCode);
    if (u.countryCode !== pro.countryCode) throw new BadRequestException('This professional does not work in your country');
    if (pro.baseLat !== null && pro.baseLng !== null && haversineKm(dto.lat, dto.lng, pro.baseLat, pro.baseLng) > pro.serviceRadiusKm + 1)
      throw new BadRequestException('Your address is outside the area this professional covers. Please send a request instead.');

    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(startsAt.getTime() + s.durationMinutes! * 60e3);
    if (startsAt < this.earliest()) throw new BadRequestException('Please choose a time at least a few hours from now.');
    if (startsAt.getTime() > Date.now() + INSTANT_MAX_DAYS * 864e5) throw new BadRequestException('You can book up to 30 days ahead.');
    // The time must be one of the professional's free slots (working hours, nothing booked, on the 30-minute grid).
    const [slot] = await this.availability.freeSlots(pro.id, startsAt, endsAt, s.durationMinutes!, 1);
    if (!slot || slot.start.getTime() !== startsAt.getTime()) throw new BadRequestException('This time is no longer free. Please pick another one.');

    const locale = u.preferredLanguage;
    const name = s.customName ?? this.categories.pickName(s.category, locale).name;
    const scope = s.description?.trim() || name;
    const price = s.indicativePriceMinor!;
    const now = new Date();

    const job = await this.prisma.$transaction(async (tx) => {
      const req = await tx.serviceRequest.create({
        data: {
          customerId: user.id, categoryId: s.categoryId, title: name, description: dto.note?.trim() || scope,
          serviceMode: 'ON_SITE', city: dto.city, lat: dto.lat, lng: dto.lng, addressText: dto.addressText?.trim() || null,
          countryCode: u.countryCode, currency: s.currency, preferredDate: new Date(`${startsAt.toISOString().slice(0, 10)}T00:00:00Z`),
          targetProfessionalId: pro.id, instantBooking: true, paymentMethod: dto.paymentMethod,
          status: 'OFFER_ACCEPTED', publishedAt: now, expiresAt: endsAt, matchWave: 1,
        },
      });
      await tx.requestMatch.create({ data: { requestId: req.id, professionalId: pro.id, included: true, score: 1, breakdown: { direct: true, instant: true }, wave: 1, notifiedAt: now } });
      const offer = await tx.offer.create({
        data: {
          requestId: req.id, professionalId: pro.id, status: 'ACCEPTED', respondedAt: now, expiresAt: endsAt,
          revisions: { create: { revision: 1, priceMinor: price, currency: s.currency, priceType: 'FIXED', description: scope, materialsIncluded: false, proposedStartAt: startsAt, proposedEndAt: endsAt, message: 'Instant booking at the listed price', createdById: pro.user.id } },
        },
        include: { revisions: true },
      });
      const rev = offer.revisions[0];
      const j = await tx.job.create({
        data: {
          requestId: req.id, offerId: offer.id, acceptedRevisionId: rev.id, customerId: user.id, professionalId: pro.id, companyId: pro.companyId,
          agreedPriceMinor: price, currency: s.currency, priceType: 'FIXED', scope, paymentMethod: dto.paymentMethod,
          status: 'SCHEDULED', scheduledStartAt: startsAt, scheduledEndAt: endsAt,
        },
      });
      await tx.jobEvent.create({ data: { jobId: j.id, actorId: user.id, toStatus: 'ACCEPTED', type: 'CREATED', ...ev(jobEventNote('Booked instantly at the listed price')) } });
      // The database refuses overlapping appointments, so two people can never book the same slot.
      await this.availability.reserve(tx, pro.id, j.id, startsAt, endsAt);
      await tx.jobEvent.create({ data: { jobId: j.id, actorId: user.id, fromStatus: 'ACCEPTED', toStatus: 'SCHEDULED', type: 'STATUS_CHANGE', ...ev(jobEventNote('Appointment reserved')) } });
      const conv = await this.conversations.ensure({ requestId: req.id, customerId: user.id, professionalId: pro.id, jobId: j.id }, tx);
      await this.conversations.system(conv.id, `Booked instantly: ${name}, ${formatMoney(price, s.currency)}.`, tx);
      if (dto.note?.trim()) await tx.message.create({ data: { conversationId: conv.id, senderId: user.id, body: dto.note.trim() } });
      await this.audit.log({ actorId: user.id, action: 'booking.instant', entityType: 'Job', entityId: j.id, metadata: { professionalId: pro.id, categoryId: s.categoryId, priceMinor: price, startsAt } }, tx);
      return j;
    });

    const when = new Intl.DateTimeFormat(pro.user.preferredLanguage === 'en' ? 'en-GB' : 'ro-RO', { timeZone: pro.timezone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(startsAt);
    await this.notifications.notify({
      userId: pro.user.id, type: 'OFFER_ACCEPTED', title: `New booking: ${name} 📅`,
      body: `${u.name} booked ${when} · ${formatMoney(price, s.currency)} · ${dto.city}. Can't make it? You can decline it for free in the next 2 hours.`,
      data: { jobId: job.id, url: `/jobs/${job.id}` },
    });
    return job;
  }
}

@ApiTags('bookings')
@ApiBearerAuth()
@Controller('bookings')
export class BookingsController {
  constructor(private bookings: BookingsService) {}

  @Public()
  @Get('slots')
  slots(@Query() q: SlotsQuery) {
    return this.bookings.slots(q);
  }

  @Post()
  book(@CurrentUser() u: AuthUser, @Body() dto: BookDto) {
    return this.bookings.book(u, dto);
  }
}

@Module({ imports: [RequestsModule], controllers: [BookingsController], providers: [BookingsService] })
export class BookingsModule {}
