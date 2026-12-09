'use client';

import Link from 'next/link';
import { useId, useState } from 'react';
import {
  BadgeCheck, Bell, Briefcase, Camera, ChevronRight, ClipboardList, FileLock2, Heart, KeyRound, LifeBuoy, LogOut, MapPin,
  MessageSquare, Palette, Plus, ShieldCheck, Sparkles, Star, UserRound, Wallet,
} from 'lucide-react';
import { Avatar, Button, Card, Container, Spinner, cx } from '@/components/ui-exports';
import { RequireAuth } from '@/components/shell';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { type AccountSummary, profileSteps } from '@/lib/account';

export default function Page() {
  return <RequireAuth><Account /></RequireAuth>;
}

function Account() {
  const { t, intl } = useT();
  const { me, reload, logout } = useAuth();
  const summary = useApi<AccountSummary>('/users/me/summary');
  const s = summary.data;
  const photoInput = useId();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!me) return null;

  const changePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setBusy(true); setErr(null);
    try {
      const up = await upload(f, 'avatar');
      await api('/users/me', { method: 'PATCH', body: { avatarKey: up.key } });
      await reload();
      summary.reload();
    } catch (x) { setErr((x as Error).message); } finally { setBusy(false); }
  };

  const steps = s ? profileSteps(s) : [];
  const done = steps.filter((x) => x.done).length;
  const pct = steps.length ? Math.round((done / steps.length) * 100) : 0;
  const since = new Date(s?.memberSince ?? me.createdAt ?? Date.now()).toLocaleDateString(intl, { month: 'long', year: 'numeric' });

  const badges = [
    me.emailVerified && me.email ? t('Email confirmed') : null,
    me.phoneVerifiedAt ? t('Phone confirmed') : null,
    me.mfaEnabled ? t('Two-step sign-in on') : null,
  ].filter(Boolean) as string[];

  const todo = [
    s?.reviews.toWrite ? { href: '/jobs?filter=completed', icon: Star, text: t('{n} finished jobs are waiting for your review', { n: s.reviews.toWrite }) } : null,
    s?.requests.drafts ? { href: '/dashboard', icon: ClipboardList, text: t('{n} unfinished requests (drafts)', { n: s.requests.drafts }) } : null,
  ].filter(Boolean) as { href: string; icon: typeof Star; text: string }[];

  const activity: Tile[] = [
    { href: '/dashboard', icon: ClipboardList, tone: 'brand', title: t('My requests'), sub: s ? t('{n} active', { n: s.requests.open }) : '' },
    { href: '/jobs', icon: Briefcase, tone: 'amber', title: t('Jobs'), sub: s ? t('{n} in progress · {m} finished', { n: s.jobs.active, m: s.jobs.completed }) : '' },
    { href: '/messages', icon: MessageSquare, tone: 'sky', title: t('Messages'), sub: t('Chats with professionals') },
    { href: '/saved', icon: Heart, tone: 'rose', title: t('Your professionals'), sub: s ? t('{n} saved', { n: s.professionals.saved }) : '' },
    { href: '/payments', icon: Wallet, tone: 'emerald', title: t('Payments'), sub: t('Receipts and payment history') },
  ];
  const settings: Tile[] = [
    { href: '/settings?tab=profile', icon: UserRound, tone: 'brand', title: t('Personal details'), sub: t('Name, photo, city') },
    { href: '/settings?tab=addresses', icon: MapPin, tone: 'emerald', title: t('Addresses'), sub: s ? t('{n} saved', { n: s.addresses }) : '' },
    { href: '/settings?tab=notifications', icon: Bell, tone: 'amber', title: t('Notifications'), sub: t('What we send you, and where') },
    { href: '/settings?tab=security', icon: KeyRound, tone: 'violet', title: t('Security & sign-in'), sub: s ? (s.security.twoFactor || s.security.passkeys ? t('Protected') : t('Add extra protection')) : '' },
    { href: '/settings?tab=preferences', icon: Palette, tone: 'sky', title: t('Appearance & language'), sub: t('Light or dark, Română or English') },
    { href: '/settings?tab=privacy', icon: FileLock2, tone: 'gray', title: t('Privacy & data'), sub: t('Download or delete your data') },
  ];

  const strength = (
    <Card className="p-5">
            <div className="flex items-center gap-4">
              <Ring pct={pct} />
              <div>
                <h2 className="font-semibold text-ink dark:text-white">{t('Profile strength')}</h2>
                <p className="text-sm text-ink-muted">{!s ? '…' : pct === 100 ? t('Your account is complete and protected.') : t('{n} of {m} steps done', { n: done, m: steps.length })}</p>
              </div>
            </div>
            {s && pct < 100 && (
              <ul className="mt-4 space-y-1">
                {steps.filter((x) => !x.done).map((x) => (
                  <li key={x.label}>
                    <Link href={x.href} className="group flex items-center gap-3 rounded-xl px-2 py-2 text-sm text-ink-soft hover:bg-surface-sunk dark:text-white/80 dark:hover:bg-white/5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-dashed border-brand-300 text-brand-700 dark:text-brand-300"><x.icon className="h-3.5 w-3.5" /></span>
                      <span className="flex-1">{t(x.label)}</span>
                      <ChevronRight className="h-4 w-4 text-ink-muted transition group-hover:translate-x-0.5" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {s && pct === 100 && <p className="mt-3 flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300"><Sparkles className="h-4 w-4" />{t('Professionals see a complete profile and answer faster.')}</p>}
          </Card>
  );

  return (
    <Container className="max-w-5xl space-y-6">
      {/* Who you are */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-brand-800 via-brand-700 to-brand-500 p-6 text-white shadow-card sm:p-8">
        <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full bg-accent-400/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-brand-300/30 blur-3xl" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center">
          <div className="relative w-fit shrink-0">
            <Avatar name={me.name} url={me.avatarUrl} size={96} className="ring-4 ring-white/30" />
            <label htmlFor={photoInput} title={t('Change photo')} className="absolute -bottom-1 -right-1 flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-brand-900 shadow-md hover:bg-accent-100 focus-within:ring-2 focus-within:ring-accent-400">
              {busy ? <Spinner className="h-4 w-4" /> : <Camera className="h-4 w-4" />}
              <span className="sr-only">{t('Change photo')}</span>
            </label>
            <input id={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={changePhoto} disabled={busy} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold tracking-tight sm:text-3xl">{me.name}</h1>
            <p className="mt-1 truncate text-sm text-white/80">{me.email ?? me.phone}</p>
            <p className="mt-1 text-sm text-white/70">{t('Member since {date}', { date: since })}{me.city ? ` · ${me.city}` : ''}</p>
            {badges.length > 0 && (
              <ul className="mt-3 flex flex-wrap gap-2">
                {badges.map((b) => <li key={b} className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-1 text-xs font-medium backdrop-blur"><BadgeCheck className="h-3.5 w-3.5" />{b}</li>)}
              </ul>
            )}
            {err && <p role="alert" className="mt-2 text-sm text-accent-300">{err}</p>}
          </div>
          <div className="flex flex-wrap gap-2 sm:flex-col">
            <Button href="/settings?tab=profile" className="!bg-white !text-brand-900 hover:!bg-accent-100"><UserRound className="h-4 w-4" />{t('Edit profile')}</Button>
            <Button href="/requests/new" variant="ghost" className="!text-white ring-1 ring-white/40 hover:!bg-white/10"><Plus className="h-4 w-4" />{t('Post a request')}</Button>
          </div>
        </div>
      </section>

      {/* Your numbers */}
      <section aria-label={t('Your activity in numbers')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ClipboardList} label={t('Active requests')} value={s?.requests.open} />
        <StatTile icon={Briefcase} label={t('Jobs finished')} value={s?.jobs.completed} />
        <StatTile icon={Heart} label={t('Professionals hired')} value={s?.professionals.hired} />
        <StatTile icon={Wallet} label={t('Paid through UNRET')} value={s ? money(s.paid.amountMinor, s.paid.currency, intl) : undefined} />
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <div className="lg:hidden">{strength}</div>
          {todo.length > 0 && (
            <ul className="space-y-2">
              {todo.map((x) => (
                <li key={x.href}>
                  <Link href={x.href} className="flex items-center gap-3 rounded-2xl border border-accent-300 bg-accent-100/60 px-4 py-3 text-sm font-medium text-accent-ink hover:bg-accent-100 dark:border-accent-500/40 dark:bg-accent-500/10 dark:text-accent-100">
                    <x.icon className="h-4 w-4 shrink-0" /><span className="flex-1">{x.text}</span><ChevronRight className="h-4 w-4" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <TileGroup title={t('Your activity')} tiles={activity} />
          <TileGroup title={t('Account settings')} tiles={settings} />
        </div>

        <aside className="space-y-6">
          <div className="hidden lg:block">{strength}</div>

          <Card className="space-y-3 p-5">
            <h2 className="font-semibold text-ink dark:text-white">{t('Need help?')}</h2>
            <p className="text-sm text-ink-muted">{t('Questions, problems or ideas? Write to the team that runs UNRET.')}</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" href="/help"><LifeBuoy className="h-4 w-4" />{t('Help & support')}</Button>
              {!me.professional && <Button size="sm" variant="ghost" href="/become-a-pro"><Briefcase className="h-4 w-4" />{t('Offer your services')}</Button>}
            </div>
          </Card>

          <button onClick={async () => { await logout(); window.location.replace('/'); }} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-surface-line px-4 py-3 text-sm font-medium text-ink-soft hover:border-red-300 hover:text-red-700 dark:border-white/10 dark:text-white/70">
            <LogOut className="h-4 w-4" />{t('Sign out')}
          </button>
        </aside>
      </div>
    </Container>
  );
}

type Tile = { href: string; icon: typeof Star; tone: keyof typeof TONES; title: string; sub: string };
const TONES = {
  brand: 'bg-brand-50 text-brand-700 dark:bg-brand-900/50 dark:text-brand-200',
  amber: 'bg-accent-100 text-amber-700 dark:bg-accent-500/15 dark:text-accent-300',
  sky: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  rose: 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  gray: 'bg-surface-sunk text-ink-soft dark:bg-white/10 dark:text-white/70',
};

function TileGroup({ title, tiles }: { title: string; tiles: Tile[] }) {
  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-muted dark:text-white/50">{title}</h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {tiles.map((x) => (
          <li key={x.href}>
            <Link href={x.href} className="group flex h-full items-center gap-4 rounded-2xl border border-surface-line bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md dark:border-white/10 dark:bg-white/[0.03] dark:hover:border-brand-400/40">
              <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', TONES[x.tone])}><x.icon className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-medium text-ink dark:text-white">{x.title}</span>
                <span className="block truncate text-sm text-ink-muted">{x.sub || ' '}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-ink-muted transition group-hover:translate-x-0.5 group-hover:text-brand-700" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function StatTile({ icon: Icon, label, value }: { icon: typeof Star; label: string; value: React.ReactNode | undefined }) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-sm text-ink-muted"><Icon className="h-4 w-4 text-brand-600 dark:text-brand-300" />{label}</div>
      <div className="mt-2 break-words text-xl font-semibold tabular-nums sm:text-2xl text-ink dark:text-white">{value ?? <span className="inline-block h-7 w-12 animate-pulse rounded bg-surface-sunk dark:bg-white/10" />}</div>
    </Card>
  );
}

function Ring({ pct }: { pct: number }) {
  const r = 26, c = 2 * Math.PI * r;
  return (
    <div className="relative h-16 w-16 shrink-0" role="img" aria-label={`${pct}%`}>
      <svg viewBox="0 0 64 64" className="h-16 w-16 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" className="stroke-surface-sunk dark:stroke-white/10" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)}
          className={cx('transition-[stroke-dashoffset] duration-700', pct === 100 ? 'stroke-emerald-500' : 'stroke-brand-600')} />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-sm font-semibold tabular-nums text-ink dark:text-white">{pct}%</span>
    </div>
  );
}
