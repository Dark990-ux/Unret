'use client';

import { useState } from 'react';
import { Alert, Button, Card, Field, Input, Modal, PageHeader, PageLoader, Select, Textarea } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { api } from '@/lib/api';
import { dateTime } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><Broadcast /></AdminShell>;
}

const AUDIENCES = [['all', 'Everyone'], ['customers', 'Customers only'], ['professionals', 'Professionals only']] as const;

/** One message to many people: in the app, by push, and by email for those who allow it. */
function Broadcast() {
  const { t, intl } = useT();
  const { data, reload } = useApi<any>('/admin/broadcasts');
  const [f, setF] = useState({ audience: 'all', title: '', body: '', url: '' });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  if (!data) return <PageLoader />;
  const count = data.audiences[f.audience] ?? 0;
  const send = async () => {
    setBusy(true); setMsg(null);
    try {
      const r = await api<any>('/admin/broadcasts', { body: f });
      setMsg({ tone: 'green', text: t('Sending to {n} people. It can take a few minutes for everyone to receive it.', { n: r.recipients }) });
      setF({ ...f, title: '', body: '', url: '' }); reload();
    } catch (e) { setMsg({ tone: 'red', text: (e as Error).message }); } finally { setBusy(false); setConfirming(false); }
  };
  const label = (a: string) => t(AUDIENCES.find(([k]) => k === a)?.[1] ?? a);
  return (
    <>
      <PageHeader title={t('Message to everyone')} subtitle={t('News, a new city, planned maintenance. People receive it in the app, as a push notification and by email (unless they turned off news emails).')} />
      <div className="grid gap-5 xl:grid-cols-[3fr_2fr]">
        <Card className="space-y-3 p-5">
          <Field label={t('Who receives it')}>
            <Select value={f.audience} onChange={(e) => setF({ ...f, audience: e.target.value })}>
              {AUDIENCES.map(([k, l]) => <option key={k} value={k}>{t(l)} ({data.audiences[k]})</option>)}
            </Select>
          </Field>
          <Field label={t('Title')} required><Input value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={t('e.g. UNRET is now in Cluj-Napoca')} /></Field>
          <Field label={t('Message')} required><Textarea value={f.body} maxLength={1000} onChange={(e) => setF({ ...f, body: e.target.value })} /></Field>
          <Field label={t('Page to open (optional)')} hint={t('e.g. /search or /requests/new')}><Input value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} /></Field>
          <p className="text-xs text-ink-muted">{t('Write it in Romanian: it is sent as written, not translated.')}</p>
          {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
          <Button disabled={f.title.trim().length < 3 || f.body.trim().length < 3 || !count} onClick={() => setConfirming(true)}>📣 {t('Send to {n} people', { n: count })}</Button>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t('Sent before')}</h2>
          {data.sent.length ? (
            <ul className="space-y-3 text-sm">
              {data.sent.map((b: any) => (
                <li key={b.id} className="border-b border-surface-line pb-2 last:border-0 dark:border-white/10">
                  <div className="font-medium">{b.title}</div>
                  <div className="text-ink-soft">{b.body}</div>
                  <div className="mt-1 text-xs text-ink-muted">{dateTime(b.at, intl)} · {label(b.audience)} · {t('{n} people', { n: b.recipients })}{b.by ? ` · ${b.by}` : ''}</div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-ink-muted">{t('Nothing sent yet.')}</p>}
        </Card>
      </div>
      <Modal open={confirming} onClose={() => setConfirming(false)} title={t('Send this message?')}>
        <div className="space-y-3">
          <Alert tone="amber">{t('{n} people receive it right away. A sent message cannot be taken back.', { n: count })}</Alert>
          <div className="rounded-xl bg-surface-muted p-3 text-sm dark:bg-white/5"><div className="font-semibold">📣 {f.title}</div><div className="mt-1 whitespace-pre-line text-ink-soft">{f.body}</div></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirming(false)}>{t('Back')}</Button><Button loading={busy} onClick={send}>{t('Send now')}</Button></div>
        </div>
      </Modal>
    </>
  );
}
