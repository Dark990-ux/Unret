import { MAX_MONEY_MINOR } from '../../common/money';
import { BadRequestException, Body, Controller, Get, Global, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Coupon, Prisma } from '@prisma/client';
import { IsBoolean, IsDateString, IsInt, IsOptional, IsString, Length, Matches, Max, Min } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Permission, Roles } from '../../common/decorators';
import { PrismaService } from '../../common/prisma.service';

type Tx = Prisma.TransactionClient;
const SETTLED = ['CONFIRMED', 'RECORDED', 'SUCCEEDED', 'PARTIALLY_REFUNDED'] as const;

export class CodeDto { @IsString() @Length(3, 30) code: string; }
class CouponDto {
  @Matches(/^[A-Za-z0-9-]{3,30}$/, { message: 'Use 3–30 letters, digits or dashes' }) code: string;
  @IsString() @Length(3, 80) title: string;
  @IsOptional() @IsInt() @Min(1) @Max(100) percentOff?: number;
  @IsOptional() @IsInt() @Min(100) @Max(MAX_MONEY_MINOR) amountOffMinor?: number;
  @IsOptional() @IsInt() @Min(100) @Max(MAX_MONEY_MINOR) maxDiscountMinor?: number;
  @IsOptional() @IsInt() @Min(0) @Max(MAX_MONEY_MINOR) minAmountMinor?: number;
  @IsOptional() @IsBoolean() firstJobOnly?: boolean;
  @IsOptional() @IsBoolean() autoApply?: boolean;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsInt() @Min(1) maxRedemptions?: number;
  @IsOptional() @IsInt() @Min(1) @Max(100) perUserLimit?: number;
}
class CouponUpdateDto {
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsDateString() endsAt?: string;
}

/**
 * Coupons for customers paying through UNRET. UNRET pays the discount out of its own fee for that payment, so the
 * professional always receives the full agreed price, and a discount is never larger than UNRET's fee.
 * One coupon per job, and it covers every payment of that job through UNRET: a deposit and the rest each get
 * their part (e.g. −10% of each), and "at most" / fixed amounts count for the whole job.
 * "BUNVENIT10" (−10%, at most 50 lei, first paid job) is applied by itself to new customers.
 */
@Injectable()
export class CouponsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /**
   * The discount for one payment: percent or amount, capped by the coupon's limit, UNRET's fee and the payment.
   * `givenMinor` is what earlier payments of the same job already received: the coupon's fixed amount and its
   * "at most" limit are for the whole job, not for each payment.
   */
  discount(c: Pick<Coupon, 'percentOff' | 'amountOffMinor' | 'maxDiscountMinor'>, chargeMinor: number, feeMinor: number, givenMinor = 0) {
    const raw = c.percentOff ? Math.round((chargeMinor * c.percentOff) / 100) : (c.amountOffMinor ?? 0) - givenMinor;
    const cap = (c.maxDiscountMinor ?? Infinity) - givenMinor;
    return Math.max(0, Math.min(raw, cap, feeMinor, chargeMinor));
  }

  /** Discounts already given on a job (successful payments), and the coupon they came from. */
  private async given(jobId: string) {
    const rows = await this.prisma.couponRedemption.findMany({ where: { jobId, status: 'USED' }, include: { coupon: true }, orderBy: { createdAt: 'asc' } });
    return { coupon: rows[0]?.coupon ?? null, minor: rows.reduce((s, r) => s + r.discountMinor, 0) };
  }

  /** Jobs other than this one that used the coupon (a job's deposit and rest count once). */
  private async jobsUsing(where: Prisma.CouponRedemptionWhereInput, jobId: string) {
    const rows = await this.prisma.couponRedemption.findMany({ where: { ...where, jobId: { not: jobId } }, distinct: ['jobId'], select: { jobId: true } });
    return rows.length;
  }

  /** Why a coupon cannot be used for this job (null = it can). */
  private async problem(c: Coupon, userId: string, jobId: string, chargeMinor: number, currency: string) {
    const now = new Date();
    if (!c.active || (c.startsAt && c.startsAt > now)) return 'This code is not valid';
    if (c.endsAt && c.endsAt < now) return 'This code has expired';
    if (c.currency !== currency) return 'This code is not valid for this payment';
    if (c.minAmountMinor && chargeMinor < c.minAmountMinor) return 'The payment is too small for this code';
    if (c.maxRedemptions) {
      const used = await this.jobsUsing({ couponId: c.id, status: { in: ['USED', 'RESERVED'] } }, jobId);
      if (used >= c.maxRedemptions) return 'This code has been used up';
    }
    const mine = await this.jobsUsing({ couponId: c.id, userId, status: 'USED' }, jobId);
    if (mine >= c.perUserLimit) return 'You already used this code';
    if (c.firstJobOnly) {
      const before = await this.prisma.job.count({ where: { customerId: userId, id: { not: jobId }, OR: [{ status: 'COMPLETED' }, { payments: { some: { status: { in: [...SETTLED] } } } }] } });
      if (before > 0) return 'This code is only for your first job';
    }
    return null;
  }

  private async autoCoupon(userId: string, jobId: string, chargeMinor: number, currency: string) {
    const list = await this.prisma.coupon.findMany({ where: { autoApply: true, active: true }, orderBy: { createdAt: 'asc' } });
    for (const c of list) if (!(await this.problem(c, userId, jobId, chargeMinor, currency))) return c;
    return null;
  }

  /**
   * The coupon for a job's next payment through UNRET. Once a payment of the job used a coupon, the same coupon
   * continues for the job's other payments (what was promised stays valid). Otherwise: the code the customer
   * entered, else an automatic one.
   */
  async pick(userId: string, jobId: string, chargeMinor: number, feeMinor: number, currency: string) {
    const given = await this.given(jobId);
    const reserved = await this.prisma.couponRedemption.findFirst({ where: { jobId, status: 'RESERVED' }, include: { coupon: true }, orderBy: { createdAt: 'desc' } });
    let coupon: Coupon | null;
    if (given.coupon) coupon = given.coupon.currency === currency ? given.coupon : null;
    else coupon = reserved?.coupon && !(await this.problem(reserved.coupon, userId, jobId, chargeMinor, currency)) ? reserved.coupon : await this.autoCoupon(userId, jobId, chargeMinor, currency);
    if (!coupon) return null;
    const discountMinor = this.discount(coupon, chargeMinor, feeMinor, given.minor);
    return discountMinor > 0 ? { coupon, discountMinor, givenMinor: given.minor, redemptionId: reserved?.couponId === coupon.id ? reserved.id : null } : null;
  }

  /** Called when a discounted payment page is created. */
  async attachToPayment(tx: Tx, p: { userId: string; jobId: string; couponId: string; redemptionId: string | null; paymentId: string; discountMinor: number }) {
    if (p.redemptionId) await tx.couponRedemption.update({ where: { id: p.redemptionId }, data: { paymentId: p.paymentId, discountMinor: p.discountMinor } });
    else await tx.couponRedemption.create({ data: { couponId: p.couponId, userId: p.userId, jobId: p.jobId, paymentId: p.paymentId, discountMinor: p.discountMinor } });
  }

  /** Payment result: a successful payment uses the coupon; a failed one leaves it for the next try. */
  async onPaymentResult(paymentId: string, ok: boolean) {
    if (ok) await this.prisma.couponRedemption.updateMany({ where: { paymentId, status: 'RESERVED' }, data: { status: 'USED' } });
    else await this.prisma.couponRedemption.updateMany({ where: { paymentId, status: 'RESERVED' }, data: { paymentId: null } });
  }

  /** A fully refunded payment gives the coupon back. */
  async onRefund(paymentId: string) {
    await this.prisma.couponRedemption.updateMany({ where: { paymentId, status: { in: ['USED', 'RESERVED'] } }, data: { status: 'RELEASED' } });
  }

  // ── Customer ──

  /**
   * What the job page shows about the discount:
   * - usedMinor: already taken off earlier payments of this job;
   * - discountMinor: what comes off if the customer pays everything that is left now;
   * - depositDiscountMinor: what comes off if they pay only the deposit (`depositMinor` > 0);
   * - used: the job's discount was given in full (nothing more comes off).
   */
  async forJob(userId: string, job: { id: string; currency: string }, chargeMinor: number, feeBps: number, depositMinor = 0) {
    const given = await this.given(job.id);
    const fee = (amount: number) => Math.round((amount * feeBps) / 10000);
    const next = chargeMinor > 0 ? await this.pick(userId, job.id, chargeMinor, fee(chargeMinor), job.currency) : null;
    const coupon = next?.coupon ?? given.coupon;
    if (!coupon) return null;
    const depositDiscountMinor = next && depositMinor > 0 && depositMinor < chargeMinor ? this.discount(coupon, depositMinor, fee(depositMinor), given.minor) : 0;
    return {
      code: coupon.code, title: coupon.title,
      discountMinor: next?.discountMinor ?? 0, depositDiscountMinor, usedMinor: given.minor,
      used: given.minor > 0 && !next, auto: !!next && !given.coupon && !next.redemptionId,
    };
  }

  async apply(user: AuthUser, jobId: string, raw: string, chargeMinor: number, feeBps: number, currency: string) {
    const code = raw.trim().toUpperCase();
    const c = await this.prisma.coupon.findUnique({ where: { code } });
    if (!c) throw new BadRequestException('This code is not valid');
    if (await this.prisma.couponRedemption.findFirst({ where: { jobId, status: 'USED' } })) throw new BadRequestException('A discount was already used for this job');
    const problem = await this.problem(c, user.id, jobId, chargeMinor, currency);
    if (problem) throw new BadRequestException(problem);
    const fee = Math.round((chargeMinor * feeBps) / 10000);
    if (this.discount(c, chargeMinor, fee) <= 0) throw new BadRequestException('This code gives no discount for this payment');
    await this.prisma.$transaction([
      this.prisma.couponRedemption.updateMany({ where: { jobId, status: 'RESERVED' }, data: { status: 'RELEASED' } }),
      this.prisma.couponRedemption.create({ data: { couponId: c.id, userId: user.id, jobId } }),
    ]);
    await this.audit.log({ actorId: user.id, action: 'coupon.apply', entityType: 'Job', entityId: jobId, metadata: { code } });
  }

  async remove(user: AuthUser, jobId: string) {
    await this.prisma.couponRedemption.updateMany({ where: { jobId, userId: user.id, status: 'RESERVED' }, data: { status: 'RELEASED' } });
  }

  /** For new customers (dashboard): the welcome offer they can still use. */
  async welcome(user: AuthUser) {
    const c = await this.autoCoupon(user.id, '-', 10_000_00, 'RON');
    return c ? { title: c.title, percentOff: c.percentOff, maxDiscountMinor: c.maxDiscountMinor } : null;
  }

  // ── UNRET team ──

  async adminList() {
    const rows = await this.prisma.coupon.findMany({ orderBy: { createdAt: 'desc' } });
    const stats = await this.prisma.couponRedemption.groupBy({ by: ['couponId'], where: { status: 'USED' }, _count: true, _sum: { discountMinor: true } });
    return rows.map((c) => { const st = stats.find((x) => x.couponId === c.id); return { ...c, used: st?._count ?? 0, costMinor: st?._sum.discountMinor ?? 0 }; });
  }

  async create(admin: AuthUser, dto: CouponDto) {
    if (!dto.percentOff === !dto.amountOffMinor) throw new BadRequestException('Give either a percentage or an amount');
    const code = dto.code.toUpperCase();
    if (await this.prisma.coupon.findUnique({ where: { code } })) throw new BadRequestException('This code already exists');
    const c = await this.prisma.coupon.create({ data: { ...dto, code, startsAt: dto.startsAt ? new Date(dto.startsAt) : null, endsAt: dto.endsAt ? new Date(dto.endsAt) : null, createdById: admin.id } });
    await this.audit.log({ actorId: admin.id, action: 'coupon.create', entityType: 'Coupon', entityId: c.id, metadata: { code } });
    return c;
  }

  async update(admin: AuthUser, id: string, dto: CouponUpdateDto) {
    const c = await this.prisma.coupon.findUnique({ where: { id } });
    if (!c) throw new NotFoundException();
    const u = await this.prisma.coupon.update({ where: { id }, data: { active: dto.active, endsAt: dto.endsAt ? new Date(dto.endsAt) : undefined } });
    await this.audit.log({ actorId: admin.id, action: 'coupon.update', entityType: 'Coupon', entityId: id, metadata: dto as object });
    return u;
  }
}

@ApiTags('coupons')
@ApiBearerAuth()
@Controller('coupons')
export class CouponsController {
  constructor(private coupons: CouponsService) {}

  @Get('welcome')
  welcome(@CurrentUser() u: AuthUser) {
    return this.coupons.welcome(u);
  }
}

@ApiTags('admin')
@ApiBearerAuth()
@Roles('ADMIN')
@Controller('admin/coupons')
export class AdminCouponsController {
  constructor(private coupons: CouponsService) {}

  @Get()
  @Permission('payments.view')
  list() {
    return this.coupons.adminList();
  }

  @Post()
  @Permission('coupons.manage')
  create(@CurrentUser() u: AuthUser, @Body() dto: CouponDto) {
    return this.coupons.create(u, dto);
  }

  @Patch(':id')
  @Permission('coupons.manage')
  update(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CouponUpdateDto) {
    return this.coupons.update(u, id, dto);
  }
}

@Global()
@Module({ controllers: [CouponsController, AdminCouponsController], providers: [CouponsService], exports: [CouponsService] })
export class CouponsModule {}
