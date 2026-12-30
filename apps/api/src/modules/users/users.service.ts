import { BadRequestException, Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../files/storage.service';
import { UpdateMeDto } from './users.controller';

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService, private storage: StorageService, private audit: AuditService) {}

  async update(userId: string, dto: UpdateMeDto) {
    if (dto.avatarKey) this.storage.assertOwned(dto.avatarKey, userId, 'avatar');
    const u = await this.prisma.user.update({
      where: { id: userId },
      data: dto,
      select: { id: true, name: true, preferredLanguage: true, addressText: true, city: true, avatarKey: true },
    });
    return { ...u, avatarUrl: this.storage.signedUrl(u.avatarKey) };
  }

  /**
   * The numbers on the "My account" page: requests, jobs, professionals, money paid through UNRET and how
   * complete and protected the account is. Counts only, nothing that is not already visible to the person.
   */
  async summary(userId: string) {
    const paidStatuses = ['SUCCEEDED', 'CONFIRMED', 'RECORDED', 'PARTIALLY_REFUNDED'] as const;
    const [u, open, drafts, active, completed, hired, saved, written, toReview, paid, addresses, alerts, passkeys] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { createdAt: true, mfaEnabled: true, phoneVerifiedAt: true, emailVerifiedAt: true, email: true, avatarKey: true, city: true, country: { select: { currency: true } } } }),
      this.prisma.serviceRequest.count({ where: { customerId: userId, status: { in: ['PUBLISHED', 'OFFERS_RECEIVED'] } } }),
      this.prisma.serviceRequest.count({ where: { customerId: userId, status: 'DRAFT' } }),
      this.prisma.job.count({ where: { customerId: userId, status: { in: ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'DISPUTED'] } } }),
      this.prisma.job.count({ where: { customerId: userId, status: 'COMPLETED' } }),
      this.prisma.job.groupBy({ by: ['professionalId'], where: { customerId: userId, status: 'COMPLETED' } }),
      this.prisma.savedProfessional.count({ where: { userId } }),
      this.prisma.review.count({ where: { customerId: userId } }),
      this.prisma.job.count({ where: { customerId: userId, status: 'COMPLETED', review: null } }),
      this.prisma.payment.aggregate({ where: { job: { customerId: userId }, status: { in: [...paidStatuses] } }, _sum: { grossMinor: true, refundedMinor: true } }),
      this.prisma.savedAddress.count({ where: { userId } }),
      this.prisma.availabilityAlert.count({ where: { userId } }),
      this.prisma.passkey.count({ where: { userId } }),
    ]);
    return {
      memberSince: u.createdAt,
      requests: { open, drafts },
      jobs: { active, completed },
      professionals: { hired: hired.length, saved },
      reviews: { written, toWrite: toReview },
      paid: { amountMinor: (paid._sum.grossMinor ?? 0) - (paid._sum.refundedMinor ?? 0), currency: u.country?.currency ?? 'RON' },
      addresses,
      alerts,
      security: { twoFactor: u.mfaEnabled, passkeys, phoneVerified: !!u.phoneVerifiedAt, emailVerified: !u.email || !!u.emailVerifiedAt },
      profile: { photo: !!u.avatarKey, city: !!u.city },
    };
  }

  /**
   * GDPR right of access (Art. 15) and portability (Art. 20): everything UNRET keeps about the person,
   * in one JSON file. Secrets (password, two-factor key, full IBAN) and staff-only notes are left out.
   */
  async exportData(userId: string) {
    await this.audit.log({ actorId: userId, action: 'user.data_export', entityType: 'User', entityId: userId });
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        professional: {
          include: {
            services: true, portfolio: true, availabilityRules: true, availabilityBlock: true, bookingPeriods: true,
            verifications: { select: { id: true, type: true, status: true, createdAt: true, reviewedAt: true } },
            offers: { include: { revisions: true } },
            jobs: { include: { changes: true, payments: true, events: true, photos: true } },
            reviews: true,
            payoutAccount: { select: { holderName: true, ibanLast4: true, countryCode: true, bankCode: true, showToCustomers: true, createdAt: true, updatedAt: true } },
          },
        },
        requests: { include: { attachments: true } },
        customerJobs: { include: { changes: true, payments: true, events: true, photos: true } },
        reviewsWritten: true,
        messages: { select: { id: true, conversationId: true, body: true, kind: true, createdAt: true } },
        notifications: { orderBy: { createdAt: 'desc' }, take: 500 },
        notificationPrefs: true,
        pushDevices: { select: { platform: true, createdAt: true } },
        savedProfessionals: true,
        savedAddresses: true,
        availabilityAlerts: true,
        reports: true,
        supportTickets: { include: { messages: { where: { internal: false }, select: { body: true, fromStaff: true, createdAt: true, attachmentKeys: true } } } },
        companyMemberships: true,
      },
    });
    const { passwordHash: _p, mfaSecret: _m, ...safe } = user;
    // Staff names on support replies stay private, as in the app ("UNRET Support").
    const supportTickets = safe.supportTickets.map(({ assigneeId: _a, resolvedById: _r, ...t }) => t);
    const customerRatings = await this.prisma.customerRating.findMany({ where: { customerId: userId }, select: { overall: true, tags: true, flags: true, createdAt: true } });
    return { exportedAt: new Date().toISOString(), format: 'unret-export-v2', customerRatingsReceived: { note: 'Ratings professionals gave you after jobs (who gave each one is not shown).', ratings: customerRatings }, note: 'Personal data UNRET keeps about you (GDPR art. 15 and 20). Passwords, security keys and the full bank account number are never included.', data: { ...safe, supportTickets } };
  }

  /**
   * Anonymizes the account. Job, payment and review records are retained (with the personal
   * identifiers removed) because they are needed for the other party, legal and accounting obligations.
   */
  async deleteAccount(userId: string, password: string) {
    const me = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { passwordHash: true } });
    if (!password || !(await bcrypt.compare(password, me.passwordHash))) throw new BadRequestException('Password is incorrect');
    const active = await this.prisma.job.count({
      where: {
        status: { in: ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'DISPUTED'] },
        OR: [{ customerId: userId }, { professional: { userId } }],
      },
    });
    if (active > 0) throw new BadRequestException('Please complete or cancel your active jobs before deleting your account');
    await this.anonymize(userId, userId, 'user.delete');
    return { ok: true };
  }

  /** Jobs still running for this person (as customer or professional): an account cannot be deleted while any is open. */
  activeJobs(userId: string) {
    return this.prisma.job.count({ where: { status: { in: ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'DISPUTED'] }, OR: [{ customerId: userId }, { professional: { userId } }] } });
  }

  /** Removes the personal data of an account (by the person, or by the UNRET team on request). */
  async anonymize(userId: string, actorId: string, action: string, metadata?: object) {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          status: 'DELETED', name: 'Deleted user', email: `deleted+${userId}@unret.invalid`, phone: null,
          addressText: null, city: null, avatarKey: null, mfaSecret: null, mfaEnabled: false, mfaLastStep: null, passwordHash: '!',
        },
      });
      await tx.refreshToken.updateMany({ where: { userId }, data: { revokedAt: new Date() } });
      await tx.pushDevice.deleteMany({ where: { userId } });
      await tx.passkey.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await tx.savedAddress.deleteMany({ where: { userId } });
      await tx.serviceRequest.updateMany({ where: { customerId: userId, status: { in: ['DRAFT', 'PUBLISHED', 'OFFERS_RECEIVED'] } }, data: { status: 'CANCELLED', cancelledAt: new Date() } });
      await tx.professionalProfile.updateMany({
        where: { userId },
        data: { visibility: 'HIDDEN', acceptingRequests: false, biography: null, businessName: 'Deleted professional', baseLat: null, baseLng: null },
      });
      await this.audit.log({ actorId, action, entityType: 'User', entityId: userId, metadata }, tx);
    });
  }

  async saved(userId: string) {
    const rows = await this.prisma.savedProfessional.findMany({
      where: { userId },
      include: { professional: { include: { user: { select: { name: true, avatarKey: true } } } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      professionalId: r.professionalId,
      name: r.professional.businessName ?? r.professional.user.name,
      headline: r.professional.headline,
      city: r.professional.city,
      ratingAvg: r.professional.ratingAvg,
      ratingCount: r.professional.ratingCount,
      avatarUrl: this.storage.signedUrl(r.professional.user.avatarKey),
    }));
  }

  async save(userId: string, professionalId: string) {
    await this.prisma.savedProfessional.upsert({
      where: { userId_professionalId: { userId, professionalId } },
      create: { userId, professionalId },
      update: {},
    });
    return { ok: true };
  }

  async unsave(userId: string, professionalId: string) {
    await this.prisma.savedProfessional.deleteMany({ where: { userId, professionalId } });
    return { ok: true };
  }
}
