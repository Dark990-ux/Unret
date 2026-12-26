'use client';

import { useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { Button, Card, PageHeader, PageLoader, Select, Stat } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { download } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><AccountsReport /></AdminShell>;
}

type Report = {
  periodDays: number; generatedAt: string;
  accounts: { total: number; active: number; suspended: number; deleted: number; admins: number; professionals: number; customersOnly: number };
  newAccounts: { today: number; last7: number; last30: number; inPeriod: number; professionalsInPeriod: number; series: { day: string; customers: number; pros: number }[] };
  activity: { signedIn7d: number; signedIn30d: number; neverSignedIn: number; customersWithRequest: number; customersWithJob: number };
  trust: { emailVerified: number; phoneVerified: number; twoFactor: number; verifiedProfessionals: number };
  professionals: { individual: number; company: number; public: number; limited: number; hidden: number; paused: number; topServices: { categoryId: string; name: { ro: string; en: string }; professionals: number }[] };
  cities: { customers: { city: string | null; count: number }[]; professionals: { city: string | null; count: number }[] };
  languages: { language: string; count: number }[];
  countries: { country: string; count: number }[];
  devices: { platform: string; users: number }[];
};

/** Who uses UNRET: accounts, clients and professionals, cities, sign-ups over time. Counts only; the spreadsheet with names is for owners. */
function AccountsReport() {
  const { t, locale, intl } = useT();
  const { me } = useAuth();
  const canExport = ((me as any)?.adminPermissions ?? []).includes('users.export');
  const [days, setDays] = useState('30');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data: r, loading } = useApi<Report>('/admin/accounts-report', { days });
  const num = (v: number) => v.toLocaleString(intl);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

  async function exportCsv() {
    setBusy(true); setErr(null);
    try { await download('/admin/accounts.csv', `unret-conturi-${new Date().toISOString().slice(0, 10)}.csv`); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <>
      <PageHeader
        title={t('Accounts report')}
        subtitle={t('Who uses UNRET: clients, professionals, where they are and how they use the app.')}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <Select value={days} onChange={(e) => setDays(e.target.value)} aria-label={t('Period')}>
              <option value="7">{t('Last 7 days')}</option><option value="30">{t('Last 30 days')}</option><option value="90">{t('Last 90 days')}</option><option value="365">{t('Last year')}</option>
            </Select>
            <Button variant="secondary" onClick={() => window.print()}><Printer className="h-4 w-4" aria-hidden />{t('Print or save as PDF')}</Button>
          </div>
        }
      />
      {loading || !r ? <PageLoader /> : (
        <div className="space-y-6">
          <p className="text-xs text-ink-muted dark:text-white/60">{t('Generated {when}. Deleted accounts are not counted.', { when: new Date(r.generatedAt).toLocaleString(intl) })}</p>

          <section aria-labelledby="acc-h">
            <h2 id="acc-h" className="mb-3 font-semibold text-ink dark:text-white">{t('Accounts')}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('All accounts')} value={num(r.accounts.total)} hint={r.accounts.suspended ? t('{n} suspended', { n: r.accounts.suspended }) : undefined} />
              <Stat label={t('Clients')} value={num(r.accounts.customersOnly)} hint={pct(r.accounts.customersOnly, r.accounts.total)} />
              <Stat label={t('Professionals')} value={num(r.accounts.professionals)} hint={t('{p} of accounts · they can also book', { p: pct(r.accounts.professionals, r.accounts.total) })} />
              <Stat label={t('Administrators')} value={num(r.accounts.admins)} />
            </div>
          </section>

          <section aria-labelledby="new-h">
            <h2 id="new-h" className="mb-3 font-semibold text-ink dark:text-white">{t('New accounts and activity')}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('New today')} value={num(r.newAccounts.today)} />
              <Stat label={t('New in the last 7 days')} value={num(r.newAccounts.last7)} />
              <Stat label={t('New in the last 30 days')} value={num(r.newAccounts.last30)} />
              <Stat label={t('New professionals in this period')} value={num(r.newAccounts.professionalsInPeriod)} hint={t('of {n} new accounts', { n: r.newAccounts.inPeriod })} />
              <Stat label={t('Signed in, last 7 days')} value={num(r.activity.signedIn7d)} hint={pct(r.activity.signedIn7d, r.accounts.total)} />
              <Stat label={t('Signed in, last 30 days')} value={num(r.activity.signedIn30d)} hint={pct(r.activity.signedIn30d, r.accounts.total)} />
              <Stat label={t('Posted at least one request')} value={num(r.activity.customersWithRequest)} />
              <Stat label={t('Hired at least once')} value={num(r.activity.customersWithJob)} />
            </div>
          </section>

          <SignupChart series={r.newAccounts.series} />

          <div className="grid gap-6 lg:grid-cols-2">
            <BarList title={t('Clients by city')} rows={r.cities.customers.map((c) => ({ key: c.city ?? '-', label: c.city ?? t('Not given'), value: c.count }))} />
            <BarList title={t('Professionals by city')} rows={r.cities.professionals.map((c) => ({ key: c.city ?? '-', label: c.city ?? t('Not given'), value: c.count }))} />
          </div>

          <section aria-labelledby="pro-h">
            <h2 id="pro-h" className="mb-3 font-semibold text-ink dark:text-white">{t('Professionals')}</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label={t('Individuals')} value={num(r.professionals.individual)} hint={t('Companies: {n}', { n: r.professionals.company })} />
              <Stat label={t('Shown in search')} value={num(r.professionals.public)} hint={t('Limited: {l} · Incomplete: {h}', { l: r.professionals.limited, h: r.professionals.hidden })} />
              <Stat label={t('Identity verified')} value={num(r.trust.verifiedProfessionals)} hint={pct(r.trust.verifiedProfessionals, r.accounts.professionals)} />
              <Stat label={t('Paused new requests')} value={num(r.professionals.paused)} />
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <BarList title={t('Services offered by most professionals')} rows={r.professionals.topServices.map((s) => ({ key: s.categoryId, label: locale === 'ro' ? s.name.ro : s.name.en, value: s.professionals }))} />
            <Card className="p-5">
              <h2 className="mb-3 font-semibold text-ink dark:text-white">{t('Account security')}</h2>
              <dl className="space-y-2 text-sm">
                <Row label={t('Email confirmed')} value={`${num(r.trust.emailVerified)} · ${pct(r.trust.emailVerified, r.accounts.total)}`} />
                <Row label={t('Phone confirmed')} value={`${num(r.trust.phoneVerified)} · ${pct(r.trust.phoneVerified, r.accounts.total)}`} />
                <Row label={t('Two-step sign-in on')} value={`${num(r.trust.twoFactor)} · ${pct(r.trust.twoFactor, r.accounts.total)}`} />
                <Row label={t('Never signed in after creating the account')} value={num(r.activity.neverSignedIn)} />
              </dl>
              <h3 className="mb-2 mt-5 text-sm font-semibold text-ink dark:text-white">{t('Language, country and devices')}</h3>
              <dl className="space-y-2 text-sm">
                {r.languages.map((l) => <Row key={l.language} label={l.language === 'ro' ? t('Romanian') : l.language === 'en' ? t('English') : l.language} value={num(l.count)} />)}
                {r.countries.map((c) => <Row key={c.country} label={countryName(c.country, intl)} value={num(c.count)} />)}
                {r.devices.length ? r.devices.map((d) => <Row key={d.platform} label={{ ios: 'iPhone', android: 'Android', web: t('Website') }[d.platform] ?? d.platform} value={t('{n} with notifications', { n: num(d.users) })} />) : <Row label={t('Phones with notifications')} value="0" />}
              </dl>
            </Card>
          </div>

          {canExport && (
            <Card className="p-5 print:hidden">
              <h2 className="font-semibold text-ink dark:text-white">{t('Every account in a spreadsheet')}</h2>
              <p className="mt-1 text-sm text-ink-muted dark:text-white/70">{t('Name, email, phone, account type, city, sign-up date, last sign-in and services. It opens in Excel or Google Sheets. It contains personal data: keep it private, and each download is recorded in the audit log.')}</p>
              <Button className="mt-3" onClick={exportCsv} disabled={busy}><Download className="h-4 w-4" aria-hidden />{busy ? t('Preparing…') : t('Download all accounts')}</Button>
              {err && <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300">{err}</p>}
            </Card>
          )}
        </div>
      )}
    </>
  );
}

function countryName(code: string, intl: string) {
  try { return new Intl.DisplayNames([intl], { type: 'region' }).of(code) ?? code; } catch { return code; }
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="flex items-baseline justify-between gap-3 border-b border-line pb-2 last:border-0 dark:border-white/10"><dt className="text-ink-muted dark:text-white/70">{label}</dt><dd className="font-medium tabular-nums text-ink dark:text-white">{value}</dd></div>;
}

function BarList({ title, rows }: { title: string; rows: { key: string; label: string; value: number }[] }) {
  const { t } = useT();
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card className="p-5">
      <h2 className="mb-3 font-semibold text-ink dark:text-white">{title}</h2>
      {!rows.length ? <p className="text-sm text-ink-muted">{t('No data yet.')}</p> : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr_2.5rem] items-center gap-3 text-sm">
              <span className="truncate" title={r.label}>{r.label}</span>
              <div className="h-2.5 overflow-hidden rounded-full bg-surface-sunk dark:bg-white/10" aria-hidden><div className="h-full rounded-full bg-brand-600" style={{ width: `${(r.value / max) * 100}%` }} /></div>
              <span className="text-right tabular-nums">{r.value}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** New accounts per day, clients and professionals stacked. */
function SignupChart({ series }: { series: { day: string; customers: number; pros: number }[] }) {
  const { t, intl } = useT();
  const max = Math.max(1, ...series.map((d) => d.customers + d.pros));
  const totalC = series.reduce((a, d) => a + d.customers, 0), totalP = series.reduce((a, d) => a + d.pros, 0);
  const fmt = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(intl, { day: 'numeric', month: 'short' });
  return (
    <Card className="p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-ink dark:text-white">{t('Sign-ups per day')}</h2>
        <div className="flex gap-4 text-xs text-ink-muted dark:text-white/70">
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-brand-600" aria-hidden />{t('Clients')} ({totalC})</span>
          <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-amber-400" aria-hidden />{t('Professionals')} ({totalP})</span>
        </div>
      </div>
      <p className="sr-only">{t('{c} clients and {p} professionals signed up in this period.', { c: totalC, p: totalP })}</p>
      <div className="flex h-40 items-end gap-px" aria-hidden>
        {series.map((d) => (
          <div key={d.day} className="flex h-full min-w-0 flex-1 flex-col justify-end" title={`${fmt(d.day)}: ${d.customers} ${t('Clients').toLowerCase()}, ${d.pros} ${t('Professionals').toLowerCase()}`}>
            <div className="bg-amber-400" style={{ height: `${(d.pros / max) * 100}%` }} />
            <div className="rounded-b-sm bg-brand-600" style={{ height: `${(d.customers / max) * 100}%` }} />
          </div>
        ))}
      </div>
      {series.length > 0 && <div className="mt-2 flex justify-between text-xs text-ink-muted dark:text-white/60"><span>{fmt(series[0].day)}</span><span>{fmt(series[series.length - 1].day)}</span></div>}
    </Card>
  );
}
