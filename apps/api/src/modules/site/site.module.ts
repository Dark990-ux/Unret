import { BadRequestException, Body, Controller, Get, Global, Injectable, Logger, Module, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { COMPANY } from '@unret/shared';
import { AuditService } from '../../common/audit.service';
import { AuthUser, ClientIp, CurrentUser, Permission, Public, Roles } from '../../common/decorators';
import { onlinePaymentsOn } from '../../common/online-payments';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

const COMPANY_KEYS = ['legalName', 'cui', 'tradeRegister', 'address', 'shareCapital', 'email', 'privacyEmail', 'phone'] as const;
type Company = Record<(typeof COMPANY_KEYS)[number], string>;

export type SiteSettings = {
  /** "Beta" label and "Feedback" button on every screen. */
  beta: { on: boolean; city: string };
  /** A notice shown at the top of every screen (maintenance, news…). */
  notice: { on: boolean; text: string; tone: 'info' | 'warning'; link: string };
  /** The company that runs UNRET, shown in the footer and the legal pages. */
  company: Company;
};

class BetaDto {
  @IsBoolean() on: boolean;
  @IsOptional() @IsString() @MaxLength(60) city?: string;
}
class NoticeDto {
  @IsBoolean() on: boolean;
  @IsString() @MaxLength(300) text: string;
  @IsIn(['info', 'warning']) tone: 'info' | 'warning';
  /** A page of the site ("/help") or an https:// address; empty for none. */
  @IsOptional() @IsString() @MaxLength(300) @Matches(/^$|^\/[^\s]*$|^https:\/\/[^\s]+$/, { message: 'The link must start with / or https://' }) link?: string;
}
class CompanyDto {
  @IsOptional() @IsString() @MaxLength(200) legalName?: string;
  @IsOptional() @IsString() @MaxLength(40) cui?: string;
  @IsOptional() @IsString() @MaxLength(60) tradeRegister?: string;
  @IsOptional() @IsString() @MaxLength(300) address?: string;
  @IsOptional() @IsString() @MaxLength(60) shareCapital?: string;
  @IsOptional() @IsString() @MaxLength(120) email?: string;
  @IsOptional() @IsString() @MaxLength(120) privacyEmail?: string;
  @IsOptional() @IsString() @MaxLength(40) phone?: string;
}
class SiteSettingsDto {
  @IsOptional() @ValidateNested() @Type(() => BetaDto) beta?: BetaDto;
  @IsOptional() @ValidateNested() @Type(() => NoticeDto) notice?: NoticeDto;
  @IsOptional() @ValidateNested() @Type(() => CompanyDto) company?: CompanyDto;
}
class BroadcastDto {
  @IsIn(['all', 'customers', 'professionals']) audience: 'all' | 'customers' | 'professionals';
  @IsString() @Length(3, 120) title: string;
  @IsString() @Length(3, 1000) body: string;
  /** Page opened from the notification, e.g. "/search". */
  @IsOptional() @IsString() @MaxLength(200) @Matches(/^$|^\/[^\s]*$/, { message: 'The link must be a page of the site, starting with /' }) url?: string;
}

const envBeta = () => ['on', 'yes', 'true', '1'].includes(String(process.env.BETA_MODE ?? '').toLowerCase());

@Injectable()
export class SiteSettingsService {
  private log = new Logger(SiteSettingsService.name);
  private cache: { at: number; env: string; value: SiteSettings } | null = null;
  constructor(private prisma: PrismaService, private audit: AuditService, private notifications: NotificationsService) {}

  private defaults(): SiteSettings {
    return {
      beta: { on: envBeta(), city: process.env.BETA_CITY?.trim() ?? '' },
      notice: { on: false, text: '', tone: 'info', link: '' },
      company: Object.fromEntries(COMPANY_KEYS.map((k) => [k, COMPANY[k]])) as Company,
    };
  }

  /** Current settings: what the owner saved, the server's settings (.env) for the rest. Cached a few seconds. */
  async get(): Promise<SiteSettings> {
    const env = `${process.env.BETA_MODE}|${process.env.BETA_CITY}`;
    if (this.cache && this.cache.env === env && Date.now() - this.cache.at < 10_000) return this.cache.value;
    const d = this.defaults();
    const rows = await this.prisma.siteSetting.findMany();
    const saved = Object.fromEntries(rows.map((r) => [r.key, r.value as Record<string, unknown>]));
    const value: SiteSettings = {
      beta: { ...d.beta, ...(saved.beta ?? {}) } as SiteSettings['beta'],
      notice: { ...d.notice, ...(saved.notice ?? {}) } as SiteSettings['notice'],
      company: { ...d.company, ...(saved.company ?? {}) } as Company,
    };
    this.cache = { at: Date.now(), env, value };
    return value;
  }

  /** What the website and app read at start. */
  async publicConfig() {
    const s = await this.get();
    return {
      beta: s.beta.on,
      betaCity: s.beta.on ? s.beta.city.trim() || null : null,
      onlinePayments: onlinePaymentsOn(),
      notice: s.notice.on && s.notice.text.trim() ? { text: s.notice.text.trim(), tone: s.notice.tone, link: s.notice.link || null } : null,
      company: s.company,
    };
  }

  async update(admin: AuthUser, dto: SiteSettingsDto, ip?: string) {
    const current = await this.get();
    const changed: string[] = [];
    for (const key of ['beta', 'notice', 'company'] as const) {
      if (!dto[key]) continue;
      const value = { ...current[key], ...dto[key] };
      await this.prisma.siteSetting.upsert({ where: { key }, create: { key, value: value as Prisma.InputJsonValue, updatedById: admin.id }, update: { value: value as Prisma.InputJsonValue, updatedById: admin.id } });
      changed.push(key);
    }
    this.cache = null;
    if (changed.length) await this.audit.log({ actorId: admin.id, action: 'admin.site.settings', entityType: 'SiteSetting', metadata: { changed, ...Object.fromEntries(changed.map((k) => [k, (dto as any)[k]])) }, ip });
    return this.adminView();
  }

  /** Settings plus what the server is connected to, so the owner sees at a glance what works. */
  async adminView() {
    const e = process.env;
    return {
      settings: await this.get(),
      server: {
        address: e.PUBLIC_WEB_URL || (e.WEB_ORIGIN ?? '').split(',')[0] || null,
        payments: onlinePaymentsOn() ? (e.PAYMENT_PROVIDER === 'stripe' ? (e.STRIPE_SECRET_KEY?.startsWith('sk_test_') ? 'stripe_test' : 'stripe') : 'simulated') : 'direct',
        email: !!e.SMTP_HOST,
        sms: !!e.SMS_PROVIDER && e.SMS_PROVIDER !== 'log',
        photoSuggestions: !!e.ANTHROPIC_API_KEY,
        fileStorage: e.STORAGE_DRIVER === 's3' ? 's3' : 'disk',
        // Push works once phones with the app registered; the server needs nothing more.
        appPush: (await this.prisma.pushDevice.count({ where: { platform: { in: ['android', 'ios'] } } })) > 0,
      },
    };
  }

  // ── Message to everyone ──

  private sending = false;

  async broadcast(admin: AuthUser, dto: BroadcastDto, ip?: string) {
    const recent = await this.prisma.auditLog.findFirst({ where: { action: 'admin.broadcast', createdAt: { gt: new Date(Date.now() - 2 * 60_000) } } });
    if (recent || this.sending) throw new BadRequestException('A message to everyone was sent less than 2 minutes ago. Wait a little before sending another.');
    const where: Prisma.UserWhereInput = {
      role: 'USER', status: 'ACTIVE',
      ...(dto.audience === 'professionals' ? { professional: { isNot: null } } : dto.audience === 'customers' ? { professional: null } : {}),
    };
    const ids = (await this.prisma.user.findMany({ where, select: { id: true } })).map((u) => u.id);
    await this.audit.log({ actorId: admin.id, action: 'admin.broadcast', entityType: 'User', metadata: { audience: dto.audience, title: dto.title, body: dto.body, url: dto.url || null, recipients: ids.length }, ip });
    // Sent in the background (in the app, by push and by email for those who allow it); the page does not wait.
    this.sending = true;
    void (async () => {
      try {
        for (const userId of ids) {
          await this.notifications.notify({ userId, type: 'ANNOUNCEMENT', title: dto.title, body: dto.body, data: { url: dto.url || '/notifications' } })
            .catch((e) => this.log.warn(`Message to ${userId} failed: ${(e as Error).message}`));
        }
      } finally { this.sending = false; }
    })();
    return { recipients: ids.length };
  }

  async broadcasts() {
    const rows = await this.prisma.auditLog.findMany({ where: { action: 'admin.broadcast' }, orderBy: { createdAt: 'desc' }, take: 20, include: { actor: { select: { name: true } } } });
    return rows.map((r) => ({ id: r.id, at: r.createdAt, by: r.actor?.name ?? null, ...(r.metadata as object) }));
  }

  async audienceCounts() {
    const base: Prisma.UserWhereInput = { role: 'USER', status: 'ACTIVE' };
    const [all, professionals] = await Promise.all([this.prisma.user.count({ where: base }), this.prisma.user.count({ where: { ...base, professional: { isNot: null } } })]);
    return { all, professionals, customers: all - professionals };
  }
}

/** Settings the website and app read at start: beta label, notice banner, online payments, company details. */
@ApiTags('app')
@Controller('app')
export class AppInfoController {
  constructor(private site: SiteSettingsService) {}
  @Public()
  @Get('config')
  config() {
    return this.site.publicConfig();
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin')
export class AdminSiteController {
  constructor(private site: SiteSettingsService) {}

  @Permission('settings.manage')
  @Get('site-settings')
  settings() {
    return this.site.adminView();
  }

  @Permission('settings.manage')
  @Put('site-settings')
  update(@CurrentUser() admin: AuthUser, @Body() dto: SiteSettingsDto, @ClientIp() ip: string) {
    return this.site.update(admin, dto, ip);
  }

  @Permission('users.broadcast')
  @Get('broadcasts')
  async broadcasts() {
    return { audiences: await this.site.audienceCounts(), sent: await this.site.broadcasts() };
  }

  @Permission('users.broadcast')
  @Post('broadcasts')
  broadcast(@CurrentUser() admin: AuthUser, @Body() dto: BroadcastDto, @ClientIp() ip: string) {
    return this.site.broadcast(admin, dto, ip);
  }
}

@Global()
@Module({ controllers: [AppInfoController, AdminSiteController], providers: [SiteSettingsService], exports: [SiteSettingsService] })
export class SiteModule {}
