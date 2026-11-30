import { Body, Controller, Get, Global, Injectable, Logger, Module, NotFoundException, Param, ParseUUIDPipe, Put } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PlanInvoice } from '@prisma/client';
import { INVOICING, vatOf } from '@unret/shared';
import { IsOptional, IsString, Length, MaxLength } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';

/** Buyer details on the invoice (e-Factura needs a name and an address; a CUI for companies). */
class BillingDto {
  @IsString() @Length(2, 200) billingName: string;
  @IsOptional() @IsString() @MaxLength(20) billingVatCode?: string;
  @IsString() @Length(3, 300) billingAddress: string;
  @IsString() @Length(2, 120) billingCity: string;
  @IsString() @Length(2, 60) billingCounty: string;
}

/** What an invoicing service must do. SmartBill is the one UNRET will use (sends to ANAF e-Factura). */
export interface InvoiceProvider {
  name: string;
  issue(inv: PlanInvoice): Promise<{ series: string; number: string }>;
}

/** Development and tests: numbers invoices locally ("TEST-000001"); nothing is sent anywhere. */
class TestInvoiceProvider implements InvoiceProvider {
  name = 'test';
  constructor(private prisma: PrismaService) {}
  async issue() {
    const n = (await this.prisma.planInvoice.count({ where: { provider: 'test', status: 'ISSUED' } })) + 1;
    return { series: 'TEST', number: String(n).padStart(6, '0') };
  }
}

/**
 * SmartBill: not connected yet. Until the account, API token and the exact API details are in place,
 * invoices wait as PENDING (nothing is lost) and are issued automatically once it works.
 */
class SmartBillProvider implements InvoiceProvider {
  name = 'smartbill';
  async issue(): Promise<{ series: string; number: string }> {
    throw new Error('SmartBill is not connected yet');
  }
}

/**
 * Invoices for the professionals' plans: one per paid period, made right after the payment and kept for the
 * period accounting law requires. Prices include VAT; the VAT part is shown only when the company is a VAT payer.
 */
@Injectable()
export class InvoicingService {
  private log = new Logger('Invoicing');
  private provider: InvoiceProvider;

  constructor(private prisma: PrismaService, private audit: AuditService) {
    this.provider = process.env.INVOICING_PROVIDER === 'smartbill' ? new SmartBillProvider() : new TestInvoiceProvider(prisma);
  }

  /** VAT status: the INVOICE_VAT_PAYER setting ("true"/"false") overrides company.ts until it is filled in there. */
  vatPayer(): boolean | null {
    const env = process.env.INVOICE_VAT_PAYER;
    return env === 'true' ? true : env === 'false' ? false : INVOICING.vatPayer;
  }

  /** Called for every paid plan period. Safe to call twice for the same period. */
  async recordPayment(p: { subscriptionId: string; periodStart: Date; periodEnd: Date }) {
    const sub = await this.prisma.professionalSubscription.findUniqueOrThrow({ where: { id: p.subscriptionId }, include: { plan: true, professional: { include: { user: { select: { name: true, email: true } } } } } });
    if (sub.plan.priceMinor <= 0) return null;
    const existing = await this.prisma.planInvoice.findUnique({ where: { subscriptionId_periodStart: { subscriptionId: sub.id, periodStart: p.periodStart } } });
    if (existing) return existing;
    const pro = sub.professional;
    const { netMinor, vatMinor, rate } = vatOf(sub.plan.priceMinor, this.vatPayer());
    const fmt = (d: Date) => d.toISOString().slice(0, 10);
    const inv = await this.prisma.planInvoice.create({
      data: {
        professionalId: pro.id, subscriptionId: sub.id, periodStart: p.periodStart, periodEnd: p.periodEnd,
        description: `Abonament UNRET ${sub.plan.name}, ${fmt(p.periodStart)} – ${fmt(p.periodEnd)}`,
        grossMinor: sub.plan.priceMinor, netMinor, vatMinor, vatRate: rate, currency: sub.plan.currency,
        buyer: { name: pro.billingName ?? pro.businessName ?? pro.user.name, vatCode: pro.billingVatCode, address: pro.billingAddress, city: pro.billingCity ?? pro.city, county: pro.billingCounty, email: pro.user.email },
        provider: this.provider.name,
      },
    });
    await this.issue(inv.id);
    return this.prisma.planInvoice.findUnique({ where: { id: inv.id } });
  }

  async issue(id: string) {
    const inv = await this.prisma.planInvoice.findUniqueOrThrow({ where: { id } });
    if (inv.status === 'ISSUED' || inv.status === 'CANCELLED') return inv;
    try {
      const r = await this.provider.issue(inv);
      const done = await this.prisma.planInvoice.update({ where: { id }, data: { status: 'ISSUED', series: r.series, number: r.number, issuedAt: new Date(), attempts: { increment: 1 }, lastError: null, provider: this.provider.name } });
      await this.audit.log({ action: 'invoice.issue', entityType: 'PlanInvoice', entityId: id, metadata: { provider: this.provider.name, series: r.series, number: r.number } });
      return done;
    } catch (e) {
      this.log.warn(`Invoice ${id} not issued: ${(e as Error).message}`);
      return this.prisma.planInvoice.update({ where: { id }, data: { status: inv.attempts >= 9 ? 'FAILED' : 'PENDING', attempts: { increment: 1 }, lastError: (e as Error).message.slice(0, 500) } });
    }
  }

  /** Hourly: invoices that could not be issued yet are tried again (e.g. SmartBill was down). */
  @Cron(CronExpression.EVERY_HOUR)
  async retry() {
    if (process.env.NODE_ENV === 'test' || process.env.SCHEDULER_ENABLED === 'false') return;
    const due = await this.prisma.planInvoice.findMany({ where: { status: 'PENDING' }, take: 100, orderBy: { createdAt: 'asc' } });
    for (const i of due) await this.issue(i.id);
  }

  async mine(user: AuthUser) {
    const pid = requirePro(user);
    const rows = await this.prisma.planInvoice.findMany({ where: { professionalId: pid }, orderBy: { createdAt: 'desc' }, take: 100 });
    return rows.map((i) => this.view(i));
  }

  async one(user: AuthUser, id: string) {
    const pid = requirePro(user);
    const i = await this.prisma.planInvoice.findUnique({ where: { id } });
    if (!i || i.professionalId !== pid) throw new NotFoundException('Invoice not found');
    return this.view(i);
  }

  private view(i: PlanInvoice) {
    return {
      id: i.id, status: i.status, provider: i.provider, series: i.series, number: i.number, issuedAt: i.issuedAt, createdAt: i.createdAt,
      description: i.description, periodStart: i.periodStart, periodEnd: i.periodEnd,
      grossMinor: i.grossMinor, netMinor: i.netMinor, vatMinor: i.vatMinor, vatRate: i.vatRate, currency: i.currency, buyer: i.buyer,
      /** A test invoice is not a real fiscal document. */
      test: i.provider === 'test',
    };
  }

  async billing(user: AuthUser) {
    const pid = requirePro(user);
    const p = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: pid }, select: { billingName: true, billingVatCode: true, billingAddress: true, billingCity: true, billingCounty: true, businessName: true, city: true, user: { select: { name: true } } } });
    return { billingName: p.billingName, billingVatCode: p.billingVatCode, billingAddress: p.billingAddress, billingCity: p.billingCity, billingCounty: p.billingCounty, suggestedName: p.businessName ?? p.user.name, suggestedCity: p.city, complete: !!(p.billingName && p.billingAddress && p.billingCity && p.billingCounty) };
  }

  async setBilling(user: AuthUser, dto: BillingDto) {
    const pid = requirePro(user);
    const vat = dto.billingVatCode?.replace(/\s+/g, '').toUpperCase() || null;
    await this.prisma.professionalProfile.update({ where: { id: pid }, data: { billingName: dto.billingName.trim(), billingVatCode: vat, billingAddress: dto.billingAddress.trim(), billingCity: dto.billingCity.trim(), billingCounty: dto.billingCounty.trim() } });
    await this.audit.log({ actorId: user.id, action: 'billing.update', entityType: 'ProfessionalProfile', entityId: pid });
    return this.billing(user);
  }
}

@ApiTags('invoices')
@ApiBearerAuth()
@Controller()
export class InvoicingController {
  constructor(private invoicing: InvoicingService) {}

  @Get('invoices/mine')
  mine(@CurrentUser() u: AuthUser) {
    return this.invoicing.mine(u);
  }

  @Get('invoices/:id')
  one(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoicing.one(u, id);
  }

  @Get('professionals/me/billing')
  billing(@CurrentUser() u: AuthUser) {
    return this.invoicing.billing(u);
  }

  @Put('professionals/me/billing')
  setBilling(@CurrentUser() u: AuthUser, @Body() dto: BillingDto) {
    return this.invoicing.setBilling(u, dto);
  }
}

@Global()
@Module({ controllers: [InvoicingController], providers: [InvoicingService], exports: [InvoicingService] })
export class InvoicingModule {}
