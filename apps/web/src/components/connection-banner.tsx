'use client';

import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, CloudOff, RefreshCw, WifiOff } from 'lucide-react';
import { probe, retryNow, useConnection } from '@/lib/connection';
import { useT } from '@/lib/i18n';

/**
 * A strip at the bottom of every page while UNRET can't be reached, with "Try again". It also retries by itself
 * (sooner at first, then every 30 seconds) and says "Back online" for a moment when it works again.
 */
export function ConnectionBanner() {
  const { t } = useT();
  const c = useConnection();
  const [back, setBack] = useState(false);
  const [busy, setBusy] = useState(false);
  const prev = useRef(c);

  // Shows the offline page (public/offline.html) when a page is opened without a connection. Production only:
  // in development a service worker would get in the way of reloading.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  useEffect(() => {
    if (prev.current !== 'online' && c === 'online') {
      setBack(true);
      const tm = setTimeout(() => setBack(false), 3000);
      prev.current = c;
      return () => clearTimeout(tm);
    }
    prev.current = c;
  }, [c]);

  // Automatic retries while the connection is down: 5 s, 10 s, 20 s, then every 30 s.
  useEffect(() => {
    if (c === 'online') return;
    let delay = 5000;
    let tm: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (await probe()) return;
      delay = Math.min(delay * 2, 30000);
      tm = setTimeout(tick, delay);
    };
    tm = setTimeout(tick, delay);
    return () => clearTimeout(tm);
  }, [c]);

  const retry = async () => {
    setBusy(true);
    try { if (await probe()) retryNow(); } finally { setBusy(false); }
  };

  if (c === 'online' && !back) return null;
  const offline = c === 'offline';
  return (
    <div role="status" aria-live="polite" data-testid="connection-banner"
      className="fixed inset-x-0 bottom-4 z-50 flex justify-center px-4 print:hidden">
      {c === 'online' ? (
        <div className="flex items-center gap-2 rounded-full bg-emerald-700 px-4 py-2 text-sm font-medium text-white shadow-lg">
          <CheckCircle2 className="h-4 w-4" aria-hidden />{t('Back online')}
        </div>
      ) : (
        <div className="flex max-w-xl items-center gap-3 rounded-2xl bg-ink px-4 py-2.5 text-sm text-white shadow-lg dark:bg-[#2a2c4d]">
          {offline ? <WifiOff className="h-4 w-4 shrink-0" aria-hidden /> : <CloudOff className="h-4 w-4 shrink-0" aria-hidden />}
          <span className="flex-1">{offline ? t('You’re offline. Changes you make now won’t be saved.') : t('UNRET can’t be reached right now. We’re trying again.')}</span>
          <button type="button" onClick={retry} disabled={busy} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 font-medium hover:bg-white/25 disabled:opacity-60">
            <RefreshCw className={busy ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden />{t('Try again')}
          </button>
        </div>
      )}
    </div>
  );
}
