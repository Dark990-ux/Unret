import { BadRequestException, Body, ConflictException, Controller, ForbiddenException, Global, HttpException, Injectable, Logger, Module, Post } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { createHmac, randomInt, timingSafeEqual } from 'crypto';
import { IsString, Length, Matches } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { SmsChannel } from '../notifications/channels';
import { ProfessionalsService } from '../professionals/professionals.service';

export const CODE_MINUTES = 10;
const MAX_TRIES = 5;
const PER_DAY = 5;
const RESEND_SECONDS = 60;

class SendDto { @IsString() @Length(6, 20) phone: string; }
class VerifyDto { @Matches(/^\d{6}$/, { message: 'The code has 6 digits' }) code: string; }

export { phoneCheckOn, phoneMissing } from './phone-rules';
import { phoneMissing } from './phone-rules';
import { emailMissing } from '../auth/email-rules';
import { signingSecret } from '../../common/production-check';

/** "07xx xxx xxx" or "+40 7xx…" → "+407xxxxxxxx". */
export function normalizePhone(raw: string) {
  let p = raw.replace(/[\s().-]/g, '');
  if (p.startsWith('00')) p = `+${p.slice(2)}`;
  if (/^0\d{9}$/.test(p)) p = `+4${p}`; // Romanian national format
  if (!/^\+[1-9]\d{7,14}$/.test(p)) throw new BadRequestException('Please enter a valid phone number, e.g. 0712 345 678');
  return p;
}

/**
 * Confirming a phone number with a 6-digit SMS code: new accounts do it before posting requests or offering
 * services, which keeps fake accounts out. Codes are stored only as a hash, expire after 10 minutes, allow 5 tries,
 * and are limited per person and per number; a number can belong to one account only.
 */
@Injectable()
export class PhoneService {
  private log = new Logger('Phone');
  constructor(private prisma: PrismaService, private sms: SmsChannel, private audit: AuditService, private professionals: ProfessionalsService) {}

  private hash(userId: string, phone: string, code: string) {
    return createHmac('sha256', signingSecret()).update(`phone:${userId}:${phone}:${code}`).digest('base64url');
  }

  /** Used before posting a request, booking, sending an offer: a confirmed email address and, when needed, phone. */
  async assertConfirmed(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { phoneRequired: true, phoneVerifiedAt: true, email: true, emailVerifiedAt: true } });
    // The email address comes first: it is where receipts, offers and password resets arrive.
    if (emailMissing(u)) throw new ForbiddenException({ statusCode: 403, code: 'EMAIL_VERIFICATION_REQUIRED', message: 'Please confirm your email address first. We sent you a link.' });
    if (phoneMissing(u)) throw new ForbiddenException({ statusCode: 403, code: 'PHONE_VERIFICATION_REQUIRED', message: 'Please confirm your phone number first' });
  }

  async send(user: AuthUser, raw: string) {
    const phone = normalizePhone(raw);
    const taken = await this.prisma.user.findFirst({ where: { phone, id: { not: user.id } }, select: { id: true } });
    if (taken) throw new ConflictException('This phone number is already used by another account');
    const now = Date.now();
    const last = await this.prisma.phoneVerification.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
    if (last && now - last.createdAt.getTime() < RESEND_SECONDS * 1000) throw new HttpException({ statusCode: 429, message: 'Please wait a minute before asking for another code' }, 429);
    const dayAgo = new Date(now - 864e5);
    const [mine, forNumber] = await Promise.all([
      this.prisma.phoneVerification.count({ where: { userId: user.id, createdAt: { gt: dayAgo } } }),
      this.prisma.phoneVerification.count({ where: { phone, createdAt: { gt: dayAgo } } }),
    ]);
    if (mine >= PER_DAY || forNumber >= PER_DAY) throw new HttpException({ statusCode: 429, message: 'Too many codes today. Please try again tomorrow or contact UNRET support.' }, 429);
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    await this.prisma.phoneVerification.create({ data: { userId: user.id, phone, codeHash: this.hash(user.id, phone, code), expiresAt: new Date(now + CODE_MINUTES * 60e3) } });
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { preferredLanguage: true } });
    const text = u.preferredLanguage === 'en' ? `UNRET: your code is ${code}. It expires in ${CODE_MINUTES} minutes. Do not give it to anyone.` : `UNRET: codul tău este ${code}. Expiră în ${CODE_MINUTES} minute. Nu îl da nimănui.`;
    await this.sms.send({ to: phone, subject: text, body: text });
    await this.audit.log({ actorId: user.id, action: 'phone.code_sent', entityType: 'User', entityId: user.id, metadata: { phone: `${phone.slice(0, 5)}…${phone.slice(-2)}` } });
    // Without an SMS provider (development, tests) the code is shown so the flow can be tried. Never in production.
    const showCode = !this.sms.configured && process.env.NODE_ENV !== 'production';
    return { sent: true, phone, expiresInMinutes: CODE_MINUTES, resendInSeconds: RESEND_SECONDS, ...(showCode ? { devCode: code } : {}) };
  }

  async verify(user: AuthUser, code: string) {
    const rec = await this.prisma.phoneVerification.findFirst({ where: { userId: user.id, usedAt: null }, orderBy: { createdAt: 'desc' } });
    if (!rec || rec.expiresAt < new Date()) throw new BadRequestException('The code has expired. Ask for a new one.');
    if (rec.attempts >= MAX_TRIES) throw new BadRequestException('Too many wrong tries. Ask for a new code.');
    const a = Buffer.from(this.hash(user.id, rec.phone, code));
    const b = Buffer.from(rec.codeHash);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      await this.prisma.phoneVerification.update({ where: { id: rec.id }, data: { attempts: { increment: 1 } } });
      throw new BadRequestException('Wrong code. Please check the SMS and try again.');
    }
    try {
      await this.prisma.$transaction([
        this.prisma.phoneVerification.update({ where: { id: rec.id }, data: { usedAt: new Date() } }),
        this.prisma.user.update({ where: { id: user.id }, data: { phone: rec.phone, phoneVerifiedAt: new Date() } }),
      ]);
    } catch {
      throw new ConflictException('This phone number is already used by another account');
    }
    await this.audit.log({ actorId: user.id, action: 'phone.verified', entityType: 'User', entityId: user.id });
    const pro = await this.prisma.professionalProfile.findUnique({ where: { userId: user.id }, select: { id: true } });
    if (pro) await this.professionals.recomputeVisibility(pro.id);
    return { verified: true, phone: rec.phone };
  }

  /** Daily: codes older than a day are deleted. */
  @Cron(CronExpression.EVERY_DAY_AT_4AM)
  async cleanup() {
    if (process.env.NODE_ENV === 'test' || process.env.SCHEDULER_ENABLED === 'false') return;
    const r = await this.prisma.phoneVerification.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - 864e5) } } });
    if (r.count) this.log.log(`Deleted ${r.count} old phone codes`);
  }
}

@ApiTags('auth')
@ApiBearerAuth()
@Controller('auth/phone')
export class PhoneController {
  constructor(private phone: PhoneService) {}

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('send')
  send(@CurrentUser() u: AuthUser, @Body() dto: SendDto) {
    return this.phone.send(u, dto.phone);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  verify(@CurrentUser() u: AuthUser, @Body() dto: VerifyDto) {
    return this.phone.verify(u, dto.code);
  }
}

@Global()
@Module({ controllers: [PhoneController], providers: [PhoneService], exports: [PhoneService] })
export class PhoneModule {}
