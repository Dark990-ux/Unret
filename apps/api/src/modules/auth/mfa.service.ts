import { BadRequestException, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { createHash, randomInt } from 'crypto';
import { authenticator as base } from 'otplib';
import * as QRCode from 'qrcode';
import { AuditService } from '../../common/audit.service';
import { decrypt, encrypt } from '../../common/crypto';
import { PrismaService } from '../../common/prisma.service';
import { SecurityNotices } from './security-notice';

/** Codes from the authenticator app change every 30 s; one step either side is accepted for clock drift. */
const totp = base.clone({ window: 1 });
const STEP_SECONDS = 30;
const RECOVERY_CODES = 10;
/** No 0/O, 1/I/L: easy to copy from paper. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const normalize = (code: string) => code.toUpperCase().replace(/[^A-Z0-9]/g, '');
const readSecret = (stored: string) => (stored.startsWith('v1:') ? decrypt(stored) : stored);

/**
 * Two-step sign-in with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password...):
 * after the password, a 6-digit code from the app. Ten one-time backup codes cover a lost phone.
 *
 * - The secret is stored encrypted.
 * - Each code works once (a code seen by someone over the shoulder cannot be reused within its 30 s).
 * - Wrong codes count towards the same lock as wrong passwords (10 in 15 minutes).
 */
@Injectable()
export class MfaService implements OnModuleInit {
  private log = new Logger('Mfa');
  constructor(private prisma: PrismaService, private audit: AuditService, private notices: SecurityNotices) {}

  /** Secrets saved before they were encrypted are encrypted once, at start-up. */
  async onModuleInit() {
    const legacy = await this.prisma.user.findMany({ where: { mfaSecret: { not: null }, NOT: { mfaSecret: { startsWith: 'v1:' } } }, select: { id: true, mfaSecret: true } });
    for (const u of legacy) await this.prisma.user.update({ where: { id: u.id }, data: { mfaSecret: encrypt(u.mfaSecret!) } });
    if (legacy.length) this.log.log(`Encrypted ${legacy.length} two-step sign-in secret(s)`);
  }

  async status(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaEnabled: true } });
    const recoveryCodesLeft = u.mfaEnabled ? await this.prisma.mfaRecoveryCode.count({ where: { userId, usedAt: null } }) : 0;
    return { enabled: u.mfaEnabled, recoveryCodesLeft };
  }

  /** Step 1: a new secret, shown as a QR code (and as text, for typing in). Not active until confirmed with a code. */
  async setup(userId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaEnabled: true, email: true, phone: true } });
    if (user.mfaEnabled) throw new BadRequestException('Two-step sign-in is already on');
    const secret = totp.generateSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaSecret: encrypt(secret), mfaLastStep: null } });
    const otpauthUrl = totp.keyuri(user.email ?? user.phone ?? 'UNRET', 'UNRET', secret);
    return { secret, otpauthUrl, qrDataUrl: await QRCode.toDataURL(otpauthUrl, { margin: 1, width: 220 }) };
  }

  /** Step 2: the first code from the app proves it was set up; two-step sign-in starts and backup codes are made. */
  async enable(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaEnabled: true, mfaSecret: true } });
    if (user.mfaEnabled) throw new BadRequestException('Two-step sign-in is already on');
    if (!user.mfaSecret || !(await this.useTotp(userId, user.mfaSecret, code))) throw new BadRequestException('Invalid code');
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    const recoveryCodes = await this.newRecoveryCodes(userId);
    await this.audit.log({ actorId: userId, action: 'auth.mfa.enable', entityType: 'User', entityId: userId });
    await this.notices.send(userId, 'mfa_on');
    return { ok: true, recoveryCodes };
  }

  /** Turning it off needs the password and a code (or a backup code). */
  async disable(userId: string, password: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaEnabled: true, passwordHash: true } });
    if (!user.mfaEnabled) return { ok: true };
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new BadRequestException('Password is incorrect');
    if (!(await this.verify(userId, code))) throw new BadRequestException('Invalid code');
    await this.turnOff(userId);
    await this.audit.log({ actorId: userId, action: 'auth.mfa.disable', entityType: 'User', entityId: userId });
    await this.notices.send(userId, 'mfa_off');
    return { ok: true };
  }

  /** New backup codes (the old ones stop working). Needs a current code. */
  async regenerate(userId: string, code: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { mfaEnabled: true } });
    if (!user.mfaEnabled) throw new BadRequestException('Two-step sign-in is off');
    if (!(await this.verify(userId, code))) throw new BadRequestException('Invalid code');
    const recoveryCodes = await this.newRecoveryCodes(userId);
    await this.audit.log({ actorId: userId, action: 'auth.mfa.recovery_codes', entityType: 'User', entityId: userId });
    await this.notices.send(userId, 'recovery_codes');
    return { recoveryCodes };
  }

  /** Clears everything (also used by administrators after checking who the person is). */
  async turnOff(userId: string) {
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: false, mfaSecret: null, mfaLastStep: null } }),
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
    ]);
  }

  /**
   * A 6-digit app code, or a backup code (used up). Used at sign-in and for sensitive changes.
   * Returns false for a wrong, expired or already used code.
   */
  async verify(userId: string, code: string): Promise<boolean> {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { mfaSecret: true, mfaEnabled: true } });
    if (!u?.mfaEnabled || !u.mfaSecret) return false;
    const clean = code.replace(/\s/g, '');
    if (/^\d{6}$/.test(clean)) return this.useTotp(userId, u.mfaSecret, clean);
    const n = normalize(clean);
    if (n.length !== 10) return false;
    const used = await this.prisma.mfaRecoveryCode.updateMany({ where: { userId, codeHash: sha256(n), usedAt: null }, data: { usedAt: new Date() } });
    if (used.count) await this.audit.log({ actorId: userId, action: 'auth.mfa.recovery_code_used', entityType: 'User', entityId: userId });
    return used.count === 1;
  }

  /** Checks the code and records its time step, so the same code (or an older one) is refused next time. */
  private async useTotp(userId: string, stored: string, code: string) {
    let delta: number | null;
    try { delta = totp.checkDelta(code, readSecret(stored)); } catch { return false; }
    if (delta === null) return false;
    const step = Math.floor(Date.now() / 1000 / STEP_SECONDS) + delta;
    const claimed = await this.prisma.user.updateMany({ where: { id: userId, OR: [{ mfaLastStep: null }, { mfaLastStep: { lt: step } }] }, data: { mfaLastStep: step } });
    return claimed.count === 1;
  }

  private async newRecoveryCodes(userId: string) {
    const codes = Array.from({ length: RECOVERY_CODES }, () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join(''));
    await this.prisma.$transaction([
      this.prisma.mfaRecoveryCode.deleteMany({ where: { userId } }),
      this.prisma.mfaRecoveryCode.createMany({ data: codes.map((c) => ({ userId, codeHash: sha256(c) })) }),
    ]);
    return codes.map((c) => `${c.slice(0, 5)}-${c.slice(5)}`);
  }
}
