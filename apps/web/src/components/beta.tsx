'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { MessageSquareHeart } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';
import { Alert, Button, Field, Input, Modal, Textarea, cx } from './ui';

export type AppConfig = {
  beta: boolean; betaCity: string | null;
  /** false: no "Pay through UNRET"; customers pay professionals directly. */
  onlinePayments: boolean;
  notice: { text: string; tone: 'info' | 'warning'; link: string | null } | null;
  company: Record<string, string> | null;
};
let cached: Promise<AppConfig> | null = null;

/** Forget the saved settings (after the owner changes them), so the next read gets the new ones. */
export const reloadAppConfig = () => { cached = null; };

/** Server settings shown to everyone (beta label, notice, payments, company details). Read once per visit. */
export function useAppConfig(): AppConfig | null {
  const [c, setC] = useState<AppConfig | null>(null);
  useEffect(() => {
    cached ??= api<AppConfig>('/app/config').catch(() => { cached = null; return { beta: false, betaCity: null, onlinePayments: true, notice: null, company: null }; });
    let alive = true;
    cached.then((v) => alive && setC(v));
    return () => { alive = false; };
  }, []);
  return c;
}

/** "Beta · City" next to the logo, while the server runs as a beta. */
export function BetaBadge() {
  const { t } = useT();
  const c = useAppConfig();
  if (!c?.beta) return null;
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950 dark:bg-amber-400/15 dark:text-amber-100" title={t('UNRET is being tested. Some things may still change.')}>
      {t('Beta')}{c.betaCity ? <span className="hidden font-normal sm:inline">· {c.betaCity}</span> : null}
    </span>
  );
}

const MOODS = [
  { id: 'good', face: '😊', label: 'I like it' },
  { id: 'ok', face: '😐', label: 'It’s okay' },
  { id: 'bad', face: '😟', label: 'Something is wrong' },
] as const;

/** A tab on the side of every page during the beta: tell us what works and what doesn't, in two clicks. */
export function FeedbackButton() {
  const { t } = useT();
  const { me } = useAuth();
  const c = useAppConfig();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [mood, setMood] = useState<(typeof MOODS)[number]['id'] | null>(null);
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  if (!c?.beta || pathname?.startsWith('/admin')) return null;

  const close = () => { setOpen(false); if (sent) { setSent(false); setMood(null); setMessage(''); } setErr(null); };
  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!mood) { setErr(t('Choose how it feels first.')); return; }
    setBusy(true); setErr(null);
    try {
      await api('/support/feedback', { body: { mood, message, pageUrl: pathname, platform: 'web', ...(me ? {} : email ? { email } : {}) } });
      setSent(true);
    } catch (x) { setErr(t((x as Error).message)); } finally { setBusy(false); }
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)}
        className="fixed right-0 top-1/2 z-30 flex -translate-y-1/2 items-center gap-1.5 rounded-l-xl bg-brand-700 px-1.5 py-2.5 text-xs sm:px-2 sm:py-3 font-semibold text-white shadow-lg [writing-mode:vertical-rl] hover:bg-brand-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 print:hidden">
        <MessageSquareHeart className="h-4 w-4 rotate-90" aria-hidden /><span className="sr-only sm:not-sr-only">{t('Feedback')}</span>
      </button>
      <Modal open={open} onClose={close} title={sent ? t('Thank you!') : t('How is UNRET working for you?')}>
        {sent ? (
          <div className="space-y-4">
            <p className="text-ink-soft dark:text-white/80">{t('We read every message. It helps us fix things before everyone can use UNRET.')}</p>
            <Button className="w-full" onClick={close}>{t('Close')}</Button>
          </div>
        ) : (
          <form onSubmit={send} className="space-y-4">
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink dark:text-white">{t('How does it feel?')}</legend>
              <div className="grid grid-cols-3 gap-2">
                {MOODS.map((m) => (
                  <button key={m.id} type="button" aria-pressed={mood === m.id} onClick={() => setMood(m.id)}
                    className={cx('flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-medium', mood === m.id ? 'border-brand-700 bg-brand-50 text-brand-900 dark:border-brand-300 dark:bg-brand-900/40 dark:text-white' : 'border-surface-line text-ink-soft hover:bg-surface-sunk dark:border-white/15 dark:text-white/80 dark:hover:bg-white/5')}>
                    <span className="text-2xl" aria-hidden>{m.face}</span>{t(m.label)}
                  </button>
                ))}
              </div>
            </fieldset>
            <Field label={t('What happened, or what would make it better?')} required>
              <Textarea value={message} onChange={(e) => setMessage(e.target.value)} required minLength={3} maxLength={2000} rows={4} placeholder={t('For example: I could not find where to change the appointment time.')} />
            </Field>
            {!me && (
              <Field label={t('Your email, if you want a reply (optional)')}>
                <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
            )}
            <p className="text-xs text-ink-muted dark:text-white/60">{t('We also save the page you are on, so we can find the problem. Never write passwords here.')}</p>
            {err && <Alert>{err}</Alert>}
            <Button type="submit" className="w-full" loading={busy}>{t('Send feedback')}</Button>
          </form>
        )}
      </Modal>
    </>
  );
}

/** The owner's notice (Administration → Site settings), at the top of every page. */
export function NoticeBanner() {
  const c = useAppConfig();
  const pathname = usePathname();
  const [hidden, setHidden] = useState<string | null>(null);
  useEffect(() => { setHidden(sessionStorage.getItem('unret-notice-hidden')); }, []);
  const n = c?.notice;
  if (!n || hidden === n.text) return null;
  const close = () => { sessionStorage.setItem('unret-notice-hidden', n.text); setHidden(n.text); };
  return (
    <div role="status" data-testid="site-notice" className={cx('border-b px-4 py-2 text-sm', n.tone === 'warning' ? 'border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-100' : 'border-brand-200 bg-brand-50 text-brand-950 dark:border-brand-400/30 dark:bg-brand-400/10 dark:text-brand-100')}>
      <div className="mx-auto flex max-w-7xl items-start gap-3">
        <span aria-hidden>{n.tone === 'warning' ? '⚠️' : '📣'}</span>
        <p className="min-w-0 flex-1">{n.text}{n.link && pathname !== n.link && <> <a href={n.link} className="font-semibold underline">{n.link.startsWith('/') ? '→' : n.link}</a></>}</p>
        <button type="button" onClick={close} className="shrink-0 rounded px-1 font-semibold opacity-70 hover:opacity-100" aria-label="✕">✕</button>
      </div>
    </div>
  );
}
