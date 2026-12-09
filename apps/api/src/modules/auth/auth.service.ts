import { ADMIN_ROLE_PERMISSIONS } from '@unret/shared';
import { BadRequestException, ConflictException, HttpException, Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { EmailChannel } from '../notifications/channels';
import { createHash, randomBytes } from 'crypto';
import { MfaService } from './mfa.service';
import { PasskeysService } from './passkeys.service';
import { StorageService } from '../files/storage.service';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { ReferralsService } from '../referrals/referrals.module';
import { phoneMissing } from '../phone/phone-rules';
import { emailCheckOn, emailMissing } from './email-rules';
import { LoginDto, RegisterDto } from './auth.dto';

/** `sessionId` stays on the server (removed before answering). */
export interface SessionTokens { accessToken: string; refreshToken: string; remember: boolean; sessionId: string }

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
// Pre-computed hash used to equalize timing when the user does not exist.
const DUMMY_HASH = bcrypt.hashSync('unret-timing-equalizer', 12);

/** How long a just-replaced session key is still accepted (several tabs refreshing at once). */
const ROTATION_GRACE_MS = 30_000;
/** Wrong passwords allowed per account before it has to wait. */
const LOCK_AFTER_FAILURES = 10;
const LOCK_WINDOW_MS = 15 * 60_000;
/** Email confirmation links: valid 48 hours; at most one a minute and 5 a day per person. */
const VERIFY_HOURS = 48;
const VERIFY_RESEND_SECONDS = 60;
const VERIFY_PER_DAY = 5;

@Injectable()
export class AuthService {
  private log = new Logger('Auth');
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private audit: AuditService,
    private email: EmailChannel,
    private referrals: ReferralsService,
    private mfa: MfaService,
    private passkeys: PasskeysService,
    private storage: StorageService,
  ) {}

  async register(dto: RegisterDto, ip?: string) {
    const country = await this.prisma.country.findFirst({ where: { code: dto.countryCode.toUpperCase(), isActive: true } });
    if (!country) throw new BadRequestException('UNRET is not yet available in this country');
    const email = dto.email?.trim().toLowerCase();
    const exists = await this.prisma.user.findFirst({
      where: { OR: [email ? { email } : undefined, dto.phone ? { phone: dto.phone } : undefined].filter(Boolean) as any },
    });
    if (exists) throw new ConflictException('An account with this email or phone already exists');

    const user = await this.prisma.user.create({
      data: {
        name: dto.name.trim(),
        email,
        phone: dto.phone,
        passwordHash: await bcrypt.hash(dto.password, 12),
        countryCode: country.code,
        preferredLanguage: dto.preferredLanguage ?? country.defaultLanguage,
        termsAcceptedAt: new Date(),
      },
    });
    await this.audit.log({ actorId: user.id, action: 'auth.register', entityType: 'User', entityId: user.id, ip, metadata: dto.referralCode ? { referralCode: dto.referralCode } : undefined });
    await this.referrals.attach(user.id, dto.referralCode).catch(() => undefined);
    // The confirmation link goes out right away; a problem sending it must not stop the sign-up.
    if (email) await this.sendEmailVerification(user.id).catch((e) => this.log.warn(`Confirmation email for ${user.id} not sent: ${(e as Error).message}`));
    return this.issueTokens(user.id, false);
  }

  async login(dto: LoginDto, ip?: string, userAgent?: string) {
    const id = dto.identifier.trim();
    const user = await this.prisma.user.findFirst({ where: id.includes('@') ? { email: id.toLowerCase() } : { phone: id } });
    // Guessing one account's password from many IP addresses: after 10 wrong passwords in 15 minutes
    // (since the last successful sign-in) the account waits, whatever the address.
    if (user) {
      const since = new Date(Math.max(Date.now() - LOCK_WINDOW_MS, user.lastLoginAt?.getTime() ?? 0));
      const failed = await this.prisma.auditLog.count({ where: { actorId: user.id, action: 'auth.login.failed', createdAt: { gt: since } } });
      if (failed >= LOCK_AFTER_FAILURES) throw new HttpException({ statusCode: 429, code: 'ACCOUNT_LOCKED', message: 'Too many wrong passwords. Try again in 15 minutes, or reset your password.' }, 429);
    }
    const ok = await bcrypt.compare(dto.password, user?.passwordHash ?? DUMMY_HASH);
    if (user && !ok) await this.audit.log({ actorId: user.id, action: 'auth.login.failed', entityType: 'User', entityId: user.id, ip });
    if (!user || !ok) throw new UnauthorizedException('Invalid credentials');
    if (user.status !== 'ACTIVE') throw new UnauthorizedException('This account is not active');

    let mfa = false;
    if (user.mfaEnabled) {
      if (!dto.mfaCode) return { mfaRequired: true };
      // A wrong code counts towards the same lock as a wrong password.
      if (!(await this.mfa.verify(user.id, dto.mfaCode))) {
        await this.audit.log({ actorId: user.id, action: 'auth.login.failed', entityType: 'User', entityId: user.id, ip, metadata: { mfa: true } });
        throw new UnauthorizedException('Invalid verification code');
      }
      mfa = true;
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ actorId: user.id, action: 'auth.login', entityType: 'User', entityId: user.id, ip, metadata: { mfa } });
    return this.issueTokens(user.id, mfa, userAgent, dto.remember ?? true);
  }

  /** Signing in with a passkey counts as two-step sign-in (the device and its fingerprint, face or screen lock). */
  async loginWithPasskey(ticket: string, response: any, ip?: string, userAgent?: string, remember = true) {
    const userId = await this.passkeys.verifyLogin(ticket, response);
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
    await this.audit.log({ actorId: userId, action: 'auth.login', entityType: 'User', entityId: userId, ip, metadata: { mfa: true, passkey: true } });
    return this.issueTokens(userId, true, userAgent, remember);
  }

  /**
   * Renewing the session. Each key works once and is replaced by a new one (with a new expiry date, so a session
   * used at least every JWT_REFRESH_TTL_DAYS days never ends). A key used again means it may have been copied:
   * every session of the account is then ended, except in two harmless cases:
   * - two tabs (or a tab and a reload) sending the same key moments apart;
   * - the answer with the new key never reached the device (app closed, signal lost), and the new key was never used.
   */
  async refresh(refreshToken: string, retried = false): Promise<SessionTokens> {
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: sha256(refreshToken) } });
    if (!stored) throw new UnauthorizedException('Invalid refresh token');
    const now = new Date();
    const mfa = stored.userAgent?.startsWith('mfa:') ?? false;
    const active = async () => (await this.prisma.user.findUnique({ where: { id: stored.userId }, select: { status: true } }))?.status === 'ACTIVE';

    if (stored.revokedAt) {
      if (stored.rotatedAt && stored.expiresAt > now) {
        const successor = stored.replacedById
          ? await this.prisma.refreshToken.findUnique({ where: { id: stored.replacedById } })
          : await this.prisma.refreshToken.findFirst({ where: { userId: stored.userId, userAgent: stored.userAgent, createdAt: { gte: stored.rotatedAt } }, orderBy: { createdAt: 'asc' } });
        const unused = successor && !successor.revokedAt && successor.expiresAt > now;
        if (unused && Date.now() - stored.rotatedAt.getTime() < ROTATION_GRACE_MS && (await active())) {
          return this.issueTokens(stored.userId, mfa, stored.userAgent ?? undefined, stored.remember);
        }
        if (unused && (await active())) {
          // The device never received the new key: it replaces that (unused) key.
          const claimed = await this.prisma.refreshToken.updateMany({ where: { id: successor.id, revokedAt: null }, data: { revokedAt: now } });
          if (claimed.count) {
            const next = await this.issueTokens(stored.userId, mfa, stored.userAgent ?? undefined, stored.remember);
            await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { replacedById: next.sessionId } });
            return next;
          }
        }
      }
      await this.prisma.refreshToken.updateMany({ where: { userId: stored.userId, revokedAt: null }, data: { revokedAt: now } });
      await this.audit.log({ actorId: stored.userId, action: 'auth.session.reuse', entityType: 'User', entityId: stored.userId });
      throw new UnauthorizedException('Refresh token reuse detected; please sign in again');
    }
    if (stored.expiresAt < now) throw new UnauthorizedException('Session expired');
    if (!(await active())) throw new UnauthorizedException();
    // Two requests with the same key at once: only one replaces it, the other takes the "two tabs" path above.
    const claimed = await this.prisma.refreshToken.updateMany({ where: { id: stored.id, revokedAt: null }, data: { revokedAt: now, rotatedAt: now } });
    if (!claimed.count) {
      if (retried) throw new UnauthorizedException('Invalid refresh token');
      return this.refresh(refreshToken, true);
    }
    const next = await this.issueTokens(stored.userId, mfa, stored.userAgent ?? undefined, stored.remember);
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { replacedById: next.sessionId } });
    return next;
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({ where: { tokenHash: sha256(refreshToken), revokedAt: null }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  // ── Forgot password ──

  private webBase() {
    return (process.env.PUBLIC_WEB_URL || (process.env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0]).trim().replace(/\/$/, '');
  }

  /** Creates a one-time link (only its hash is stored) and emails it. Used by "Forgot password?" and by administrators. */
  async sendPasswordReset(userId: string, opts: { byAdminId?: string; hours?: number } = {}) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, name: true, status: true, preferredLanguage: true } });
    if (!user?.email || user.status !== 'ACTIVE') return { sent: false };
    const token = randomBytes(32).toString('base64url');
    const hours = opts.hours ?? 1;
    await this.prisma.passwordResetToken.create({ data: { userId, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + hours * 3600e3), createdById: opts.byAdminId ?? null } });
    const ro = user.preferredLanguage === 'ro';
    await this.email.send({
      to: user.email, locale: user.preferredLanguage,
      subject: ro ? 'Setează o parolă nouă pentru UNRET' : 'Set a new UNRET password',
      body: ro
        ? `Salut ${user.name},\n\nAm primit o cerere de resetare a parolei${opts.byAdminId ? ' de la echipa UNRET' : ''}. Linkul este valabil ${hours === 1 ? 'o oră' : `${hours} ore`} și poate fi folosit o singură dată. Dacă nu ai cerut tu, ignoră acest email.`
        : `Hi ${user.name},\n\nWe received a request to reset your password${opts.byAdminId ? ' from the UNRET team' : ''}. The link works for ${hours === 1 ? 'one hour' : `${hours} hours`} and can be used once. If you did not ask for this, you can ignore this email.`,
      actionUrl: `${this.webBase()}/reset-password?token=${token}`,
    }).catch(() => undefined);
    await this.audit.log({ actorId: opts.byAdminId ?? userId, action: opts.byAdminId ? 'admin.user.password_reset_link' : 'auth.password.forgot', entityType: 'User', entityId: userId });
    return { sent: true, to: user.email };
  }

  /** Always answers the same way, so nobody can find out which emails have an account. */
  async forgotPassword(email: string) {
    const user = await this.prisma.user.findFirst({ where: { email: { equals: email.trim(), mode: 'insensitive' } }, select: { id: true } });
    if (user) {
      const recent = await this.prisma.passwordResetToken.count({ where: { userId: user.id, createdAt: { gt: new Date(Date.now() - 15 * 60e3) } } });
      if (recent < 3) await this.sendPasswordReset(user.id);
    }
    return { ok: true };
  }

  async resetPassword(token: string, password: string) {
    const row = await this.prisma.passwordResetToken.findUnique({ where: { tokenHash: createHash('sha256').update(token).digest('hex') } });
    if (!row || row.usedAt || row.expiresAt < new Date()) throw new BadRequestException('This link is no longer valid. Ask for a new one.');
    await this.prisma.$transaction([
      // The link arrived in their inbox, so the address is theirs: it counts as confirmed too.
      this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await bcrypt.hash(password, 12), ...(await this.confirmsEmail(row.userId)) } }),
      this.prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
      // Sign out everywhere: whoever had the old password loses access.
      this.prisma.refreshToken.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ actorId: row.userId, action: 'auth.password.reset', entityType: 'User', entityId: row.userId });
    return { ok: true };
  }

  async me(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        id: true, name: true, email: true, phone: true, role: true, adminRole: true, countryCode: true, preferredLanguage: true,
        avatarKey: true, city: true, addressText: true, mfaEnabled: true, createdAt: true, phoneVerifiedAt: true, phoneRequired: true, emailVerifiedAt: true,
        country: { select: { currency: true, defaultTimezone: true } },
        professional: { select: { id: true, visibility: true, businessName: true, accountType: true, companyId: true } },
      },
    });
    // Administrators: their role and what it allows (the website shows only the admin pages they can use).
    const adminRole = u.role === 'ADMIN' ? u.adminRole ?? 'OWNER' : null;
    // needsPhone: the apps ask to confirm a phone number before posting requests or offering services.
    // pendingEmail: a new address waiting for its link to be opened.
    const pending = await this.prisma.emailVerification.findFirst({ where: { userId, change: true, usedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' }, select: { email: true } });
    return { ...u, avatarUrl: this.storage.signedUrl(u.avatarKey), adminRole, adminPermissions: adminRole ? ADMIN_ROLE_PERMISSIONS[adminRole] : [], needsPhone: phoneMissing(u), emailVerified: !!u.emailVerifiedAt, needsEmail: emailMissing(u), pendingEmail: pending?.email ?? null };
  }

  // ── Confirming the email address ──

  /** Sends a one-time confirmation link to the account's email address. */
  async sendEmailVerification(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true, emailVerifiedAt: true, preferredLanguage: true, status: true } });
    if (!user.email || user.status !== 'ACTIVE') throw new BadRequestException('Add an email address to your account first');
    if (user.emailVerifiedAt) return { sent: false, verified: true, email: user.email };
    return this.sendLink(user, user.email, false);
  }

  /** At most one email a minute and VERIFY_PER_DAY a day per account (confirmations and address changes together). */
  private async checkEmailLimits(userId: string) {
    const now = Date.now();
    const last = await this.prisma.emailVerification.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    if (last && now - last.createdAt.getTime() < VERIFY_RESEND_SECONDS * 1000) throw new HttpException({ statusCode: 429, message: 'Please wait a minute before asking for another email' }, 429);
    if ((await this.prisma.emailVerification.count({ where: { userId, createdAt: { gt: new Date(now - 864e5) } } })) >= VERIFY_PER_DAY)
      throw new HttpException({ statusCode: 429, message: 'Too many emails today. Please try again tomorrow or contact UNRET support.' }, 429);
  }

  private async sendLink(user: { id: string; name: string; preferredLanguage: string }, to: string, change: boolean) {
    await this.checkEmailLimits(user.id);
    const token = randomBytes(32).toString('base64url');
    await this.prisma.emailVerification.create({ data: { userId: user.id, email: to, change, tokenHash: sha256(token), expiresAt: new Date(Date.now() + VERIFY_HOURS * 3600e3) } });
    const link = `${this.webBase()}/verify-email?token=${token}`;
    const ro = user.preferredLanguage !== 'en';
    await this.email.send({
      to, locale: user.preferredLanguage,
      subject: change ? (ro ? 'Confirmă noua adresă de email pentru UNRET' : 'Confirm your new email address for UNRET') : (ro ? 'Confirmă adresa de email pentru UNRET' : 'Confirm your email address for UNRET'),
      body: change
        ? (ro
          ? `Salut ${user.name},\n\nAi cerut ca această adresă să devină adresa contului tău UNRET. Apasă butonul de mai jos ca să confirmi. Linkul este valabil ${VERIFY_HOURS} de ore. Până atunci, contul folosește adresa veche. Dacă nu ai cerut tu schimbarea, ignoră acest email.`
          : `Hi ${user.name},\n\nYou asked to use this address for your UNRET account. Press the button below to confirm. The link works for ${VERIFY_HOURS} hours; until then the account keeps the old address. If you did not ask for this, you can ignore this email.`)
        : (ro
          ? `Salut ${user.name},\n\nApasă butonul de mai jos ca să confirmi că această adresă îți aparține. Linkul este valabil ${VERIFY_HOURS} de ore. Dacă nu ți-ai făcut cont pe UNRET, ignoră acest email.`
          : `Hi ${user.name},\n\nPress the button below to confirm that this address is yours. The link works for ${VERIFY_HOURS} hours. If you did not create a UNRET account, you can ignore this email.`),
      actionUrl: link,
      actionLabel: ro ? 'Confirmă adresa' : 'Confirm my address',
    });
    await this.audit.log({ actorId: user.id, action: change ? 'auth.email.change_requested' : 'auth.email.verification_sent', entityType: 'User', entityId: user.id });
    // Without email delivery (development) the link is shown so the flow can be tried. Never in production.
    const showLink = !this.email.configured && process.env.NODE_ENV !== 'production';
    return { sent: true, email: to, resendInSeconds: VERIFY_RESEND_SECONDS, ...(showLink ? { devLink: link } : {}) };
  }

  /**
   * Change (or add) the account's email address. The password is asked again; the new address only replaces the
   * old one once the link sent to it is opened. Without email confirmation (switched off) it changes right away.
   */
  async changeEmail(userId: string, newEmail: string, password: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, email: true, name: true, preferredLanguage: true, status: true, passwordHash: true } });
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new BadRequestException('Password is incorrect');
    const email = newEmail.trim().toLowerCase();
    if (email === user.email?.toLowerCase()) throw new BadRequestException('This is already your email address');
    if (email.endsWith('@unret.invalid')) throw new BadRequestException('Enter a valid email address');
    await this.assertEmailFree(email, userId);
    if (!emailCheckOn()) {
      await this.applyEmailChange(userId, user.email, email, null);
      return { changed: true, email };
    }
    // A newer request replaces older pending ones.
    await this.prisma.emailVerification.updateMany({ where: { userId, change: true, usedAt: null }, data: { expiresAt: new Date() } });
    return this.sendLink(user, email, true);
  }

  /** Stop a pending address change (the link already sent stops working). */
  async cancelEmailChange(userId: string) {
    await this.prisma.emailVerification.updateMany({ where: { userId, change: true, usedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } });
    return { ok: true };
  }

  private async assertEmailFree(email: string, userId: string) {
    const taken = await this.prisma.user.findFirst({ where: { email, NOT: { id: userId } }, select: { id: true } });
    if (taken) throw new ConflictException('An account with this email already exists');
  }

  private async applyEmailChange(userId: string, oldEmail: string | null, email: string, verifiedAt: Date | null) {
    try {
      await this.prisma.user.update({ where: { id: userId }, data: { email, emailVerifiedAt: verifiedAt } });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConflictException('An account with this email already exists');
      throw e;
    }
    await this.audit.log({ actorId: userId, action: 'auth.email.changed', entityType: 'User', entityId: userId });
    // Tell the old address, so a change the owner did not make is noticed.
    if (oldEmail && !oldEmail.endsWith('@unret.invalid')) {
      const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { name: true, preferredLanguage: true } });
      const ro = u?.preferredLanguage !== 'en';
      const masked = email.replace(/^(.{1,2})[^@]*(@.*)$/, '$1***$2');
      await this.email.send({
        to: oldEmail, locale: u?.preferredLanguage,
        subject: ro ? 'Adresa de email a contului UNRET a fost schimbată' : 'Your UNRET email address was changed',
        body: ro
          ? `Salut ${u?.name ?? ''},\n\nAdresa de email a contului tău UNRET este acum ${masked}. Dacă nu ai făcut tu această schimbare, schimbă-ți parola și scrie-ne imediat la asistența UNRET.`
          : `Hi ${u?.name ?? ''},\n\nYour UNRET account now uses ${masked}. If you did not make this change, change your password and contact UNRET support right away.`,
      }).catch((e) => this.log.warn(`Change notice for ${userId} not sent: ${(e as Error).message}`));
    }
  }

  /** The link from the email was opened: works without signing in (often opened on another device). */
  async verifyEmail(token: string) {
    const rec = await this.prisma.emailVerification.findUnique({ where: { tokenHash: sha256(token) }, include: { user: { select: { email: true, emailVerifiedAt: true, status: true } } } });
    if (!rec || rec.user.status !== 'ACTIVE') throw new BadRequestException('This link is no longer valid. Ask for a new one.');
    const sameAddress = rec.user.email?.toLowerCase() === rec.email.toLowerCase();
    // Opening a link again after it worked is harmless.
    if (rec.usedAt && sameAddress) return { ok: true, email: rec.email, already: true, changed: rec.change };
    if (rec.usedAt || rec.expiresAt < new Date()) throw new BadRequestException('This link is no longer valid. Ask for a new one.');
    const now = new Date();

    if (rec.change) {
      await this.assertEmailFree(rec.email, rec.userId);
      const used = await this.prisma.emailVerification.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: now } });
      if (!used.count) return { ok: true, email: rec.email, already: true, changed: true };
      await this.applyEmailChange(rec.userId, rec.user.email, rec.email, now);
      return { ok: true, email: rec.email, already: false, changed: true };
    }

    // A confirmation link for an address the account no longer uses does nothing.
    if (!sameAddress) throw new BadRequestException('This link is no longer valid. Ask for a new one.');
    if (rec.user.emailVerifiedAt) return { ok: true, email: rec.email, already: true, changed: false };
    const used = await this.prisma.emailVerification.updateMany({ where: { id: rec.id, usedAt: null }, data: { usedAt: now } });
    if (used.count) {
      await this.prisma.user.updateMany({ where: { id: rec.userId, emailVerifiedAt: null }, data: { emailVerifiedAt: now } });
      await this.audit.log({ actorId: rec.userId, action: 'auth.email.verified', entityType: 'User', entityId: rec.userId });
    }
    return { ok: true, email: rec.email, already: false, changed: false };
  }

  /** A password-reset link sent after the address was set proves the person reads that inbox. */
  private async confirmsEmail(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerifiedAt: true } });
    return u?.email && !u.emailVerifiedAt ? { emailVerifiedAt: new Date() } : {};
  }

  async changePassword(userId: string, current: string, next: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (!(await bcrypt.compare(current, user.passwordHash))) throw new BadRequestException('Current password is incorrect');
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(next, 12) } }),
      this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    ]);
    await this.audit.log({ actorId: userId, action: 'auth.password.change', entityType: 'User', entityId: userId });
    return { ok: true };
  }

  /** "Keep me signed in": JWT_REFRESH_TTL_DAYS (90) days from the last use. Otherwise SHORT_SESSION_HOURS (12) hours. */
  private async issueTokens(userId: string, mfa: boolean, userAgent?: string, remember = true): Promise<SessionTokens> {
    const accessToken = await this.jwt.signAsync(
      { sub: userId, mfa },
      { secret: this.config.getOrThrow('JWT_ACCESS_SECRET'), expiresIn: this.config.get('JWT_ACCESS_TTL') ?? '15m' },
    );
    const refreshToken = randomBytes(48).toString('base64url');
    const ms = remember ? Number(this.config.get('JWT_REFRESH_TTL_DAYS') ?? 90) * 864e5 : Number(this.config.get('SHORT_SESSION_HOURS') ?? 12) * 3600e3;
    const ua = (mfa ? 'mfa:' : '') + (userAgent?.replace(/^mfa:/, '') ?? '').slice(0, 200);
    const row = await this.prisma.refreshToken.create({
      data: { userId, tokenHash: sha256(refreshToken), expiresAt: new Date(Date.now() + ms), userAgent: ua, remember },
      select: { id: true },
    });
    return { accessToken, refreshToken, remember, sessionId: row.id };
  }
}
