import { Controller, Get, Global, Injectable, Module, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { randomBytes } from 'crypto';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/**
 * "Invite a colleague": each professional has a personal code and link. The inviter sees who joined with it and
 * who has completed their first job. There is no reward for now.
 */
@Injectable()
export class ReferralsService {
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
    return {
      code, link: `${this.webBase()}/r/${code}`,
      joined: rows.length, working: rows.filter((r) => r.status === 'WORKING').length,
      // Only the first name: the inviter does not need more.
      invited: rows.map((r) => ({ firstName: r.referee.name.split(/\s+/)[0], status: r.status, createdAt: r.createdAt, firstJobAt: r.firstJobAt })),
    };
  }

  /** Public, for the invitation page: is the code valid and who sent it (first name only). */
  async lookup(code: string) {
    const p = await this.prisma.professionalProfile.findUnique({ where: { referralCode: code.trim().toUpperCase() }, select: { businessName: true, user: { select: { name: true, status: true } } } });
    if (!p || p.user.status !== 'ACTIVE') return { valid: false };
    return { valid: true, inviter: p.businessName ?? p.user.name.split(/\s+/)[0] };
  }

  /** At sign-up. A wrong or unknown code never blocks signing up; it is just ignored. */
  async attach(userId: string, code?: string) {
    if (!code?.trim()) return;
    const referrer = await this.prisma.professionalProfile.findUnique({ where: { referralCode: code.trim().toUpperCase() }, select: { id: true, userId: true, user: { select: { status: true } } } });
    if (!referrer || referrer.userId === userId || referrer.user.status !== 'ACTIVE') return;
    await this.prisma.referral.create({ data: { referrerId: referrer.id, refereeUserId: userId, code: code.trim().toUpperCase() } }).catch(() => undefined);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
    await this.notifications.notify({
      userId: referrer.userId, type: 'REFERRAL_UPDATED', title: `${u.name.split(/\s+/)[0]} joined with your invitation`,
      body: 'Thank you for inviting them to UNRET.', data: { url: '/pro/invite' },
    });
  }

  /** After a job is completed: marks an invited professional's first completed job (for a customer other than the inviter). */
  async onJobCompleted(professionalId: string, customerId: string) {
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: professionalId }, select: { userId: true, user: { select: { name: true } } } });
    if (!pro) return;
    const ref = await this.prisma.referral.findUnique({ where: { refereeUserId: pro.userId }, include: { referrer: { select: { userId: true } } } });
    if (!ref || ref.status !== 'PENDING' || customerId === ref.referrer.userId) return;
    const claimed = await this.prisma.referral.updateMany({ where: { id: ref.id, status: 'PENDING' }, data: { status: 'WORKING', firstJobAt: new Date() } });
    if (!claimed.count) return;
    await this.notifications.notify({
      userId: ref.referrer.userId, type: 'REFERRAL_UPDATED', title: `${pro.user.name.split(/\s+/)[0]} completed their first job`,
      body: 'The colleague you invited finished their first job on UNRET.', data: { url: '/pro/invite' },
    });
    await this.audit.log({ action: 'referral.first_job', entityType: 'Referral', entityId: ref.id, metadata: { referrer: ref.referrerId, referee: professionalId } });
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
