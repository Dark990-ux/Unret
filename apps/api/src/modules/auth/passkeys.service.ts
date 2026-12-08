import { BadRequestException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import * as bcrypt from 'bcryptjs';
import { createHash } from 'crypto';
import { AuditService } from '../../common/audit.service';
import { PrismaService } from '../../common/prisma.service';
import { MfaService } from './mfa.service';
import { SecurityNotices } from './security-notice';

const MAX_PASSKEYS = 20;
const CHALLENGE_MINUTES = 5;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/** Where passkeys belong: the website's domain. PASSKEY_RP_ID overrides it (e.g. "unret.ro" to cover www and beta). */
export function passkeyConfig(env = process.env) {
  const web = (env.PUBLIC_WEB_URL || (env.WEB_ORIGIN ?? 'http://localhost:3000').split(',')[0]).trim();
  const rpID = env.PASSKEY_RP_ID || new URL(web).hostname;
  const origins = [...new Set([web, ...(env.WEB_ORIGIN ?? '').split(','), ...(env.PASSKEY_EXTRA_ORIGINS ?? '').split(',')]
    .map((o) => o.trim().replace(/\/$/, '')).filter(Boolean))];
  return { rpID, origins, rpName: 'UNRET' };
}

interface Ticket { c: string; p: 'reg' | 'login'; u?: string }

/**
 * Passkeys: sign in with the fingerprint, face or screen lock of a phone or computer instead of a password.
 * A passkey is a key pair made on the device; UNRET keeps only the public half, so a database leak gives nothing
 * to sign in with, and passkeys only work on the real UNRET site (no phishing).
 *
 * The challenge travels in a short signed ticket (nothing is stored until it is answered); each answered challenge is
 * recorded so the same signed answer cannot be sent twice.
 */
@Injectable()
export class PasskeysService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private audit: AuditService,
    private mfa: MfaService,
    private notices: SecurityNotices,
  ) {}

  list(userId: string) {
    return this.prisma.passkey.findMany({
      where: { userId }, orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, createdAt: true, lastUsedAt: true, backedUp: true, deviceType: true },
    });
  }

  /** Adding a passkey: the password again (and a two-step code if that is on), since a passkey can sign in alone. */
  async registrationOptions(userId: string, password: string, code?: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, name: true, email: true, phone: true, passwordHash: true, mfaEnabled: true, passkeys: { select: { credentialId: true, transports: true } } } });
    if (!(await bcrypt.compare(password, user.passwordHash))) throw new BadRequestException('Password is incorrect');
    if (user.mfaEnabled && !(code && (await this.mfa.verify(userId, code)))) throw new BadRequestException('Enter the code from your authenticator app');
    if (user.passkeys.length >= MAX_PASSKEYS) throw new BadRequestException('You have the maximum number of passkeys. Remove one first.');
    const { rpID, rpName } = passkeyConfig();
    const options = await generateRegistrationOptions({
      rpName, rpID,
      userName: user.email ?? user.phone ?? user.name,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(user.id),
      attestationType: 'none',
      excludeCredentials: user.passkeys.map((p) => ({ id: p.credentialId, transports: p.transports as AuthenticatorTransport[] })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    });
    return { ticket: await this.sign({ c: options.challenge, p: 'reg', u: userId }), options };
  }

  async register(userId: string, ticket: string, response: RegistrationResponseJSON, name?: string) {
    const t = await this.open(ticket, 'reg');
    if (t.u !== userId) throw new BadRequestException('This request has expired. Please try again.');
    const { rpID, origins } = passkeyConfig();
    let result;
    try {
      result = await verifyRegistrationResponse({ response, expectedChallenge: t.c, expectedOrigin: origins, expectedRPID: rpID, requireUserVerification: true });
    } catch {
      throw new BadRequestException('The passkey could not be saved. Please try again.');
    }
    if (!result.verified) throw new BadRequestException('The passkey could not be saved. Please try again.');
    await this.consume(t.c);
    const { credential, credentialDeviceType, credentialBackedUp } = result.registrationInfo;
    if (await this.prisma.passkey.findUnique({ where: { credentialId: credential.id } })) throw new BadRequestException('This passkey is already saved');
    const label = (name ?? '').trim().slice(0, 60) || 'Passkey';
    const saved = await this.prisma.passkey.create({
      data: {
        userId, credentialId: credential.id, publicKey: Buffer.from(credential.publicKey), counter: BigInt(credential.counter),
        transports: credential.transports ?? [], deviceType: credentialDeviceType, backedUp: credentialBackedUp, name: label,
      },
      select: { id: true, name: true, createdAt: true, lastUsedAt: true, backedUp: true, deviceType: true },
    });
    await this.audit.log({ actorId: userId, action: 'auth.passkey.add', entityType: 'Passkey', entityId: saved.id });
    await this.notices.send(userId, 'passkey_added', { name: label });
    return saved;
  }

  async rename(userId: string, id: string, name: string) {
    const label = name.trim().slice(0, 60);
    if (!label) throw new BadRequestException('Enter a name');
    const r = await this.prisma.passkey.updateMany({ where: { id, userId }, data: { name: label } });
    if (!r.count) throw new NotFoundException('Passkey not found');
    return { ok: true };
  }

  async remove(userId: string, id: string) {
    const p = await this.prisma.passkey.findFirst({ where: { id, userId } });
    if (!p) throw new NotFoundException('Passkey not found');
    await this.prisma.passkey.delete({ where: { id } });
    await this.audit.log({ actorId: userId, action: 'auth.passkey.remove', entityType: 'Passkey', entityId: id });
    await this.notices.send(userId, 'passkey_removed', { name: p.name });
    return { ok: true };
  }

  /** Signing in: the browser offers the passkeys it has for UNRET; no account name needed. */
  async loginOptions() {
    const { rpID } = passkeyConfig();
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' });
    return { ticket: await this.sign({ c: options.challenge, p: 'login' }), options };
  }

  /** Checks the signed answer; returns the account it signs in to. */
  async verifyLogin(ticket: string, response: AuthenticationResponseJSON): Promise<string> {
    const t = await this.open(ticket, 'login');
    const key = await this.prisma.passkey.findUnique({ where: { credentialId: String(response?.id ?? '') }, include: { user: { select: { status: true } } } });
    if (!key) throw new UnauthorizedException('This passkey is not saved on UNRET. Sign in with your password, then add it in Settings.');
    const { rpID, origins } = passkeyConfig();
    let result;
    try {
      result = await verifyAuthenticationResponse({
        response, expectedChallenge: t.c, expectedOrigin: origins, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: key.credentialId, publicKey: new Uint8Array(key.publicKey), counter: Number(key.counter), transports: key.transports as AuthenticatorTransport[] },
      });
    } catch {
      throw new UnauthorizedException('Signing in with the passkey did not work. Please try again.');
    }
    if (!result.verified) throw new UnauthorizedException('Signing in with the passkey did not work. Please try again.');
    await this.consume(t.c);
    if (key.user.status !== 'ACTIVE') throw new UnauthorizedException('This account is not active');
    await this.prisma.passkey.update({ where: { id: key.id }, data: { counter: BigInt(result.authenticationInfo.newCounter), lastUsedAt: new Date(), backedUp: result.authenticationInfo.credentialBackedUp } });
    return key.userId;
  }

  private secret() {
    return `${this.config.getOrThrow<string>('JWT_ACCESS_SECRET')}:passkey`;
  }
  private sign(t: Ticket) {
    return this.jwt.signAsync(t, { secret: this.secret(), expiresIn: `${CHALLENGE_MINUTES}m` });
  }
  private async open(ticket: string, purpose: Ticket['p']): Promise<Ticket> {
    try {
      const t = await this.jwt.verifyAsync<Ticket>(String(ticket ?? ''), { secret: this.secret() });
      if (t.p === purpose && t.c) return t;
    } catch { /* below */ }
    throw new BadRequestException('This request has expired. Please try again.');
  }
  /** Each challenge can be answered once. */
  private async consume(challenge: string) {
    const now = new Date();
    await this.prisma.usedChallenge.deleteMany({ where: { expiresAt: { lt: now } } });
    try {
      await this.prisma.usedChallenge.create({ data: { hash: sha256(challenge), expiresAt: new Date(now.getTime() + (CHALLENGE_MINUTES + 1) * 60_000) } });
    } catch {
      throw new BadRequestException('This request has expired. Please try again.');
    }
  }
}
