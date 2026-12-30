'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, ChevronLeft, Mail, MessageSquareText, Smartphone, Download, FileLock2, KeyRound, MapPin, Palette, Trash2, UserRound } from 'lucide-react';
import { CitySelect } from '@/components/domain';
import { Alert, Avatar, Button, Card, Checkbox, Container, cx, Field, FileUpload, Input, PageHeader, PageLoader, Select } from '@/components/ui-exports';
import { RequireAuth } from '@/components/shell';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { LOCALES, useT } from '@/lib/i18n';
import { AvailabilityAlertsCard } from '@/components/alerts-card';
import { AddressBookCard } from '@/components/addresses';
import { DesktopNotificationsToggle } from '@/components/notify';
import { PhoneGate } from '@/components/phone-verify';
import { ThemeSwitch } from '@/components/theme';
import { EmailNotificationsSwitch } from '@/components/email-settings';
import { EmailAddressCard } from '@/components/email-change';
import { PasskeysCard, TwoFactorCard } from '@/components/security';

export default function Page() {
  return <RequireAuth><Settings /></RequireAuth>;
}

const CHANNELS = [{ name: 'In app', icon: Bell }, { name: 'Email', icon: Mail }, { name: 'Push', icon: Smartphone }, { name: 'SMS', icon: MessageSquareText }];
const CHANNEL_NAMES: Record<string, string> = { inApp: 'In app', email: 'Email', push: 'Push', sms: 'SMS' };

const NOTIF_LABELS: Record<string, string> = {
  NEW_MATCHING_REQUEST: 'New matching request', NEW_OFFER: 'New offer', OFFER_ACCEPTED: 'Offer accepted', OFFER_REJECTED: 'Offer declined',
  OFFER_MODIFICATION_REQUESTED: 'Offer changes requested', OFFER_REVISED: 'Offer revised', NEW_MESSAGE: 'New message',
  APPOINTMENT_APPROACHING: 'Appointment reminder', JOB_STATUS_CHANGED: 'Job updates', PRO_ON_THE_WAY: 'Professional on the way', REBOOK_REMINDER: 'Book again reminders', OFFERS_WAITING: 'Offers waiting for you', REVIEW_REMINDER: 'Review reminders', DRAFT_REMINDER: 'Unfinished requests', REQUESTS_DIGEST: 'Morning summary of new requests', PROFILE_REMINDER: 'Profile tips', JOB_CHANGE_PROPOSED: 'Proposed job changes',
  JOB_CANCELLED: 'Job cancelled', PAYMENT_COMPLETED: 'Payment completed', PAYMENT_TO_CONFIRM: 'Payment to confirm', PAYMENT_REMINDER: 'Payment reminders after a job', SUPPORT_UPDATED: 'Replies from UNRET support', ANNOUNCEMENT: 'News from UNRET', REVIEW_RECEIVED: 'Review received',
  VERIFICATION_UPDATED: 'Verification result', DISPUTE_UPDATED: 'Dispute updates', AVAILABILITY_OPENED: 'A professional you follow is free', REFERRAL_UPDATED: 'Colleagues you invited',
  ERROR_ALERT: 'Error alerts (administrators)',
};

const TABS = [
  { id: 'profile', label: 'Personal details', icon: UserRound },
  { id: 'addresses', label: 'Addresses', icon: MapPin },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'security', label: 'Security & sign-in', icon: KeyRound },
  { id: 'preferences', label: 'Appearance & language', icon: Palette },
  { id: 'privacy', label: 'Privacy & data', icon: FileLock2 },
] as const;
type TabId = (typeof TABS)[number]['id'];
/** Old links point at a card (#notifications, #passkeys…): open the tab that holds it. */
const HASH_TAB: Record<string, TabId> = { notifications: 'notifications', appearance: 'preferences', email: 'security', passkeys: 'security', 'two-step': 'security', addresses: 'addresses' };
function tabFromUrl(): TabId {
  const q = new URLSearchParams(window.location.search).get('tab');
  if (TABS.some((x) => x.id === q)) return q as TabId;
  return HASH_TAB[window.location.hash.slice(1)] ?? 'profile';
}

/** Notification types grouped the way people think about them. */
const NOTIF_GROUPS = [
  { id: 'offers', label: 'Requests and offers' },
  { id: 'jobs', label: 'Jobs and appointments' },
  { id: 'messages', label: 'Messages and support' },
  { id: 'payments', label: 'Payments' },
  { id: 'reminders', label: 'Reminders and tips' },
  { id: 'pro', label: 'For professionals' },
  { id: 'other', label: 'Other' },
] as const;
const GROUP_OF: Record<string, (typeof NOTIF_GROUPS)[number]['id']> = {
  NEW_OFFER: 'offers', OFFER_ACCEPTED: 'offers', OFFER_REJECTED: 'offers', OFFER_MODIFICATION_REQUESTED: 'offers', OFFER_REVISED: 'offers', OFFERS_WAITING: 'offers', DRAFT_REMINDER: 'offers',
  APPOINTMENT_APPROACHING: 'jobs', JOB_STATUS_CHANGED: 'jobs', PRO_ON_THE_WAY: 'jobs', JOB_CHANGE_PROPOSED: 'jobs', JOB_CANCELLED: 'jobs', DISPUTE_UPDATED: 'jobs',
  NEW_MESSAGE: 'messages', SUPPORT_UPDATED: 'messages',
  PAYMENT_COMPLETED: 'payments', PAYMENT_TO_CONFIRM: 'payments', PAYMENT_REMINDER: 'payments',
  REBOOK_REMINDER: 'reminders', REVIEW_REMINDER: 'reminders', AVAILABILITY_OPENED: 'reminders',
  NEW_MATCHING_REQUEST: 'pro', REQUESTS_DIGEST: 'pro', PROFILE_REMINDER: 'pro', REVIEW_RECEIVED: 'pro', VERIFICATION_UPDATED: 'pro', REFERRAL_UPDATED: 'pro',
};
const groupOf = (type: string) => GROUP_OF[type] ?? 'other';

function Settings() {
  const [delPw, setDelPw] = useState<string | null>(null);
  const [delAck, setDelAck] = useState(false);
  const [delFinal, setDelFinal] = useState(false);
  const cancelDelete = () => { setDelPw(null); setDelAck(false); setDelFinal(false); };
  const [emailOn, setEmailOn] = useState(true);
  useEffect(() => { api<any>('/notifications/email').then((r) => setEmailOn(r.enabled)).catch(() => undefined); }, []);
  const { t, setLocale } = useT();
  const { me, reload, logout } = useAuth();
  const [profile, setProfile] = useState({ name: me!.name, preferredLanguage: me!.preferredLanguage, city: me!.city ?? '', addressText: me!.addressText ?? '' });
  const [avatar, setAvatar] = useState<{ key: string; url: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: 'green' | 'red'; text: string } | null>(null);
  const prefs = useApi<any[]>('/notifications/preferences');
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });

  const [tab, setTab] = useState<TabId>(tabFromUrl);
  const navRef = useRef<HTMLElement>(null);
  // Phones: slide the tab strip (only sideways) so the open tab is visible.
  useEffect(() => {
    const nav = navRef.current, a = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && a && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = a.offsetLeft - (nav.clientWidth - a.offsetWidth) / 2;
  }, [tab]);
  const go = (id: TabId) => { setTab(id); setMsg(null); window.history.replaceState(null, '', `/settings?tab=${id}`); window.scrollTo({ top: 0 }); };
  useEffect(() => { const back = () => setTab(tabFromUrl()); window.addEventListener('popstate', back); return () => window.removeEventListener('popstate', back); }, []);
  useEffect(() => { if (location.hash) document.querySelector(location.hash)?.scrollIntoView(); }, [prefs.data, tab]);
  const flash = (tone: 'green' | 'red', text: string) => { setMsg({ tone, text }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const wrap = (fn: () => Promise<void>, ok: string) => fn().then(() => flash('green', ok)).catch((e) => flash('red', e.message));

  const exportData = async () => {
    const data = await api('/users/me/export');
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `unret-data-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  return (
    <Container className="max-w-5xl">
      <Link href="/account" className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-ink-muted hover:text-brand-700 dark:text-white/60"><ChevronLeft className="h-4 w-4" />{t('My account')}</Link>
      <PageHeader title={t('Settings')} />
      <div className="grid gap-6 md:grid-cols-[220px_minmax(0,1fr)]">
        <nav ref={navRef} aria-label={t('Settings sections')} className="-mx-4 relative overflow-x-auto px-4 md:mx-0 md:overflow-visible md:px-0">
          <ul className="flex gap-2 md:sticky md:top-24 md:flex-col md:gap-1">
            {TABS.map((x) => (
              <li key={x.id} className="shrink-0">
                <a href={`?tab=${x.id}`} onClick={(e) => { e.preventDefault(); go(x.id); }} aria-current={tab === x.id ? 'page' : undefined}
                  className={cx('flex items-center gap-2.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-medium transition',
                    tab === x.id ? 'bg-brand-700 text-white shadow-sm md:bg-brand-50 md:text-brand-800 dark:md:bg-brand-900/40 dark:md:text-brand-100' : 'bg-surface-sunk text-ink-soft hover:text-ink md:bg-transparent md:hover:bg-surface-sunk dark:bg-white/5 dark:text-white/70 dark:md:bg-transparent dark:md:hover:bg-white/5')}>
                  <x.icon className="h-4 w-4" />{t(x.label)}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      <div className="min-w-0 space-y-6">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {tab === 'profile' && (<>
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="font-semibold text-ink dark:text-white">{t('Personal details')}</h2>
          <div className="flex items-center gap-4">
            <Avatar name={profile.name} url={avatar?.url ?? me!.avatarUrl} size={64} />
            <FileUpload purpose="avatar" accept="image/jpeg,image/png,image/webp" label={t('Change photo')} onUploaded={(f) => setAvatar(f)} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Full name')}><Input value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></Field>
            <Field label={t('City')}><CitySelect value={profile.city} onChange={(c) => setProfile({ ...profile, city: c })} allowEmpty /></Field>
            <Field label={t('Address')} hint={t('Pre-filled when you post requests. Never shown publicly.')}><Input value={profile.addressText} onChange={(e) => setProfile({ ...profile, addressText: e.target.value })} /></Field>
          </div>
          <Button onClick={() => wrap(async () => {
            await api('/users/me', { method: 'PATCH', body: { ...profile, city: profile.city || undefined, ...(avatar ? { avatarKey: avatar.key } : {}) } });
            setLocale(profile.preferredLanguage as any);
            await reload();
          }, t('Profile saved.'))}>{t('Save profile')}</Button>
        </Card>
        </>)}

        {tab === 'preferences' && (<>
        <Card id="appearance" className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
          <div><h2 className="font-semibold text-ink dark:text-white">{t('Appearance')}</h2><p className="text-sm text-ink-muted">{t('Automatic follows your device’s light or dark setting.')}</p></div>
          <ThemeSwitch />
        </Card>
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6">
          <div><h2 className="font-semibold text-ink dark:text-white">{t('Language')}</h2><p className="text-sm text-ink-muted">{t('Used on the website, in the app and in the emails we send you.')}</p></div>
          <Select aria-label={t('Language')} className="!w-auto" value={profile.preferredLanguage} onChange={(e) => {
            const preferredLanguage = e.target.value;
            setProfile({ ...profile, preferredLanguage });
            wrap(async () => { await api('/users/me', { method: 'PATCH', body: { preferredLanguage } }); setLocale(preferredLanguage as any); await reload(); }, t('Saved.'));
          }}>{LOCALES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}</Select>
        </Card>
        </>)}

        {tab === 'notifications' && (<>
        <Card id="notifications" className="p-5 sm:p-6">
          <h2 className="font-semibold text-ink dark:text-white">{t('Notifications')}</h2>
          <p className="mb-4 text-sm text-ink-muted">{t('Essential notifications (e.g. accepted offers, cancellations, payments) are always sent.')}</p>
          <EmailNotificationsSwitch onChange={setEmailOn} />
          <div className="mb-4"><DesktopNotificationsToggle /></div>
          {!prefs.data ? <PageLoader /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-left text-ink-muted"><th className="pb-2 font-medium">{t('Event')}</th>{CHANNELS.map((c) => <th key={c.name} scope="col" title={t(c.name)} className="w-10 pb-2 text-center font-medium sm:w-20"><c.icon className="mx-auto h-4 w-4 sm:hidden" aria-hidden /><span className="sr-only sm:not-sr-only">{t(c.name)}</span></th>)}</tr></thead>
                {NOTIF_GROUPS.map((g) => ({ ...g, rows: prefs.data!.map((p, i) => ({ p, i })).filter(({ p }) => groupOf(p.type) === g.id) })).filter((g) => g.rows.length).map((g) => (
                <tbody key={g.id}>
                  <tr><th colSpan={5} scope="colgroup" className="pb-1 pt-5 text-left text-xs font-semibold uppercase tracking-wide text-brand-700 dark:text-brand-300">{t(g.label)}</th></tr>
                  {g.rows.map(({ p, i }) => (
                    <tr key={p.type} className="border-t border-surface-line dark:border-white/10">
                      <td className="py-2 pr-2">{t(NOTIF_LABELS[p.type] ?? p.type)}{p.essential && <span className="ml-1 text-xs text-ink-muted">({t('essential')})</span>}</td>
                      {(['inApp', 'email', 'push', 'sms'] as const).map((ch) => (
                        <td key={ch} className="py-2 text-center">
                          <input type="checkbox" aria-label={`${t(NOTIF_LABELS[p.type] ?? p.type)}: ${t(CHANNEL_NAMES[ch] ?? ch)}`} className="h-4 w-4 accent-brand-700" checked={ch === 'email' && !emailOn ? false : p[ch]} disabled={(p.essential && ch !== 'sms') || (ch === 'email' && !emailOn)}
                            onChange={(e) => { const next = [...prefs.data!]; next[i] = { ...p, [ch]: e.target.checked }; prefs.setData(next); }} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
                ))}
              </table>
              <Button className="mt-4" onClick={() => wrap(async () => { prefs.setData(await api('/notifications/preferences', { method: 'PUT', body: { items: prefs.data!.map(({ type, inApp, email, push, sms }) => ({ type, inApp, email, push, sms })) } })); }, t('Preferences saved.'))}>{t('Save preferences')}</Button>
            </div>
          )}
        </Card>

        <AvailabilityAlertsCard />
        </>)}

        {tab === 'addresses' && <AddressBookCard />}

        {tab === 'security' && (<>
        <PhoneGate />
        <EmailAddressCard />

        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 font-semibold text-ink dark:text-white"><KeyRound className="h-4 w-4" />{t('Password')}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('Current password')}><Input type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
            <Field label={t('New password')} hint={t('At least 10 characters.')}><Input type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
          </div>
          <Button variant="outline" disabled={!pw.currentPassword || pw.newPassword.length < 10} onClick={() => wrap(async () => { await api('/auth/password', { body: pw }); setPw({ currentPassword: '', newPassword: '' }); }, t('Password changed. Other sessions were signed out.'))}>{t('Change password')}</Button>
        </Card>

        <TwoFactorCard />

        <PasskeysCard />
        </>)}

        {tab === 'privacy' && (<>
        <Card className="space-y-4 p-5 sm:p-6">
          <h2 className="font-semibold text-ink dark:text-white">{t('Your data')}</h2>
          <p className="text-sm text-ink-muted">{t('Download a copy of your personal data, or delete your account. Records needed by the other party or required by law (completed jobs, payments) are kept in anonymised form.')}</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={exportData}><Download className="h-4 w-4" />{t('Export my data')}</Button>
            {delPw === null && <Button variant="danger" onClick={() => setDelPw('')}><Trash2 className="h-4 w-4" />{t('Delete account')}</Button>}
          </div>
          {delPw !== null && (
            <form className="space-y-3 rounded-xl border border-red-200 p-4 dark:border-red-500/30" onSubmit={(e) => {
              e.preventDefault();
              if (!delFinal) { setDelFinal(true); return; }
              wrap(async () => {
                try { await api('/users/me', { method: 'DELETE', body: { password: delPw } }); } catch (err) { setDelFinal(false); throw err; }
                await logout(); window.location.replace('/');
              }, t('Account deleted.'));
            }}>
              <div role="note" className="rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-200">
                <p className="font-semibold">{t('This action is irreversible. Please think carefully before deleting your account.')}</p>
                <p className="mt-1">{t('Your profile, saved addresses, passkeys and open requests are removed and cannot be recovered. You will be signed out on all devices.')}</p>
              </div>
              {!delFinal ? (
                <>
                  <label className="block text-sm" htmlFor="delete-password">{t('Enter your password to delete your account')}</label>
                  <Input id="delete-password" type="password" autoComplete="current-password" required value={delPw} onChange={(e) => setDelPw(e.target.value)} className="max-w-sm" />
                  <Checkbox label={t('I understand that my account cannot be restored after it is deleted.')} checked={delAck} onChange={(e) => setDelAck(e.target.checked)} />
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="danger" disabled={!delPw || !delAck}>{t('Continue')}</Button>
                    <Button type="button" variant="ghost" onClick={cancelDelete}>{t('Cancel')}</Button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-sm font-medium text-ink dark:text-white">{t('Last step: are you sure you want to delete your account forever?')}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="submit" variant="danger"><Trash2 className="h-4 w-4" />{t('Yes, delete my account forever')}</Button>
                    <Button type="button" variant="outline" onClick={cancelDelete} autoFocus>{t('No, keep my account')}</Button>
                  </div>
                </>
              )}
            </form>
          )}
        </Card>
        </>)}
      </div>
      </div>
    </Container>
  );
}
