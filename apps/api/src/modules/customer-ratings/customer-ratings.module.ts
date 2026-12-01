import { BadRequestException, Body, Controller, ForbiddenException, Global, Injectable, Module, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';
import { JobsService } from '../jobs/jobs.service';

export const CUSTOMER_TAGS = ['clear', 'punctual', 'paid_on_time', 'respectful', 'good_access'] as const;
export const CUSTOMER_FLAGS = ['no_show', 'late_payment', 'not_paid', 'rude', 'scope_changed'] as const;
/** A rating can be given within this many days after the job. */
export { RATE_DAYS, canRateCustomer } from './rules';
import { RATE_DAYS, canRateCustomer } from './rules';
/** The average is shown only from this many ratings (one professional cannot be recognised). */
export const MIN_FOR_AVERAGE = 3;
/** A problem is shown only when this many different professionals reported it (one person cannot brand a customer). */
export const MIN_FOR_WARNING = 2;

class RateCustomerDto {
  @IsInt() @Min(1) @Max(5) overall: number;
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(CUSTOMER_TAGS, { each: true }) tags?: string[];
  @IsOptional() @IsArray() @ArrayMaxSize(5) @IsIn(CUSTOMER_FLAGS, { each: true }) flags?: string[];
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

/**
 * Professionals rate customers privately after a job. Customers never see single ratings (no retaliation); other
 * professionals see a summary when that customer sends them a request. "Rude" also goes to the UNRET team.
 */
@Injectable()
export class CustomerRatingsService {
  constructor(private prisma: PrismaService, private jobs: JobsService, private audit: AuditService) {}

  async rate(user: AuthUser, jobId: string, dto: RateCustomerDto) {
    const { role } = await this.jobs.access(user, jobId);
    if (role !== 'professional') throw new ForbiddenException('Only the professional can rate the customer');
    const j = await this.prisma.job.findUniqueOrThrow({ where: { id: jobId }, include: { customerRating: true } });
    if (j.customerRating) throw new BadRequestException('You already rated this customer for this job');
    if (!canRateCustomer(j)) throw new BadRequestException(`Customers can be rated after a completed job, within ${RATE_DAYS} days`);
    const tags = [...new Set(dto.tags ?? [])];
    const flags = [...new Set(dto.flags ?? [])];
    const r = await this.prisma.customerRating.create({ data: { jobId, professionalId: j.professionalId, customerId: j.customerId, overall: dto.overall, tags, flags, note: dto.note?.trim() || null } });
    if (flags.includes('rude')) {
      // Serious behaviour is looked at by the team, not just counted.
      await this.prisma.report.create({ data: { reporterId: user.id, targetType: 'USER', targetId: j.customerId, reason: 'Customer rude or abusive (from a private customer rating)', details: [`Job ${jobId}`, dto.note?.trim()].filter(Boolean).join(' · ') } });
    }
    await this.audit.log({ actorId: user.id, action: 'customer.rate', entityType: 'Job', entityId: jobId, metadata: { overall: dto.overall, flags } });
    return { ok: true, id: r.id };
  }

  /** What another professional sees about a customer (never who wrote what). */
  async summary(customerId: string) {
    const [rows, jobs] = await Promise.all([
      this.prisma.customerRating.findMany({ where: { customerId }, select: { professionalId: true, overall: true, tags: true, flags: true } }),
      this.prisma.job.count({ where: { customerId, status: 'COMPLETED' } }),
    ]);
    const count = rows.length;
    const byPros = (key: 'tags' | 'flags', value: string) => new Set(rows.filter((r) => r[key].includes(value)).map((r) => r.professionalId)).size;
    const praise = CUSTOMER_TAGS.map((t) => ({ tag: t, count: byPros('tags', t) })).filter((x) => x.count >= MIN_FOR_WARNING).sort((a, b) => b.count - a.count).slice(0, 3);
    const warnings = CUSTOMER_FLAGS.map((f) => ({ flag: f, count: byPros('flags', f) })).filter((x) => x.count >= MIN_FOR_WARNING);
    return {
      completedJobs: jobs,
      ratings: count,
      average: count >= MIN_FOR_AVERAGE ? Math.round((rows.reduce((a, r) => a + r.overall, 0) / count) * 10) / 10 : null,
      praise, warnings,
    };
  }
}

@ApiTags('jobs')
@ApiBearerAuth()
@Controller('jobs')
export class CustomerRatingsController {
  constructor(private ratings: CustomerRatingsService) {}

  @Post(':id/rate-customer')
  rate(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RateCustomerDto) {
    return this.ratings.rate(u, id, dto);
  }
}

@Global()
@Module({ controllers: [CustomerRatingsController], providers: [CustomerRatingsService], exports: [CustomerRatingsService] })
export class CustomerRatingsModule {}
