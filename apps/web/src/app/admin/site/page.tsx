'use client';

import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, PageHeader, PageLoader, Select, Textarea } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { reloadAppConfig } from '@/components/beta';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><SiteSettings /></AdminShell>;
}

const COMPANY_FIELDS: [string, string, string][] = [
  ['legalName', 'Company name', 'e.g. UNRET Services SRL'],
  ['cui', 'Fiscal code (CUI)', 'e.g. RO12345678'],
  ['tradeRegister', 'Trade register number', 'e.g. J40/1234/2026'],
  ['address', 'Registered office', 'Street, number, city, county, postal code'],
  ['shareCapital', 'Share capital', 'e.g. 200 lei'],
  ['email', 'Contact email', 'contact@…'],
  ['privacyEmail', 'Email for personal data (GDPR)', 'privacy@…'],
  ['phone', 'Phone', '+40 …'],
];

/** Everything the owner changes without the server: beta label, a notice for everyone, company details. */
function SiteSettings() {
  const { t } = useT();
  const { data, setData } = useApi<any>('/admin/site-settings');
  const [s, setS] = useState<any | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ part: string; tone: 'green' | 'red'; text: string } | null>(null);
  useEffect(() => { if (data && !s) setS(structuredClone(data.settings)); }, [data, s]);
  if (!data || !s) return <PageLoader />;
  const save = async (part: 'beta' | 'notice' | 'company') => {
    setBusy(part); setMsg(null);
    try {
      const r = await api<any>('/admin/site-settings', { method: 'PUT', body: { [part]: s[part] } });
      setData(r); setS(structuredClone(r.settings)); reloadAppConfig();
      setMsg({ part, tone: 'green', text: t('Saved. Everyone sees it on their next page or app start.') });
    } catch (e) { setMsg({ part, tone: 'red', text: (e as Error).message }); } finally { setBusy(null); }
  };
  const note = (part: string) => msg?.part === part && <Alert tone={msg.tone}>{msg.text}</Alert>;
  const srv = data.server;
  const PAY: Record<string, [string, 'green' | 'amber' | 'blue']> = {
    direct: ['Customers pay professionals directly (no payments through UNRET)', 'green'],
    simulated: ['SIMULATED payments (test only)', 'amber'],
    stripe_test: ['Stripe test mode (no real money)', 'amber'],
    stripe: ['Stripe, real payments', 'blue'],
  };
  const status: [string, boolean | string, string][] = [
    ['Address', srv.address ?? '—', ''],
    ['Payments', t(PAY[srv.payments]?.[0] ?? srv.payments), ''],
    ['Emails (password reset, notifications)', srv.email, 'Without an email service nobody can reset a forgotten password. Fill in SMTP_* in the server settings (docs/email.md).'],
    ['SMS (phone confirmation)', srv.sms, 'Optional. Without it, phone numbers are not confirmed by SMS.'],
    ['Push notifications on phones', srv.appPush, 'No phone has registered for push yet. Notifications still appear in the app and by email.'],
    ['"Start with a photo" suggestions', srv.photoSuggestions, 'Optional (ANTHROPIC_API_KEY).'],
    ['File storage', srv.fileStorage === 's3' ? 'S3' : t('On the server’s disk (backed up with the server)'), ''],
  ];
  return (
    <>
      <PageHeader title={t('Site settings')} subtitle={t('Change what everyone sees, without touching the server. Every change is saved in the audit log.')} />
      <div className="grid gap-5 xl:grid-cols-2">
        <Card className="space-y-3 p-5" data-testid="server-status">
          <h2 className="font-semibold">{t('What this server is connected to')}</h2>
          <ul className="divide-y divide-surface-line text-sm dark:divide-white/10">
            {status.map(([label, v, help]) => (
              <li key={label} className="flex flex-wrap items-start justify-between gap-2 py-2">
                <span className="min-w-0"><span className="font-medium">{t(label)}</span>{typeof v === 'boolean' && !v && help && <span className="block text-xs text-ink-muted">{t(help)}</span>}</span>
                {typeof v === 'boolean' ? <Badge tone={v ? 'green' : label.startsWith('Emails') ? 'red' : 'gray'}>{v ? t('Working') : t('Not connected')}</Badge> : <span className="text-right text-ink-soft">{v}</span>}
              </li>
            ))}
          </ul>
          <p className="text-xs text-ink-muted">{t('These come from the server settings file (.env). To change them, edit it on the server and run the installer again.')}</p>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">{t('Beta label')}</h2>
          <p className="text-sm text-ink-soft">{t('While on, every screen shows "Beta" next to the logo and a "Feedback" button. Turn it off for the public launch.')}</p>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={s.beta.on} onChange={(e) => setS({ ...s, beta: { ...s.beta, on: e.target.checked } })} className="h-4 w-4 accent-brand-700" />{t('Show the Beta label and the Feedback button')}</label>
          <Field label={t('City shown next to "Beta" (optional)')}><Input value={s.beta.city} onChange={(e) => setS({ ...s, beta: { ...s.beta, city: e.target.value } })} placeholder={t('Leave empty to show only "Beta"')} /></Field>
          {note('beta')}
          <Button loading={busy === 'beta'} onClick={() => save('beta')}>{t('Save')}</Button>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">{t('Notice for everyone')}</h2>
          <p className="text-sm text-ink-soft">{t('A short line at the top of every page and on the app’s home screen: planned maintenance, news, a new city. People can close it.')}</p>
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={s.notice.on} onChange={(e) => setS({ ...s, notice: { ...s.notice, on: e.target.checked } })} className="h-4 w-4 accent-brand-700" />{t('Show the notice')}</label>
          <Field label={t('Text')}><Textarea value={s.notice.text} maxLength={300} onChange={(e) => setS({ ...s, notice: { ...s.notice, text: e.target.value } })} placeholder={t('e.g. Tonight between 23:00 and 23:30 UNRET is being updated.')} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t('Style')}><Select value={s.notice.tone} onChange={(e) => setS({ ...s, notice: { ...s.notice, tone: e.target.value } })}><option value="info">📣 {t('News')}</option><option value="warning">⚠️ {t('Warning')}</option></Select></Field>
            <Field label={t('Link (optional)')} hint={t('A page like /help, or https://…')}><Input value={s.notice.link} onChange={(e) => setS({ ...s, notice: { ...s.notice, link: e.target.value } })} /></Field>
          </div>
          {note('notice')}
          <Button loading={busy === 'notice'} disabled={s.notice.on && !s.notice.text.trim()} onClick={() => save('notice')}>{t('Save')}</Button>
        </Card>

        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">{t('Company details')}</h2>
          <p className="text-sm text-ink-soft">{t('Required by law on the website: shown at the bottom of every page and in the terms and privacy pages. Values in [ ] are still to be filled in.')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {COMPANY_FIELDS.map(([k, label, ph]) => (
              <Field key={k} label={t(label)}><Input value={s.company[k] ?? ''} onChange={(e) => setS({ ...s, company: { ...s.company, [k]: e.target.value } })} placeholder={t(ph)} className={String(s.company[k] ?? '').startsWith('[') ? 'border-amber-400' : ''} /></Field>
            ))}
          </div>
          {note('company')}
          <Button loading={busy === 'company'} onClick={() => save('company')}>{t('Save')}</Button>
        </Card>
      </div>
    </>
  );
}
