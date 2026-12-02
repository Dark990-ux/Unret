import { Injectable, Logger, Module } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationType, translate } from '@unret/shared';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProfessionalsService } from '../professionals/professionals.service';

const TZ = 'Europe/Bucharest';
const H = 3600e3;
const D = 24 * H;
/** Reminders go out only during the day (Romanian time). */
const FROM_HOUR = 9;
const TO_HOUR = 20;
/** The professionals' summary of new requests is sent once, in the morning. */
const DIGEST_HOUR = 9;

/**
 * Reminders that bring people back at the moments they tend to drop off. Each one is sent at most once, only during
 * the day, and follows the person's notification settings (each kind can be switched off; emails carry the
 * one-click unsubscribe link).
 */
@Injectable()
export class EngagementService {
  private log = new Logger('Engagement');
  constructor(private prisma: PrismaService, private notifications: NotificationsService, private professionals: ProfessionalsService) {}

  private localHour(now: Date) {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
  }
  private localDay(now: Date) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  }

  /** Sends once: records it first, so two runs can never send the same reminder. */
  private async once(userId: string, kind: string, refId: string, n: { type: NotificationType; title: string; body: string; url: string; data?: Record<string, unknown> }) {
    try {
      await this.prisma.engagementSent.create({ data: { userId, kind, refId } });
    } catch {
      return false; // already sent
    }
    await this.notifications.notify({ userId, type: n.type, title: n.title, body: n.body, data: { ...(n.data ?? {}), url: n.url } });
    return true;
  }

  /** Hourly. `force` ignores the time of day (tests, manual runs). */
  async sweep(now = new Date(), force = false) {
    const hour = this.localHour(now);
    if (!force && (hour < FROM_HOUR || hour >= TO_HOUR)) return {};
    const sent = {
      offersWaiting: await this.offersWaiting(now),
      offersExpiring: await this.offersExpiring(now),
      reviews: await this.reviewReminders(now),
      drafts: await this.draftReminders(now),
      digests: force || hour === DIGEST_HOUR ? await this.requestsDigest(now) : 0,
      profiles: await this.profileReminders(now),
    };
    const total = Object.values(sent).reduce((a, b) => a + b, 0);
    if (total) this.log.log(`Sent ${total} reminders ${JSON.stringify(sent)}`);
    return sent;
  }

  /** Customers: offers received a day ago and none chosen yet. */
  private async offersWaiting(now: Date) {
    const rows = await this.prisma.serviceRequest.findMany({
      where: { status: 'OFFERS_RECEIVED', customer: { status: 'ACTIVE' }, offers: { some: { status: 'PENDING', createdAt: { lt: new Date(now.getTime() - D), gt: new Date(now.getTime() - 7 * D) }, expiresAt: { gt: now } } } },
      include: { offers: { where: { status: 'PENDING', expiresAt: { gt: now } }, select: { expiresAt: true } } },
      take: 500,
    });
    let n = 0;
    for (const r of rows) {
      const count = r.offers.length;
      if (!count) continue;
      const first = new Date(Math.min(...r.offers.map((o) => o.expiresAt.getTime())));
      const day = first.toLocaleDateString('en-GB', { timeZone: TZ, day: 'numeric', month: 'long' });
      if (await this.once(r.customerId, 'offers_waiting', r.id, {
        type: 'OFFERS_WAITING', title: count === 1 ? `An offer is waiting for "${r.title}"` : `${count} offers are waiting for "${r.title}"`,
        body: `Compare price, rating and start date side by side, then choose. The first offer is valid until ${day}.`, url: `/requests/${r.id}`, data: { requestId: r.id },
      })) n++;
    }
    return n;
  }

  /** Customers: the offers expire within a day and none was chosen. */
  private async offersExpiring(now: Date) {
    const rows = await this.prisma.serviceRequest.findMany({
      where: { status: 'OFFERS_RECEIVED', customer: { status: 'ACTIVE' }, offers: { some: { status: 'PENDING', expiresAt: { gt: now, lt: new Date(now.getTime() + D) } } } },
      take: 500,
    });
    let n = 0;
    for (const r of rows) {
      if (await this.once(r.customerId, 'offers_expiring', r.id, {
        type: 'OFFERS_WAITING', title: `Offers for "${r.title}" expire tomorrow`,
        body: 'Choose one before they expire, or ask the professional to update the offer.', url: `/requests/${r.id}`, data: { requestId: r.id },
      })) n++;
    }
    return n;
  }

  /** Customers: 2 days after a finished job without a review. */
  private async reviewReminders(now: Date) {
    const rows = await this.prisma.job.findMany({
      where: { status: 'COMPLETED', review: null, completedAt: { lt: new Date(now.getTime() - 2 * D), gt: new Date(now.getTime() - 14 * D) }, customer: { status: 'ACTIVE' } },
      include: { request: { select: { title: true } }, professional: { select: { businessName: true, user: { select: { name: true } } } } },
      take: 500,
    });
    let n = 0;
    for (const j of rows) {
      const name = j.professional.businessName ?? j.professional.user.name;
      if (await this.once(j.customerId, 'review_reminder', j.id, {
        type: 'REVIEW_REMINDER', title: `How did ${name} do?`,
        body: `Leave a review for "${j.request.title}". It takes a minute and helps other customers choose.`, url: `/jobs/${j.id}`, data: { jobId: j.id },
      })) n++;
    }
    return n;
  }

  /** Customers: a request saved as a draft a day ago and never posted. */
  private async draftReminders(now: Date) {
    const rows = await this.prisma.serviceRequest.findMany({
      where: { status: 'DRAFT', createdAt: { lt: new Date(now.getTime() - D), gt: new Date(now.getTime() - 7 * D) }, customer: { status: 'ACTIVE' } },
      take: 500,
    });
    let n = 0;
    for (const r of rows) {
      if (await this.once(r.customerId, 'draft_reminder', r.id, {
        type: 'DRAFT_REMINDER', title: `Finish your request "${r.title}"`,
        body: 'It is saved as a draft. Post it and professionals near you will send you offers.', url: `/requests/${r.id}`, data: { requestId: r.id },
      })) n++;
    }
    return n;
  }

  /** Professionals, once a day in the morning: requests from the last day they have not answered yet. */
  private async requestsDigest(now: Date) {
    const matches = await this.prisma.requestMatch.findMany({
      where: { notifiedAt: { gt: new Date(now.getTime() - D) }, declinedAt: null, request: { status: { in: ['PUBLISHED', 'OFFERS_RECEIVED'] } }, professional: { user: { status: 'ACTIVE' } } },
      include: { request: { select: { id: true, title: true, city: true, offers: { select: { professionalId: true } } } }, professional: { select: { id: true, userId: true } } },
      take: 5000,
    });
    const byPro = new Map<string, { userId: string; items: { title: string; city: string | null }[] }>();
    for (const m of matches) {
      if (m.request.offers.some((o) => o.professionalId === m.professionalId)) continue;
      const e = byPro.get(m.professionalId) ?? { userId: m.professional.userId, items: [] };
      e.items.push({ title: m.request.title, city: m.request.city });
      byPro.set(m.professionalId, e);
    }
    const day = this.localDay(now);
    let n = 0;
    for (const [pid, e] of byPro) {
      const list = e.items.slice(0, 3).map((i) => `• ${i.title}${i.city ? ` (${i.city})` : ''}`).join('\n');
      if (await this.once(e.userId, 'requests_digest', `${pid}:${day}`, {
        type: 'REQUESTS_DIGEST', title: e.items.length === 1 ? 'You have a new request in your area' : `You have ${e.items.length} new requests in your area`,
        body: `${list}${e.items.length > 3 ? `\n…and ${e.items.length - 3} more.` : ''}\nThe first professionals to reply are chosen more often.`, url: '/pro/requests',
      })) n++;
    }
    return n;
  }

  /** Professionals whose profile is not complete enough to get requests: 1 day and 7 days after signing up. */
  private async profileReminders(now: Date) {
    let n = 0;
    for (const [kind, days] of [['profile_1', 1], ['profile_7', 7]] as const) {
      const rows = await this.prisma.professionalProfile.findMany({
        where: { visibility: { not: 'PUBLIC' }, createdAt: { lt: new Date(now.getTime() - days * D), gt: new Date(now.getTime() - (days + 2) * D) }, user: { status: 'ACTIVE' } },
        include: { services: true, availabilityRules: true, portfolio: { take: 1 }, user: { select: { avatarKey: true, phoneRequired: true, phoneVerifiedAt: true, preferredLanguage: true } } },
        take: 500,
      });
      for (const p of rows) {
        const lang = p.user.preferredLanguage === 'en' ? 'en' : 'ro';
        const missing = this.professionals.completeness(p).checks.filter((c) => !c.done && !(c as { optional?: boolean }).optional).map((c) => translate(lang, c.label));
        if (!missing.length) continue;
        if (await this.once(p.userId, kind, p.id, {
          type: 'PROFILE_REMINDER', title: 'Finish your profile to start getting requests',
          body: `Still missing: ${missing.slice(0, 4).join(', ')}. Customers only see complete profiles.`, url: '/pro/profile',
        })) n++;
      }
    }
    return n;
  }

  @Cron(CronExpression.EVERY_HOUR)
  async hourly() {
    if (process.env.NODE_ENV === 'test' || process.env.SCHEDULER_ENABLED === 'false') return;
    await this.sweep().catch((e) => this.log.warn((e as Error).message));
  }
}

@Module({ providers: [EngagementService], exports: [EngagementService] })
export class EngagementModule {}
