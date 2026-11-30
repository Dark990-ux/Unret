import { Controller, Get, Global, Injectable, Logger, Module, Param } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { randomBytes } from 'crypto';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/** The invited professional must complete their first job within this many days of signing up. */
export const REFERRAL_DAYS = 90;
/** Free months one professional can earn by inviting, per 12 months. */
export const REFERRAL_YEARLY_LIMIT = 12;
const FREE_DAYS = 30;
const REWARD_PLAN = 'standard';

/**
 * "Invite a colleague": each professional has a personal code and link. Someone who signs up with it and completes
 * their first job as a professional (for a customer other than the inviter) earns both of them a month of Standard.
 * A free month never charges anyone: on a card plan it is kept and used when the paid plan ends.
 */
@Injectable()
export class ReferralsService {
  private log = new Logger('Referrals');
  constructor(private prisma: PrismaService, private notifications: NotificationsService, private audit: AuditService) {}

  private webBase() {
    return (process.env.PUBLIC_WEB_URL || (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0]).trim().replace(/\/$/, '');
  }

  /** "ION-7K3F": first name and 4 random characters (no look-alikes such as 0/O, 1/I). */
  private async ensureCode(professionalId: string) {
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: professionalId }, select: { referralCode: true, businessName: true, user: { select: { name: true } } } });
    if (p.referralCode) return p.referralCode;
    const base = (p.user.name.split(/\s+/)[0] || 'UNRET').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 8) || 'UNRET';
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let i = 0; i < 10; i++) {
      const code = `${base}-${Array.from(randomBytes(4), (b) => alphabet[b % alphabet.length]).join('')}`;
      try {
        await this.prisma.professionalProfile.update({ where: { id: professionalId }, data: { referralCode: code } });
        return code;
      } catch { /* taken, try another */ }
    }
    throw new Error('Could not create an invitation code');
  }

  /** The professional's own invitation page: code, link and how their invitations are doing. */
  async mine(user: AuthUser) {
    const pid = requirePro(user);
    const code = await this.ensureCode(pid);
    const rows = await this.prisma.referral.findMany({ where: { referrerId: pid }, orderBy: { createdAt: 'desc' }, include: { referee: { select: { name: true } } } });
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, select: { freeMonthCredits: true } });
    return {
      code, link: `${this.webBase()}/r/${code}`,
      joined: rows.length, rewarded: rows.filter((r) => r.status === 'REWARDED').length, freeMonthCredits: pro.freeMonthCredits,
      rules: { days: REFERRAL_DAYS, yearlyLimit: REFERRAL_YEARLY_LIMIT, freeDays: FREE_DAYS },
      // Only the first name: the inviter does not need more.
      invited: rows.map((r) => ({ firstName: r.referee.name.split(/\s+/)[0], status: r.status, note: r.note, createdAt: r.createdAt, rewardedAt: r.rewardedAt })),
    };
  }

  /** Public, for the invitation page: is the code valid and who sent it (first name only). */
  async lookup(code: string) {
    const p = await this.prisma.professionalProfile.findUnique({ where: { referralCode: code.trim().toUpperCase() }, select: { businessName: true, user: { select: { name: true, status: true } } } });
    if (!p || p.user.status !== 'ACTIVE') return { valid: false };
    return { valid: true, inviter: p.businessName ?? p.user.name.split(/\s+/)[0], freeDays: FREE_DAYS };
  }

  /** At sign-up. A wrong or unknown code never blocks signing up; it is just ignored. */
  async attach(userId: string, code?: string) {
    if (!code?.trim()) return;
    const referrer = await this.prisma.professionalProfile.findUnique({ where: { referralCode: code.trim().toUpperCase() }, select: { id: true, userId: true, user: { select: { status: true } } } });
    if (!referrer || referrer.userId === userId || referrer.user.status !== 'ACTIVE') return;
    await this.prisma.referral.create({ data: { referrerId: referrer.id, refereeUserId: userId, code: code.trim().toUpperCase() } }).catch(() => undefined);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    await this.notifications.notify({
      userId: referrer.userId, type: 'SUBSCRIPTION_UPDATED', title: `${u.name.split(/\s+/)[0]} joined with your invitation`,
      body: `When they complete their first job on UNRET, you both get ${FREE_DAYS} days of Standard free.`, data: { url: '/pro/invite' },
    });
  }

  /** After a job is completed: the first completed job of an invited professional rewards both. */
  async onJobCompleted(professionalId: string, customerId: string) {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: professionalId }, select: { userId: true } });
    if (!pro) return;
    const ref = await this.prisma.referral.findUnique({ where: { refereeUserId: pro.userId }, include: { referrer: { select: { id: true, userId: true } } } });
    if (!ref || ref.status !== 'PENDING') return;
    // The job must be for a real customer, not for the person who sent the invitation.
    if (customerId === ref.referrer.userId) return;
    if (Date.now() - ref.createdAt.getTime() > REFERRAL_DAYS * 864e5) {
      await this.prisma.referral.update({ where: { id: ref.id }, data: { status: 'EXPIRED', note: 'No completed job in time' } });
      return;
    }
    const yearAgo = new Date(Date.now() - 365 * 864e5);
    const rewardedThisYear = await this.prisma.referral.count({ where: { referrerId: ref.referrerId, status: 'REWARDED', rewardedAt: { gt: yearAgo } } });
    // Atomic: only one completion can turn this invitation into a reward.
    const claimed = await this.prisma.referral.updateMany({ where: { id: ref.id, status: 'PENDING' }, data: rewardedThisYear >= REFERRAL_YEARLY_LIMIT ? { status: 'EXPIRED', note: 'Yearly limit reached' } : { status: 'REWARDED', rewardedAt: new Date() } });
    if (!claimed.count) return;
    await this.grantFreeMonth(professionalId, 'Your first job is done');
    if (rewardedThisYear < REFERRAL_YEARLY_LIMIT) await this.grantFreeMonth(ref.referrerId, 'Your colleague completed their first job');
    await this.audit.log({ action: 'referral.rewarded', entityType: 'Referral', entityId: ref.id, metadata: { referrer: ref.referrerId, referee: professionalId, referrerRewarded: rewardedThisYear < REFERRAL_YEARLY_LIMIT } });
  }

  /**
   * One free month of Standard. No plan or the Free plan: starts now. A free plan (gift or invitation) or the
   * simulated test plan: 30 more days. A card plan: kept as a credit and used when the paid plan ends.
   */
  async grantFreeMonth(professionalId: string, why: string) {
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: professionalId }, select: { userId: true, countryCode: true } });
    const active = await this.prisma.professionalSubscription.findFirst({ where: { professionalId, status: { in: ['ACTIVE', 'PAST_DUE'] } }, include: { plan: true }, orderBy: { createdAt: 'desc' } });
    let body: string;
    if (active && active.plan.priceMinor > 0 && ['admin', 'referral', 'simulated'].includes(active.provider ?? '')) {
      await this.prisma.professionalSubscription.update({ where: { id: active.id }, data: { currentPeriodEnd: new Date(active.currentPeriodEnd.getTime() + FREE_DAYS * 864e5) } });
      body = `Your ${active.plan.name} plan now lasts ${FREE_DAYS} days longer, free of charge.`;
    } else if (active && active.plan.priceMinor > 0) {
      await this.prisma.professionalProfile.update({ where: { id: professionalId }, data: { freeMonthCredits: { increment: 1 } } });
      body = `You pay by card, so the free month is kept and starts when your current plan ends. Nothing extra is charged.`;
    } else {
      const ok = await this.startFreeMonth(professionalId, pro.countryCode);
      if (!ok) return;
      body = `Standard is free for the next ${FREE_DAYS} days: more requests and shown higher in search. It ends on its own; nothing is charged.`;
    }
    await this.notifications.notify({ userId: pro.userId, type: 'SUBSCRIPTION_UPDATED', title: `🎁 ${why}: a free month of Standard`, body, data: { url: '/pro/plans' } });
  }

  private async startFreeMonth(professionalId: string, countryCode: string) {
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { code: REWARD_PLAN, countryCode, isActive: true } });
    if (!plan) { this.log.warn(`No ${REWARD_PLAN} plan in ${countryCode}`); return false; }
    await this.prisma.professionalSubscription.updateMany({ where: { professionalId, status: { in: ['ACTIVE', 'PAST_DUE'] } }, data: { status: 'CANCELLED' } });
    await this.prisma.professionalSubscription.create({ data: { professionalId, planId: plan.id, status: 'ACTIVE', provider: 'referral', cancelAtPeriodEnd: true, currentPeriodEnd: new Date(Date.now() + FREE_DAYS * 864e5) } });
    return true;
  }

  /** When a plan ends: a kept free month starts now. Called by the subscriptions code. */
  async useCredit(professionalId: string) {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: professionalId }, select: { freeMonthCredits: true, countryCode: true, userId: true } });
    if (!pro?.freeMonthCredits) return false;
    const taken = await this.prisma.professionalProfile.updateMany({ where: { id: professionalId, freeMonthCredits: { gt: 0 } }, data: { freeMonthCredits: { decrement: 1 } } });
    if (!taken.count || !(await this.startFreeMonth(professionalId, pro.countryCode))) return false;
    await this.notifications.notify({ userId: pro.userId, type: 'SUBSCRIPTION_UPDATED', title: '🎁 Your free month of Standard has started', body: `From your invitations. It lasts ${FREE_DAYS} days and ends on its own; nothing is charged.`, data: { url: '/pro/plans' } });
    return true;
  }

  /** Daily: invitations whose time is over without a completed job. */
  @Cron(CronExpression.EVERY_DAY_AT_5AM)
  async expireOld() {
    if (process.env.NODE_ENV === 'test' || process.env.SCHEDULER_ENABLED === 'false') return;
    await this.prisma.referral.updateMany({ where: { status: 'PENDING', createdAt: { lt: new Date(Date.now() - REFERRAL_DAYS * 864e5) } }, data: { status: 'EXPIRED', note: 'No completed job in time' } });
  }
}

@ApiTags('referrals')
@ApiBearerAuth()
@Controller('referrals')
export class ReferralsController {
  constructor(private referrals: ReferralsService) {}

  @Get('mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.referrals.mine(u);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Get('code/:code')
  lookup(@Param('code') code: string) {
    return this.referrals.lookup(code);
  }
}

@Global()
@Module({ controllers: [ReferralsController], providers: [ReferralsService], exports: [ReferralsService] })
export class ReferralsModule {}
