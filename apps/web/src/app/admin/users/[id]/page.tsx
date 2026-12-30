'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Alert, Badge, Button, Card, Field, Input, KeyValue, Modal, PageHeader, PageLoader, StatusBadge, Textarea } from '@/components/ui-exports';
import { useAuth } from '@/lib/auth';
import { AdminShell } from '@/components/shell';
import { api } from '@/lib/api';
import { dateTime, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ROLE_WORDS, codeWord } from '@/lib/codes';

export default function Page() {
  return <AdminShell><UserDetail /></AdminShell>;
}

function UserDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, intl } = useT();
  const { data: u, reload } = useApi<any>(`/admin/users/${id}`);
  const [suspending, setSuspending] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState<string | null>(null);
  // Keep the page on screen while it refreshes, so confirmations (e.g. "reset link sent") stay visible.
  if (!u) return <PageLoader />;
  const run = (fn: () => Promise<unknown>) => fn().then(reload).catch((e) => setErr(e.message));
  return (
    <>
      <PageHeader title={u.name} back={{ href: '/admin/users', label: t('Users') }} subtitle={<span className="flex items-center gap-2"><StatusBadge status={u.status} />{u.suspendedReason && <span>{u.suspendedReason}</span>}</span>}
        actions={u.role !== 'ADMIN' && (u.status === 'ACTIVE' ? <Button variant="danger" onClick={() => setSuspending(true)}>{t('Suspend account')}</Button> : u.status === 'SUSPENDED' ? <Button onClick={() => run(() => api(`/admin/users/${id}/reactivate`, { method: 'POST' }))}>{t('Reactivate')}</Button> : null)} />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t('Account')}</h2>
          <KeyValue items={[[t('Email'), u.email ?? '—'], [t('Phone'), u.phone ?? '—'], [t('Country'), u.countryCode], [t('Language'), u.preferredLanguage], [t('Joined'), dateTime(u.createdAt, intl)], [t('Last login'), dateTime(u.lastLoginAt, intl)], [t('Role'), t(codeWord(u.role, ROLE_WORDS))], ['MFA', u.mfaEnabled ? t('Enabled') : t('Disabled')], [t('Email confirmed'), u.email ? (u.emailVerifiedAt ? `✓ ${dateTime(u.emailVerifiedAt, intl)}` : t('No')) : '—'], [t('Phone confirmed'), u.phone ? (u.phoneVerifiedAt ? '✓' : t('No')) : '—'], ...(u.professional?.adminHiddenAt ? [[t('Hidden by UNRET'), u.professional.adminHiddenReason ?? '✓'] as [string, string]] : [])]} />
        </Card>
        {u.professional && (
          <Card className="p-5">
            <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">{t('Professional profile')}</h2><Link href={`/pros/${u.professional.id}`} className="text-sm text-brand-700">{t('View')}</Link></div>
            <KeyValue items={[[t('Business'), u.professional.businessName ?? '—'], [t('Visibility'), <StatusBadge key="v" status={u.professional.visibility} />], [t('Rating'), `${u.professional.ratingAvg} (${u.professional.ratingCount})`], [t('Completed / cancelled'), `${u.professional.completedJobs} / ${u.professional.cancelledJobs}`], [t('Reliability'), u.professional.reliabilityScore], [t('Services'), u.professional.services.map((s: any) => s.category.slug).join(', ')]]} />
            <div className="mt-3 flex flex-wrap gap-1">{u.professional.verifications.map((v: any) => <Badge key={v.id} tone={v.status === 'APPROVED' ? 'green' : v.status === 'REJECTED' ? 'red' : 'amber'}>{v.type} · {v.status}</Badge>)}</div>
          </Card>
        )}
        <HelpTools u={u} onDone={reload} />
        <AccountTools u={u} onDone={reload} />
        <ActivityCards u={u} />
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t('Recent requests and jobs')}</h2>
          <ul className="space-y-1.5 text-sm">
            {u.requests.map((r: any) => <li key={r.id} className="flex justify-between gap-2"><Link href={`/requests/${r.id}`} className="truncate text-brand-700">{r.title}</Link><StatusBadge status={r.status} /></li>)}
            {u.customerJobs.map((j: any) => <li key={j.id} className="flex justify-between gap-2"><Link href={`/jobs/${j.id}`} className="text-brand-700">{t('Job')} · {money(j.agreedPriceMinor, j.currency, intl)}</Link><StatusBadge status={j.status} /></li>)}
          </ul>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t('Reports against this user')} ({u.reportsAgainst.length})</h2>
          <ul className="space-y-1.5 text-sm">{u.reportsAgainst.map((r: any) => <li key={r.id}><StatusBadge status={r.status} /> {r.reason}{r.details && ` — ${r.details}`}</li>)}</ul>
        </Card>
        <Card className="p-5 xl:col-span-2">
          <h2 className="mb-3 font-semibold">{t('Audit trail')}</h2>
          <ul className="space-y-1 font-mono text-xs">{u.auditTrail.map((a: any) => <li key={a.id}>{dateTime(a.createdAt, intl)} · {a.action} · {a.entityType}</li>)}</ul>
        </Card>
      </div>
      <Modal open={suspending} onClose={() => setSuspending(false)} title={t('Suspend account')}>
        <div className="space-y-4">
          <Alert tone="amber">{t('The user is signed out immediately and their professional profile is hidden. This action is logged.')}</Alert>
          <Field label={t('Reason')} required><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setSuspending(false)}>{t('Cancel')}</Button><Button variant="danger" disabled={reason.length < 5} onClick={() => { setSuspending(false); run(() => api(`/admin/users/${id}/suspend`, { body: { reason } })); }}>{t('Suspend')}</Button></div>
        </div>
      </Modal>
    </>
  );
}

/** Fixing a person's problem without asking engineers: sign-in help, messages, reading a case's conversations. */
function HelpTools({ u, onDone }: { u: any; onDone: () => void }) {
  const { t, intl } = useT();
  const { me } = useAuth();
  const perms: string[] = (me as any)?.adminPermissions ?? [];
  const can = (p: string) => perms.includes(p);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [notify, setNotify] = useState<{ title: string; body: string } | null>(null);
  const [convs, setConvs] = useState<any[] | null>(null);
  const [reading, setReading] = useState<any | null>(null);
  const [reason, setReason] = useState('');
  const run = (fn: () => Promise<any>, ok: string) => { setMsg(null); return fn().then(() => { setMsg({ tone: 'green', text: ok }); onDone(); }).catch((e) => setMsg({ tone: 'red', text: e.message })); };
  if (!can('users.manage') && !can('conversations.read')) return null;
  return (
    <Card className="space-y-4 p-5 xl:col-span-2" data-testid="help-tools">
      <h2 className="font-semibold">{t('Help this person')}</h2>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {can('users.manage') && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={!u.email} onClick={() => run(() => api(`/admin/users/${u.id}/password-reset`, { method: 'POST' }), t('Password reset link sent to {email} (valid 24 hours).', { email: u.email }))}>🔑 {t('Send password reset link')}</Button>
          {u.mfaEnabled && <Button size="sm" variant="outline" onClick={() => { if (confirm(t('Turn off two-factor login for this person? Do this only after confirming who they are.'))) run(() => api(`/admin/users/${u.id}/reset-mfa`, { method: 'POST' }), t('Two-factor login turned off.')); }}>🛡️ {t('Turn off two-factor login')}</Button>}
          <Button size="sm" variant="outline" onClick={() => setNotify({ title: '', body: '' })}>✉️ {t('Send a message')}</Button>
        </div>
      )}
      {notify && (
        <div className="space-y-2 rounded-xl border border-surface-line p-3 dark:border-white/15">
          <Field label={t('Title')}><Input value={notify.title} onChange={(e) => setNotify({ ...notify, title: e.target.value })} /></Field>
          <Field label={t('Message')}><Textarea value={notify.body} onChange={(e) => setNotify({ ...notify, body: e.target.value })} /></Field>
          <div className="flex gap-2"><Button size="sm" disabled={notify.title.length < 3 || notify.body.length < 3} onClick={() => run(() => api(`/admin/users/${u.id}/notify`, { body: notify }), t('Message sent (in the app, by push and email).')).then(() => setNotify(null))}>{t('Send')}</Button><Button size="sm" variant="ghost" onClick={() => setNotify(null)}>{t('Cancel')}</Button></div>
        </div>
      )}
      {can('conversations.read') && (
        <div>
          {!convs ? <Button size="sm" variant="ghost" onClick={() => api<any[]>(`/admin/users/${u.id}/conversations`).then(setConvs).catch((e) => setMsg({ tone: 'red', text: e.message }))}>💬 {t('Conversations (for a case)')}</Button> : (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">{t('Conversations are private. Open one only when it is needed for a case; every read is recorded with your reason.')}</p>
              <ul className="divide-y divide-surface-line text-sm dark:divide-white/10">{convs.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 py-1.5"><span className="truncate">{c.customer} ↔ {c.professional}{c.request ? ` · ${c.request}` : ''} <span className="text-ink-muted">({c.messages})</span></span><Button size="sm" variant="ghost" onClick={() => setReading({ id: c.id })}>{t('Read')}</Button></li>)}</ul>
            </div>
          )}
          <Modal open={!!reading} onClose={() => { setReading(null); setReason(''); }} title={t('Read conversation')} wide>
            {reading && !reading.messages ? (
              <div className="space-y-3">
                <Field label={t('Why do you need to read it?')} required><Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('e.g. Ticket #1001, dispute about payment')} /></Field>
                <Button disabled={reason.trim().length < 3} onClick={() => api(`/admin/conversations/${reading.id}`, { query: { reason } }).then(setReading).catch((e) => setMsg({ tone: 'red', text: e.message }))}>{t('Open')}</Button>
              </div>
            ) : reading && (
              <ul className="max-h-[60vh] space-y-2 overflow-y-auto text-sm">{reading.messages.map((m: any) => <li key={m.id}><span className="text-xs text-ink-muted">{dateTime(m.createdAt, intl)} · {m.sender?.name ?? 'UNRET'}</span><p className="whitespace-pre-wrap">{m.body}</p></li>)}</ul>
            )}
          </Modal>
        </div>
      )}
    </Card>
  );
}

/** The owner's tools: correct someone's details, hide a professional profile, delete an account. Every change is logged. */
function AccountTools({ u, onDone }: { u: any; onDone: () => void }) {
  const { t } = useT();
  const { me } = useAuth();
  const perms: string[] = (me as any)?.adminPermissions ?? [];
  const can = (p: string) => perms.includes(p);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const [edit, setEdit] = useState<{ name: string; email: string; phone: string; emailVerified: boolean; reason: string } | null>(null);
  const [hide, setHide] = useState<string | null>(null);
  const [del, setDel] = useState<{ step: 1 | 2; reason: string; confirm: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>, ok: string, after?: () => void) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ tone: 'green', text: ok }); after?.(); onDone(); } catch (e) { setMsg({ tone: 'red', text: (e as Error).message }); } finally { setBusy(false); }
  };
  const isPro = !!u.professional;
  if (u.status === 'DELETED' || u.role === 'ADMIN' || (!can('users.edit') && !can('users.delete') && !(isPro && can('users.suspend')))) return null;
  const hidden = !!u.professional?.adminHiddenAt;
  return (
    <Card className="space-y-4 p-5 xl:col-span-2" data-testid="account-tools">
      <h2 className="font-semibold">{t('Change this account')}</h2>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex flex-wrap gap-2">
        {can('users.edit') && <Button size="sm" variant="outline" onClick={() => setEdit({ name: u.name, email: u.email ?? '', phone: u.phone ?? '', emailVerified: !!u.emailVerifiedAt, reason: '' })}>✏️ {t('Edit name, email or phone')}</Button>}
        {isPro && can('users.suspend') && (hidden
          ? <Button size="sm" variant="outline" loading={busy} onClick={() => run(() => api(`/admin/users/${u.id}/profile-visibility`, { body: { hidden: false } }), t('The profile is visible in search again.'))}>👁️ {t('Show the profile in search again')}</Button>
          : <Button size="sm" variant="outline" onClick={() => setHide('')}>🙈 {t('Hide the profile from search')}</Button>)}
        {can('users.delete') && <Button size="sm" variant="danger" onClick={() => setDel({ step: 1, reason: '', confirm: '' })}>🗑️ {t('Delete account')}</Button>}
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={t('Edit name, email or phone')}>
        {edit && (
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); run(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: edit }), t('Saved. The person was told about the change.'), () => setEdit(null)); }}>
            <Field label={t('Name')} required><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} minLength={2} required /></Field>
            <Field label={t('Email')}><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label={t('Phone')}><Input value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={edit.emailVerified} onChange={(e) => setEdit({ ...edit, emailVerified: e.target.checked })} className="h-4 w-4 accent-brand-700" />{t('The email is confirmed (only if you checked it belongs to this person)')}</label>
            <Field label={t('Why? (saved in the audit log)')} required><Input value={edit.reason} onChange={(e) => setEdit({ ...edit, reason: e.target.value })} placeholder={t('e.g. Ticket #1012, asked to change her email')} required minLength={3} /></Field>
            <Alert tone="amber">{t('Change an email or phone only after you are sure who you are talking to: whoever has them can sign in.')}</Alert>
            <div className="flex justify-end gap-2"><Button type="button" variant="ghost" onClick={() => setEdit(null)}>{t('Cancel')}</Button><Button type="submit" loading={busy} disabled={edit.reason.trim().length < 3}>{t('Save')}</Button></div>
          </form>
        )}
      </Modal>

      <Modal open={hide !== null} onClose={() => setHide(null)} title={t('Hide the profile from search')}>
        <div className="space-y-3">
          <p className="text-sm text-ink-soft">{t('Nobody finds this professional in search or gets them in matches until you show the profile again. Their account, jobs and messages keep working. They are told why.')}</p>
          <Field label={t('Reason (the professional sees it)')} required><Textarea value={hide ?? ''} onChange={(e) => setHide(e.target.value)} /></Field>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setHide(null)}>{t('Cancel')}</Button><Button variant="danger" loading={busy} disabled={(hide ?? '').trim().length < 5} onClick={() => run(() => api(`/admin/users/${u.id}/profile-visibility`, { body: { hidden: true, reason: hide } }), t('The profile is hidden from search.'), () => setHide(null))}>{t('Hide profile')}</Button></div>
        </div>
      </Modal>

      <Modal open={!!del} onClose={() => setDel(null)} title={t('Delete account')}>
        {del && (del.step === 1 ? (
          <div className="space-y-3">
            <Alert tone="red">{t('This action is irreversible. The name, email, phone, photos and addresses are removed for good; jobs, payments and reviews stay without the personal details. Use it when the person asks, or when the law requires it.')}</Alert>
            <Field label={t('Why? (saved in the audit log)')} required><Input value={del.reason} onChange={(e) => setDel({ ...del, reason: e.target.value })} placeholder={t('e.g. Asked by email on 12 January')} /></Field>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDel(null)}>{t('Cancel')}</Button><Button variant="danger" disabled={del.reason.trim().length < 5} onClick={() => setDel({ ...del, step: 2 })}>{t('Continue')}</Button></div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-ink-soft">{t('To confirm, type the person’s email or name exactly:')} <b>{u.email ?? u.name}</b></p>
            <Input value={del.confirm} onChange={(e) => setDel({ ...del, confirm: e.target.value })} autoComplete="off" aria-label={t('Email or name')} />
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setDel({ ...del, step: 1 })}>‹ {t('Back')}</Button><Button variant="danger" loading={busy} disabled={![u.email ?? '', u.name].map((x: string) => x.toLowerCase()).includes(del.confirm.trim().toLowerCase()) || !del.confirm.trim()} onClick={() => run(() => api(`/admin/users/${u.id}/delete`, { body: { reason: del.reason, confirm: del.confirm } }), t('The account was deleted.'), () => setDel(null))}>{t('Delete for good')}</Button></div>
          </div>
        ))}
      </Modal>
    </Card>
  );
}

/** What the person did on UNRET: support tickets, reviews, jobs as a professional, disputes. */
function ActivityCards({ u }: { u: any }) {
  const { t, intl } = useT();
  const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);
  return (
    <>
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">{t('Support tickets')} ({u.tickets.length})</h2>
        {u.tickets.length ? <ul className="space-y-1.5 text-sm">{u.tickets.map((x: any) => <li key={x.id} className="flex justify-between gap-2"><Link href={`/admin/support/${x.id}`} className="truncate text-brand-700">#{x.number} · {x.subject}</Link><StatusBadge status={x.status} /></li>)}</ul> : <p className="text-sm text-ink-muted">{t('None')}</p>}
      </Card>
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">{t('Disputes')} ({u.disputes.length})</h2>
        {u.disputes.length ? <ul className="space-y-1.5 text-sm">{u.disputes.map((x: any) => <li key={x.id} className="flex justify-between gap-2"><Link href={`/jobs/${x.jobId}`} className="text-brand-700">{t('Job')} · {dateTime(x.createdAt, intl)}</Link><StatusBadge status={x.status} /></li>)}</ul> : <p className="text-sm text-ink-muted">{t('None')}</p>}
      </Card>
      {u.professional && (
        <Card className="p-5">
          <h2 className="mb-3 font-semibold">{t('Jobs as a professional')} ({u.proJobs.length})</h2>
          {u.proJobs.length ? <ul className="space-y-1.5 text-sm">{u.proJobs.map((j: any) => <li key={j.id} className="flex justify-between gap-2"><Link href={`/jobs/${j.id}`} className="text-brand-700">{t('Job')} · {money(j.agreedPriceMinor, j.currency, intl)} · {dateTime(j.createdAt, intl)}</Link><StatusBadge status={j.status} /></li>)}</ul> : <p className="text-sm text-ink-muted">{t('None')}</p>}
        </Card>
      )}
      <Card className="p-5">
        <h2 className="mb-3 font-semibold">{u.professional ? t('Reviews received') : t('Reviews written')} ({(u.professional ? u.reviewsReceived : u.reviewsGiven).length})</h2>
        {(u.professional ? u.reviewsReceived : u.reviewsGiven).length ? (
          <ul className="space-y-2 text-sm">{(u.professional ? u.reviewsReceived : u.reviewsGiven).map((r: any) => <li key={r.id}><span className="text-amber-500" aria-label={`${r.overall}/5`}>{stars(r.overall)}</span> <StatusBadge status={r.status} /> <span className="text-ink-soft">{r.text ?? ''}</span></li>)}</ul>
        ) : <p className="text-sm text-ink-muted">{t('None')}</p>}
      </Card>
    </>
  );
}
