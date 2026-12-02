import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Injectable, Module, NotFoundException, Param, ParseUUIDPipe, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'crypto';
import ExcelJS from 'exceljs';
import type { Response } from 'express';
import { formatMoney } from '@unret/shared';
import { IsIn, IsOptional, Matches } from 'class-validator';
import { AuditService } from '../../common/audit.service';
import { AuthUser, CurrentUser, Public } from '../../common/decorators';
import { requirePro } from '../../common/guards';
import { PrismaService } from '../../common/prisma.service';
import { JobsService } from '../jobs/jobs.service';
import { EmailChannel } from '../notifications/channels';
import { signingSecret } from '../../common/production-check';

const TZ = 'Europe/Bucharest';
/** Money that reached the professional (directly or through UNRET); refunds are subtracted. */
const RECEIVED = ['RECORDED', 'CONFIRMED', 'SUCCEEDED', 'PARTIALLY_REFUNDED', 'REFUNDED'] as const;

class MonthDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/) month: string;
  @IsOptional() @IsIn(['xlsx', 'html']) format?: 'xlsx' | 'html';
}

/** Short labels in the person's language (the report is for them and their accountant). */
const L = {
  ro: {
    report: 'Raport de încasări', period: 'Perioada', pro: 'Profesionist', cui: 'CUI', generated: 'Generat', date: 'Data', job: 'Lucrare', customer: 'Client', method: 'Metodă',
    kind: 'Tip', amount: 'Încasat', fee: 'Comision UNRET', cardFee: 'Comision card', refunded: 'Returnat', net: 'Net pentru tine', payout: 'Transfer UNRET',
    total: 'Total', byMethod: 'Pe metode de plată', jobs: 'Lucrări cu încasări', expenses: 'Abonament UNRET (cheltuială)', invoice: 'Factura', description: 'Descriere', vat: 'TVA',
    none: 'Nicio încasare în această lună.', note: 'Document informativ pentru evidența ta și a contabilului. Nu este factură fiscală.', print: 'Tipărește / salvează ca PDF',
    TRANSFER: 'Card / transfer', CASH: 'Numerar', PLATFORM: 'Prin UNRET', DIRECT: 'Direct', FULL: 'Integral', DEPOSIT: 'Avans', BALANCE: 'Rest de plată',
    HELD: 'păstrat de UNRET', SENT: 'trimis', NOT_APPLICABLE: '—', REFUNDED_P: 'returnat',
    statement: 'Deviz și situația plăților', notFiscal: 'Acest document nu este factură fiscală. Factura se emite de profesionist, conform legii.', ref: 'Referință',
    work: 'Lucrarea', scope: 'Ce include', agreed: 'Preț agreat', fixed: 'preț fix', estimate: 'estimativ', changes: 'Modificări acceptate', scheduled: 'Programare', completed: 'Finalizată',
    payments: 'Plăți', paid: 'Plătit', remaining: 'Rămas de plată', address: 'Adresa', status: 'Stare', materialsIn: 'Materiale incluse', materialsOut: 'Materialele nu sunt incluse',
  },
  en: {
    report: 'Earnings report', period: 'Period', pro: 'Professional', cui: 'Tax ID', generated: 'Generated', date: 'Date', job: 'Job', customer: 'Customer', method: 'Method',
    kind: 'Type', amount: 'Received', fee: 'UNRET fee', cardFee: 'Card fee', refunded: 'Refunded', net: 'Net to you', payout: 'UNRET payout',
    total: 'Total', byMethod: 'By payment method', jobs: 'Jobs with payments', expenses: 'UNRET plan (expense)', invoice: 'Invoice', description: 'Description', vat: 'VAT',
    none: 'No payments this month.', note: 'For your records and your accountant. Not a fiscal invoice.', print: 'Print / save as PDF',
    TRANSFER: 'Card / transfer', CASH: 'Cash', PLATFORM: 'Through UNRET', DIRECT: 'Direct', FULL: 'Full', DEPOSIT: 'Deposit', BALANCE: 'Balance',
    HELD: 'held by UNRET', SENT: 'sent', NOT_APPLICABLE: '—', REFUNDED_P: 'refunded',
    statement: 'Work and payment statement', notFiscal: 'This document is not a fiscal invoice. The professional issues the invoice, as the law requires.', ref: 'Reference',
    work: 'The job', scope: 'What is included', agreed: 'Agreed price', fixed: 'fixed price', estimate: 'estimate', changes: 'Accepted changes', scheduled: 'Appointment', completed: 'Completed',
    payments: 'Payments', paid: 'Paid', remaining: 'Left to pay', address: 'Address', status: 'Status', materialsIn: 'Materials included', materialsOut: 'Materials not included',
  },
};
type Lang = keyof typeof L;
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** UTC instant of local midnight on a given day in Romania. */
function localMidnight(y: number, m: number, d: number) {
  const guess = Date.UTC(y, m - 1, d);
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(guess));
  const g = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asLocal = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'));
  return new Date(guess - (asLocal - guess));
}

/**
 * For professionals and their accountants: a monthly earnings report (Excel, printable page / PDF, or by email)
 * and, for each job, a printable work and payment statement. Files open through short-lived signed links, so they
 * work the same from the website and the app.
 */
@Injectable()
export class DocumentsService {
  constructor(private prisma: PrismaService, private jobs: JobsService, private email: EmailChannel, private audit: AuditService) {}

  private secret() { return signingSecret(); }
  private apiBase() { return (process.env.PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '') + '/api/v1'; }

  sign(payload: Record<string, string>, minutes = 15) {
    const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + minutes * 60 })).toString('base64url');
    return `${body}.${createHmac('sha256', this.secret()).update(`report:${body}`).digest('base64url')}`;
  }
  verify(token: string): Record<string, string> {
    const [body, sig] = String(token ?? '').split('.');
    if (!body || !sig) throw new NotFoundException();
    const expected = Buffer.from(createHmac('sha256', this.secret()).update(`report:${body}`).digest('base64url'));
    const given = Buffer.from(sig);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) throw new NotFoundException();
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now() / 1000) throw new NotFoundException('This link has expired. Open it again from UNRET.');
    return p;
  }

  private async lang(userId: string): Promise<Lang> {
    return (await this.prisma.user.findUnique({ where: { id: userId }, select: { preferredLanguage: true } }))?.preferredLanguage === 'en' ? 'en' : 'ro';
  }

  // ── Monthly earnings ──

  async report(professionalId: string, month: string) {
    const [y, m] = month.split('-').map(Number);
    const from = localMidnight(y, m, 1);
    const to = m === 12 ? localMidnight(y + 1, 1, 1) : localMidnight(y, m + 1, 1);
    const pro = await this.prisma.professionalProfile.findUniqueOrThrow({ where: { id: professionalId }, include: { user: { select: { name: true, email: true } } } });
    const payments = await this.prisma.payment.findMany({
      where: { job: { professionalId }, status: { in: [...RECEIVED] }, OR: [{ confirmedAt: { gte: from, lt: to } }, { confirmedAt: null, createdAt: { gte: from, lt: to } }] },
      include: { job: { select: { id: true, request: { select: { title: true } }, customer: { select: { name: true } } } } },
      orderBy: { createdAt: 'asc' },
    });
    const rows = payments.map((p) => {
      const platform = p.method === 'PLATFORM';
      const net = platform ? (p.payoutStatus === 'SENT' || p.payoutStatus === 'HELD' ? p.payoutMinor || p.grossMinor - p.platformFeeMinor - p.providerFeeMinor : 0) : p.grossMinor - p.refundedMinor;
      return {
        date: p.confirmedAt ?? p.createdAt, jobId: p.job.id, job: p.job.request.title, customer: p.job.customer.name, method: p.method, kind: p.kind,
        grossMinor: p.grossMinor, feeMinor: p.platformFeeMinor, cardFeeMinor: p.providerFeeMinor, refundedMinor: p.refundedMinor, netMinor: Math.max(0, net - (platform ? p.refundedMinor : 0)),
        payout: platform ? (p.refundedMinor >= p.grossMinor ? 'REFUNDED_P' : p.payoutStatus) : 'NOT_APPLICABLE', currency: p.currency,
      };
    });
    const sum = (k: 'grossMinor' | 'feeMinor' | 'cardFeeMinor' | 'refundedMinor' | 'netMinor', list = rows) => list.reduce((a, r) => a + r[k], 0);
    const methods = [...new Set(rows.map((r) => r.method))].map((method) => ({ method, count: rows.filter((r) => r.method === method).length, grossMinor: sum('grossMinor', rows.filter((r) => r.method === method)), netMinor: sum('netMinor', rows.filter((r) => r.method === method)) }));
    const invoices = await this.prisma.planInvoice.findMany({ where: { professionalId, OR: [{ issuedAt: { gte: from, lt: to } }, { issuedAt: null, createdAt: { gte: from, lt: to } }], status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'asc' } });
    return {
      month, from, to, currency: rows[0]?.currency ?? 'RON',
      professional: { name: pro.billingName ?? pro.businessName ?? pro.user.name, vatCode: pro.billingVatCode, address: [pro.billingAddress, pro.billingCity, pro.billingCounty].filter(Boolean).join(', '), email: pro.user.email },
      rows, methods, jobs: new Set(rows.map((r) => r.jobId)).size,
      totals: { grossMinor: sum('grossMinor'), feeMinor: sum('feeMinor'), cardFeeMinor: sum('cardFeeMinor'), refundedMinor: sum('refundedMinor'), netMinor: sum('netMinor') },
      expenses: invoices.map((i) => ({ date: i.issuedAt ?? i.createdAt, number: i.series && i.number ? `${i.series} ${i.number}` : '—', description: i.description, grossMinor: i.grossMinor, vatMinor: i.vatMinor, currency: i.currency })),
    };
  }

  async xlsx(r: Awaited<ReturnType<DocumentsService['report']>>, lang: Lang) {
    const t = L[lang];
    const wb = new ExcelJS.Workbook();
    wb.creator = 'UNRET';
    const ws = wb.addWorksheet(t.report);
    ws.addRow([`${t.report} · ${r.month}`]).font = { bold: true, size: 14 };
    ws.addRow([t.pro, r.professional.name, r.professional.vatCode ? `${t.cui} ${r.professional.vatCode}` : '']);
    ws.addRow([t.note]).font = { italic: true, color: { argb: 'FF666666' } };
    ws.addRow([]);
    const head = ws.addRow([t.date, t.job, t.customer, t.method, t.kind, t.amount, t.fee, t.cardFee, t.refunded, t.net, t.payout]);
    head.font = { bold: true };
    head.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEEFFF' } }; });
    const money = (minor: number) => minor / 100;
    for (const x of r.rows) {
      ws.addRow([new Date(x.date), x.job, x.customer, (t as any)[x.method] ?? x.method, (t as any)[x.kind] ?? x.kind, money(x.grossMinor), money(x.feeMinor), money(x.cardFeeMinor), money(x.refundedMinor), money(x.netMinor), (t as any)[x.payout] ?? x.payout]);
    }
    const tot = ws.addRow([t.total, '', '', '', '', money(r.totals.grossMinor), money(r.totals.feeMinor), money(r.totals.cardFeeMinor), money(r.totals.refundedMinor), money(r.totals.netMinor), '']);
    tot.font = { bold: true };
    ws.getColumn(1).numFmt = 'dd.mm.yyyy';
    for (const c of [6, 7, 8, 9, 10]) ws.getColumn(c).numFmt = '#,##0.00';
    [12, 36, 22, 16, 12, 12, 14, 12, 12, 14, 16].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.addRow([]);
    ws.addRow([t.byMethod]).font = { bold: true };
    for (const m of r.methods) ws.addRow(['', (t as any)[m.method] ?? m.method, m.count, '', '', money(m.grossMinor), '', '', '', money(m.netMinor)]);
    if (r.expenses.length) {
      const ex = wb.addWorksheet(t.expenses.slice(0, 31));
      ex.addRow([t.date, t.invoice, t.description, t.amount, t.vat]).font = { bold: true };
      for (const e of r.expenses) ex.addRow([new Date(e.date), e.number, e.description, money(e.grossMinor), money(e.vatMinor)]);
      ex.getColumn(1).numFmt = 'dd.mm.yyyy'; ex.getColumn(4).numFmt = '#,##0.00'; ex.getColumn(5).numFmt = '#,##0.00';
      [12, 16, 50, 12, 10].forEach((w, i) => { ex.getColumn(i + 1).width = w; });
    }
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  private page(title: string, body: string, lang: Lang) {
    return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#14143a;margin:0;background:#f6f6fb}main{max-width:900px;margin:0 auto;padding:24px;background:#fff}
h1{font-size:22px;margin:0 0 4px}h2{font-size:15px;margin:24px 0 8px}.muted{color:#6b6d8f;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #e6e6f0;vertical-align:top}
th{background:#f1f1fb}.num{text-align:right;white-space:nowrap}.tot td{font-weight:700;border-top:2px solid #14143a}.box{border:1px solid #e6e6f0;border-radius:10px;padding:12px;margin-top:12px}.grid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.note{background:#fff8e1;border-radius:8px;padding:8px 12px;font-size:12px;margin-top:16px}button{background:#2b2fd6;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-size:14px;cursor:pointer}
@media print{button{display:none}body{background:#fff}main{padding:0}}@media(max-width:640px){.grid{grid-template-columns:1fr}table{font-size:12px}}</style></head>
<body><main>${body}</main></body></html>`;
  }

  html(r: Awaited<ReturnType<DocumentsService['report']>>, lang: Lang) {
    const t = L[lang];
    const intl = lang === 'ro' ? 'ro-RO' : 'en-GB';
    const mo = (v: number, c = r.currency) => esc(formatMoney(v, c, intl));
    const d = (v: Date) => new Date(v).toLocaleDateString(intl, { timeZone: TZ });
    const monthName = new Date(Date.UTC(Number(r.month.slice(0, 4)), Number(r.month.slice(5)) - 1, 15)).toLocaleDateString(intl, { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const rows = r.rows.map((x) => `<tr><td>${d(x.date)}</td><td>${esc(x.job)}</td><td>${esc(x.customer)}</td><td>${esc((t as any)[x.method] ?? x.method)}${x.kind !== 'FULL' ? ` · ${esc((t as any)[x.kind])}` : ''}</td><td class="num">${mo(x.grossMinor)}</td><td class="num">${x.feeMinor + x.cardFeeMinor ? mo(x.feeMinor + x.cardFeeMinor) : '—'}</td><td class="num">${x.refundedMinor ? mo(x.refundedMinor) : '—'}</td><td class="num"><b>${mo(x.netMinor)}</b></td></tr>`).join('');
    const body = `
<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start"><div><h1>${esc(t.report)} · ${esc(monthName)}</h1>
<div class="muted">${esc(r.professional.name)}${r.professional.vatCode ? ` · ${t.cui} ${esc(r.professional.vatCode)}` : ''}${r.professional.address ? ` · ${esc(r.professional.address)}` : ''}</div>
<div class="muted">${t.generated}: ${new Date().toLocaleString(intl, { timeZone: TZ })} · UNRET</div></div><button onclick="print()">${esc(t.print)}</button></div>
<div class="grid" style="margin-top:16px"><div class="box"><div class="muted">${t.amount}</div><div style="font-size:22px;font-weight:700">${mo(r.totals.grossMinor)}</div></div>
<div class="box"><div class="muted">${t.net}</div><div style="font-size:22px;font-weight:700">${mo(r.totals.netMinor)}</div><div class="muted">${r.jobs} · ${esc(t.jobs.toLowerCase())}</div></div></div>
<h2>${esc(t.byMethod)}</h2><table><tr><th>${t.method}</th><th class="num">#</th><th class="num">${t.amount}</th><th class="num">${t.net}</th></tr>
${r.methods.map((m) => `<tr><td>${esc((t as any)[m.method] ?? m.method)}</td><td class="num">${m.count}</td><td class="num">${mo(m.grossMinor)}</td><td class="num">${mo(m.netMinor)}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">${t.none}</td></tr>`}</table>
<h2>${esc(t.payments)}</h2><table><tr><th>${t.date}</th><th>${t.job}</th><th>${t.customer}</th><th>${t.method}</th><th class="num">${t.amount}</th><th class="num">${t.fee}</th><th class="num">${t.refunded}</th><th class="num">${t.net}</th></tr>
${rows || `<tr><td colspan="8" class="muted">${t.none}</td></tr>`}
${r.rows.length ? `<tr class="tot"><td colspan="4">${t.total}</td><td class="num">${mo(r.totals.grossMinor)}</td><td class="num">${mo(r.totals.feeMinor + r.totals.cardFeeMinor)}</td><td class="num">${mo(r.totals.refundedMinor)}</td><td class="num">${mo(r.totals.netMinor)}</td></tr>` : ''}</table>
${r.expenses.length ? `<h2>${esc(t.expenses)}</h2><table><tr><th>${t.date}</th><th>${t.invoice}</th><th>${t.description}</th><th class="num">${t.amount}</th></tr>${r.expenses.map((e) => `<tr><td>${d(e.date)}</td><td>${esc(e.number)}</td><td>${esc(e.description)}</td><td class="num">${mo(e.grossMinor, e.currency)}</td></tr>`).join('')}</table>` : ''}
<div class="note">${esc(t.note)}</div>`;
    return this.page(`${t.report} ${r.month}`, body, lang);
  }

  async reportLink(user: AuthUser, dto: MonthDto) {
    const pid = requirePro(user);
    return { url: `${this.apiBase()}/documents/file?token=${this.sign({ k: 'earnings', u: user.id, p: pid, m: dto.month, f: dto.format ?? 'html' })}` };
  }

  async emailReport(user: AuthUser, dto: MonthDto) {
    const pid = requirePro(user);
    const lang = await this.lang(user.id);
    const r = await this.report(pid, dto.month);
    const u = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { email: true } });
    if (!u.email) throw new BadRequestException('Add an email address to your account first');
    const t = L[lang];
    await this.email.send({
      to: u.email, locale: lang, subject: `${t.report} ${dto.month} · UNRET`,
      body: lang === 'ro' ? `Raportul de încasări pentru ${dto.month} este atașat (Excel). Îl poți trimite direct contabilului.` : `Your earnings report for ${dto.month} is attached (Excel). You can forward it to your accountant.`,
      attachments: [{ filename: `UNRET-${t.report.replace(/\s+/g, '-')}-${dto.month}.xlsx`, content: await this.xlsx(r, lang), contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }],
    });
    await this.audit.log({ actorId: user.id, action: 'report.email', entityType: 'ProfessionalProfile', entityId: pid, metadata: { month: dto.month } });
    return { ok: true, email: u.email };
  }

  // ── Work and payment statement for one job ──

  async statementLink(user: AuthUser, jobId: string) {
    const { role } = await this.jobs.access(user, jobId);
    if (role === 'admin') throw new ForbiddenException();
    return { url: `${this.apiBase()}/documents/file?token=${this.sign({ k: 'statement', u: user.id, j: jobId })}` };
  }

  async statementHtml(userId: string, jobId: string) {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: { id: true, role: true, professional: { select: { id: true } } } });
    await this.jobs.access({ id: user.id, role: user.role, professionalId: user.professional?.id } as AuthUser, jobId);
    const lang = await this.lang(userId);
    const t = L[lang];
    const intl = lang === 'ro' ? 'ro-RO' : 'en-GB';
    const j = await this.prisma.job.findUniqueOrThrow({
      where: { id: jobId },
      include: { request: { include: { category: { include: { translations: true } } } }, customer: { select: { name: true } }, professional: { include: { user: { select: { name: true, email: true, phone: true } } } }, acceptedRevision: true, changes: { where: { status: 'ACCEPTED' }, orderBy: { createdAt: 'asc' } }, payments: { orderBy: { createdAt: 'asc' } } },
    });
    const mo = (v: number) => esc(formatMoney(v, j.currency, intl));
    const dt = (v: Date | null) => (v ? new Date(v).toLocaleString(intl, { timeZone: TZ, dateStyle: 'medium', timeStyle: 'short' }) : '—');
    const p = j.professional;
    const cat = j.request.category.translations.find((x) => x.locale === lang)?.name ?? j.request.category.translations[0]?.name ?? '';
    const ok = j.payments.filter((x) => (RECEIVED as readonly string[]).includes(x.status));
    const paid = ok.reduce((a, x) => a + x.grossMinor - x.refundedMinor, 0);
    const body = `
<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><div><h1>${esc(t.statement)}</h1><div class="muted">${t.ref}: ${esc(j.id.slice(0, 8).toUpperCase())} · ${t.generated}: ${new Date().toLocaleDateString(intl, { timeZone: TZ })}</div></div><button onclick="print()">${esc(t.print)}</button></div>
<div class="grid" style="margin-top:16px">
<div class="box"><div class="muted">${t.pro}</div><b>${esc(p.billingName ?? p.businessName ?? p.user.name)}</b>${p.billingVatCode ? `<div>${t.cui}: ${esc(p.billingVatCode)}</div>` : ''}${p.billingAddress ? `<div>${esc([p.billingAddress, p.billingCity, p.billingCounty].filter(Boolean).join(', '))}</div>` : ''}<div class="muted">${esc(p.user.email ?? '')}${p.user.phone ? ` · ${esc(p.user.phone)}` : ''}</div></div>
<div class="box"><div class="muted">${t.customer}</div><b>${esc(j.customer.name)}</b>${j.request.addressText || j.request.city ? `<div>${esc([j.request.addressText, j.request.city].filter(Boolean).join(', '))}</div>` : ''}</div></div>
<h2>${t.work}</h2><table>
<tr><th style="width:30%">${t.job}</th><td>${esc(j.request.title)} <span class="muted">· ${esc(cat)}</span></td></tr>
<tr><th>${t.scope}</th><td>${esc(j.scope).replace(/\n/g, '<br>')}<div class="muted">${j.acceptedRevision.materialsIncluded ? t.materialsIn : t.materialsOut}${j.acceptedRevision.materialsNote ? ` · ${esc(j.acceptedRevision.materialsNote)}` : ''}</div></td></tr>
<tr><th>${t.agreed}</th><td><b>${mo(j.agreedPriceMinor)}</b> <span class="muted">(${j.priceType === 'FIXED' ? t.fixed : t.estimate})</span></td></tr>
<tr><th>${t.scheduled}</th><td>${dt(j.scheduledStartAt)}</td></tr>
<tr><th>${t.completed}</th><td>${dt(j.completedAt)}</td></tr></table>
${j.changes.length ? `<h2>${t.changes}</h2><table>${j.changes.map((c) => `<tr><td>${dt(c.respondedAt ?? c.createdAt)}</td><td>${c.priceMinor != null ? `${t.agreed}: ${mo(c.priceMinor)}. ` : ''}${c.scope ? esc(c.scope) + '. ' : ''}${c.scheduledStartAt ? `${t.scheduled}: ${dt(c.scheduledStartAt)}. ` : ''}<span class="muted">${esc(c.reason)}</span></td></tr>`).join('')}</table>` : ''}
<h2>${t.payments}</h2><table><tr><th>${t.date}</th><th>${t.method}</th><th>${t.status}</th><th class="num">${t.amount}</th></tr>
${ok.map((x) => `<tr><td>${dt(x.confirmedAt ?? x.createdAt)}</td><td>${esc((t as any)[x.method] ?? x.method)}${x.kind !== 'FULL' ? ` · ${esc((t as any)[x.kind])}` : ''}</td><td>${x.refundedMinor ? `${t.refunded} ${mo(x.refundedMinor)}` : '✓'}</td><td class="num">${mo(x.grossMinor)}</td></tr>`).join('') || `<tr><td colspan="4" class="muted">—</td></tr>`}
<tr class="tot"><td colspan="3">${t.paid}</td><td class="num">${mo(paid)}</td></tr><tr><td colspan="3">${t.remaining}</td><td class="num">${mo(Math.max(0, j.agreedPriceMinor - paid))}</td></tr></table>
<div class="note">${esc(t.notFiscal)}</div>`;
    return this.page(`${t.statement} ${j.id.slice(0, 8).toUpperCase()}`, body, lang);
  }

  /** Opens a signed link: the report (Excel or printable page) or a job statement. Access is checked again. */
  async file(token: string, res: Response) {
    const p = this.verify(token);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Robots-Tag', 'noindex');
    if (p.k === 'statement') {
      res.type('html').send(await this.statementHtml(p.u, p.j));
      return;
    }
    if (p.k !== 'earnings') throw new NotFoundException();
    const pro = await this.prisma.professionalProfile.findUnique({ where: { id: p.p }, select: { userId: true } });
    if (!pro || pro.userId !== p.u) throw new NotFoundException();
    const lang = await this.lang(p.u);
    const r = await this.report(p.p, p.m);
    if (p.f === 'xlsx') {
      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="UNRET-${lang === 'ro' ? 'incasari' : 'earnings'}-${p.m}.xlsx"`);
      res.send(await this.xlsx(r, lang));
      return;
    }
    res.type('html').send(this.html(r, lang));
  }
}

@ApiTags('documents')
@ApiBearerAuth()
@Controller('documents')
export class DocumentsController {
  constructor(private docs: DocumentsService) {}

  /** Summary for the Earnings page. */
  @Get('earnings')
  async earnings(@CurrentUser() u: AuthUser, @Query() q: MonthDto) {
    return this.docs.report(requirePro(u), q.month);
  }

  @Post('earnings/link')
  link(@CurrentUser() u: AuthUser, @Body() dto: MonthDto) {
    return this.docs.reportLink(u, dto);
  }

  @Post('earnings/email')
  email(@CurrentUser() u: AuthUser, @Body() dto: MonthDto) {
    return this.docs.emailReport(u, dto);
  }

  @Post('jobs/:id/statement-link')
  statement(@CurrentUser() u: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.docs.statementLink(u, id);
  }

  @Public()
  @Get('file')
  @Header('Referrer-Policy', 'no-referrer')
  file(@Query('token') token: string, @Res() res: Response) {
    return this.docs.file(token, res);
  }
}

@Module({ controllers: [DocumentsController], providers: [DocumentsService] })
export class DocumentsModule {}
