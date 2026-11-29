import { ArgumentsHost, Body, Catch, Controller, Get, Global, HttpException, Injectable, Logger, Module, NotFoundException, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { ErrorStatus, Prisma } from '@prisma/client';
import { hasAdminPermission } from '@unret/shared';
import { IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { createHash } from 'crypto';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Permission, Public } from '../../common/decorators';
import { PageQuery, pageResult, paginate } from '../../common/pagination';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

/** Occurrences older than this are deleted (the group, with its count, stays). */
export const ERROR_EVENT_KEEP_DAYS = 30;
/** Administrators are alerted about the same group at most once in this many hours. */
const ALERT_EVERY_HOURS = 6;

class ReportDto {
  @IsIn(['web', 'app']) source: 'web' | 'app';
  @IsString() @MaxLength(200) name: string;
  @IsString() @MaxLength(2000) message: string;
  @IsOptional() @IsString() @MaxLength(12000) stack?: string;
  /** Screen or page, e.g. /jobs/[id] */
  @IsOptional() @IsString() @MaxLength(300) where?: string;
  @IsOptional() @IsIn(['ios', 'android', 'web']) platform?: string;
  @IsOptional() @IsString() @MaxLength(200) device?: string;
  @IsOptional() @IsString() @MaxLength(60) release?: string;
  @IsOptional() @IsObject() extra?: Record<string, unknown>;
}
class ListQuery extends PageQuery {
  @IsOptional() @IsIn(['api', 'web', 'app']) source?: string;
  @IsOptional() @IsIn(['OPEN', 'RESOLVED', 'IGNORED', 'all']) status?: string;
  @IsOptional() @IsString() @MaxLength(100) q?: string;
}
class UpdateDto {
  @IsIn(['OPEN', 'RESOLVED', 'IGNORED']) status: ErrorStatus;
}

type Capture = { source: 'api' | 'web' | 'app'; name: string; message: string; stack?: string | null; where?: string | null; userId?: string | null; platform?: string | null; device?: string | null; release?: string | null; method?: string | null; status?: number | null; extra?: Record<string, unknown> | null };

/** Remove what changes between occurrences of the same error (ids, numbers, quoted values, query strings). */
export function normalizeMessage(m: string) {
  return m
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>')
    .replace(/\b[0-9a-f]{16,}\b/gi, '<hex>')
    .replace(/\d+/g, '<n>')
    .replace(/(["'`])(?:(?!\1).){1,200}\1/g, '<value>')
    .replace(/\?[^\s]*/g, '')
    .trim()
    .slice(0, 300);
}
/** Where the error happened, without line numbers (they change with every release). */
export function topFrame(stack?: string | null) {
  const line = (stack ?? '').split('\n').map((l) => l.trim()).find((l) => /^at |@/.test(l) && !/node_modules|internal\//.test(l));
  if (!line) return '';
  return line.replace(/:\d+:\d+\)?$/, '').replace(/\?.*$/, '').replace(/^at /, '').slice(0, 200);
}
/** Ids in addresses become [id], so /jobs/123 and /jobs/456 are the same place. */
export const routeShape = (path?: string | null) => (path ?? '').split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, '[id]').replace(/\/\d+(?=\/|$)/g, '/[n]').slice(0, 300) || null;
const clean = (s: string | null | undefined, max: number) => (s ? s.replace(/(token|key|password|secret)=[^&\s]+/gi, '$1=…').slice(0, max) : null);

/**
 * Error log built into UNRET: errors from the server, the website and the app are grouped by kind,
 * counted, and shown to administrators (Administration → Errors). A new kind of error, or one that
 * comes back after being marked fixed, alerts the administrators who can see errors.
 */
@Injectable()
export class ErrorsService {
  private log = new Logger('Errors');

  constructor(private prisma: PrismaService, private notifications: NotificationsService, private audit: AuditService) {}

  async capture(c: Capture) {
    try {
      const message = clean(c.message, 2000) || c.name || 'Error';
      const where = routeShape(c.where);
      const fingerprint = createHash('sha256').update([c.source, c.name, normalizeMessage(message), topFrame(c.stack) || where || ''].join('|')).digest('hex');
      const now = new Date();
      const before = await this.prisma.errorGroup.findUnique({ where: { fingerprint }, select: { id: true, status: true, alertedAt: true } });
      const group = await this.prisma.errorGroup.upsert({
        where: { fingerprint },
        create: { fingerprint, source: c.source, name: c.name.slice(0, 200), message: message.slice(0, 500), where, count: 1, lastRelease: c.release ?? null },
        // A fixed error that happens again is open again ("came back").
        update: { count: { increment: 1 }, lastSeenAt: now, where: where ?? undefined, lastRelease: c.release ?? undefined, ...(before?.status === 'RESOLVED' ? { status: 'OPEN', resolvedAt: null, resolvedById: null } : {}) },
      });
      await this.prisma.errorEvent.create({
        data: {
          groupId: group.id, message, stack: clean(c.stack, 12000), where: clean(c.where, 300), userId: c.userId ?? null, platform: c.platform ?? null, device: clean(c.device, 200),
          release: c.release ?? null, method: c.method ?? null, status: c.status ?? null, extra: (c.extra ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
      const isNew = !before;
      const cameBack = before?.status === 'RESOLVED';
      const quiet = before?.alertedAt && now.getTime() - before.alertedAt.getTime() < ALERT_EVERY_HOURS * 3600e3;
      if ((isNew || cameBack) && !quiet && before?.status !== 'IGNORED') await this.alert(group.id, c.source, message, cameBack);
      return { id: group.id };
    } catch (e) {
      // Recording an error must never cause another one.
      this.log.warn(`Could not record error: ${(e as Error).message}`);
      return null;
    }
  }

  private async alert(groupId: string, source: string, message: string, cameBack: boolean) {
    await this.prisma.errorGroup.update({ where: { id: groupId }, data: { alertedAt: new Date() } });
    const admins = await this.prisma.user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true, adminRole: true } });
    const where = { api: 'server', web: 'website', app: 'app' }[source] ?? source;
    for (const a of admins.filter((x) => hasAdminPermission(x.adminRole ?? 'OWNER', 'errors.view'))) {
      await this.notifications.notify({
        userId: a.id, type: 'ERROR_ALERT',
        title: cameBack ? `An error came back (${where})` : `New error (${where})`,
        body: message.slice(0, 200), data: { url: `/admin/errors/${groupId}`, groupId },
      }).catch(() => undefined);
    }
  }

  async list(q: ListQuery) {
    const where: Prisma.ErrorGroupWhereInput = {
      ...(q.source ? { source: q.source } : {}),
      ...(!q.status || q.status === 'OPEN' ? { status: 'OPEN' } : q.status === 'all' ? {} : { status: q.status as ErrorStatus }),
      ...(q.q ? { OR: [{ message: { contains: q.q, mode: 'insensitive' } }, { name: { contains: q.q, mode: 'insensitive' } }, { where: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const day = new Date(Date.now() - 864e5);
    const [rows, total, open, last24h, newToday] = await Promise.all([
      this.prisma.errorGroup.findMany({ where, ...paginate(q), orderBy: { lastSeenAt: 'desc' } }),
      this.prisma.errorGroup.count({ where }),
      this.prisma.errorGroup.count({ where: { status: 'OPEN' } }),
      this.prisma.errorEvent.count({ where: { createdAt: { gte: day } } }),
      this.prisma.errorGroup.count({ where: { firstSeenAt: { gte: day } } }),
    ]);
    // People affected (distinct signed-in users) per group, and occurrences in the last 24 hours.
    const ids = rows.map((r) => r.id);
    const [users, recent] = ids.length ? await Promise.all([
      this.prisma.$queryRaw<{ groupId: string; n: bigint }[]>`SELECT "groupId", COUNT(DISTINCT "userId") AS n FROM "ErrorEvent" WHERE "groupId" = ANY(${ids}) AND "userId" IS NOT NULL GROUP BY "groupId"`,
      this.prisma.errorEvent.groupBy({ by: ['groupId'], where: { groupId: { in: ids }, createdAt: { gte: day } }, _count: true }),
    ]) : [[], []];
    const u = new Map(users.map((x) => [x.groupId, Number(x.n)]));
    const r24 = new Map(recent.map((x) => [x.groupId, x._count]));
    return { ...pageResult(rows.map((g) => ({ ...g, fingerprint: undefined, usersAffected: u.get(g.id) ?? 0, last24h: r24.get(g.id) ?? 0 })), total, q), stats: { open, last24h, newToday } };
  }

  async detail(id: string) {
    const g = await this.prisma.errorGroup.findUnique({ where: { id }, include: { events: { orderBy: { createdAt: 'desc' }, take: 50 } } });
    if (!g) throw new NotFoundException('Error not found');
    const userIds = [...new Set(g.events.map((e) => e.userId).filter(Boolean))] as string[];
    const people = await this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, email: true } });
    const byDevice = g.events.reduce<Record<string, number>>((m, e) => { const k = e.platform ?? 'unknown'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
    return { ...g, fingerprint: undefined, people, byPlatform: byDevice, events: g.events.map((e) => ({ ...e, user: people.find((p) => p.id === e.userId) ?? null })) };
  }

  async update(admin: AuthUser, id: string, status: ErrorStatus) {
    const g = await this.prisma.errorGroup.update({ where: { id }, data: { status, resolvedAt: status === 'RESOLVED' ? new Date() : null, resolvedById: status === 'RESOLVED' ? admin.id : null } }).catch(() => null);
    if (!g) throw new NotFoundException('Error not found');
    await this.audit.log({ actorId: admin.id, action: `error.${status.toLowerCase()}`, entityType: 'ErrorGroup', entityId: id });
    return this.detail(id);
  }

  /** Deletes old occurrences; groups (and their counts) stay. */
  async prune() {
    const r = await this.prisma.errorEvent.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - ERROR_EVENT_KEEP_DAYS * 864e5) } } });
    return r.count;
  }
}

/**
 * Records unexpected server errors (anything that is not a normal "bad request / not found / forbidden" answer),
 * then lets Nest answer as usual.
 */
@Catch()
export class ErrorCaptureFilter extends BaseExceptionFilter {
  constructor(applicationRef: any, private errors: ErrorsService) {
    super(applicationRef);
  }
  catch(exception: unknown, host: ArgumentsHost) {
    const status = exception instanceof HttpException ? exception.getStatus() : 500;
    if (status >= 500 && host.getType() === 'http') {
      const req = host.switchToHttp().getRequest();
      const e = exception instanceof Error ? exception : new Error(String(exception));
      void this.errors.capture({ source: 'api', name: e.name, message: e.message, stack: e.stack, where: `${req.method} ${routeShape(req.originalUrl ?? req.url)}`, method: req.method, status, userId: req.user?.id ?? null, platform: 'server', release: process.env.APP_VERSION ?? null });
    }
    super.catch(exception, host);
  }
}

@ApiTags('errors')
@Controller('errors')
export class ErrorsController {
  constructor(private errors: ErrorsService) {}

  /** The app and the website report crashes here (signed in or not). */
  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @Post()
  async report(@Body() dto: ReportDto, @Req() req: any) {
    await this.errors.capture({ ...dto, userId: req.user?.id ?? null });
    return { ok: true };
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/errors')
export class AdminErrorsController {
  constructor(private errors: ErrorsService) {}

  @Permission('errors.view')
  @Get()
  list(@Query() q: ListQuery) {
    return this.errors.list(q);
  }

  @Permission('errors.view')
  @Get(':id')
  one(@Param('id') id: string) {
    return this.errors.detail(id);
  }

  @Permission('errors.view')
  @Patch(':id')
  update(@CurrentUser() u: AuthUser, @Param('id') id: string, @Body() dto: UpdateDto) {
    return this.errors.update(u, id, dto.status);
  }
}

@Global()
@Module({ controllers: [ErrorsController, AdminErrorsController], providers: [ErrorsService], exports: [ErrorsService] })
export class ErrorsModule {}
