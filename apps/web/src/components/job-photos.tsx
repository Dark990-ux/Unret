'use client';

import { useState } from 'react';
import { X } from 'lucide-react';
import { Alert, Button, Card, FileUpload, Input } from './ui-exports';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';

type Photo = { id: string; phase: 'before' | 'after'; url: string; createdAt: string };

/**
 * Job page: before/after photos. The professional adds them; both sides see them. The professional can ask to show
 * them on their profile; the customer allows or refuses (and can take it back).
 */
export function JobPhotosCard({ job, onUpdated }: { job: any; onUpdated: (j: any) => void }) {
  const { t } = useT();
  const isPro = job.viewerRole === 'professional';
  const isCustomer = job.viewerRole === 'customer';
  const photos: Photo[] = job.photos ?? [];
  const open = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(job.status);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<Photo | null>(null);
  const run = async (path: string, body: object = {}, method = 'POST') => {
    setBusy(true); setErr(null);
    try { onUpdated(await api(path, { method, body: method === 'DELETE' ? undefined : body })); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  if (!photos.length && !(isPro && open)) return null;
  const consent = job.portfolioConsent as null | 'requested' | 'granted' | 'refused';
  const name = job.professional.displayName;

  const column = (phase: 'before' | 'after') => {
    const list = photos.filter((p) => p.phase === phase);
    return (
      <div className="space-y-2">
        <div className="text-sm font-medium text-ink dark:text-white">{phase === 'before' ? t('Before') : t('After')}</div>
        <div className="grid grid-cols-3 gap-2">
          {list.map((p) => (
            <div key={p.id} className="group relative">
              <button type="button" onClick={() => setView(p)} className="block w-full overflow-hidden rounded-lg bg-surface-sunk dark:bg-white/5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt={phase === 'before' ? t('Before') : t('After')} className="aspect-square w-full object-cover" loading="lazy" />
              </button>
              {isPro && <button type="button" aria-label={t('Remove')} onClick={() => run(`/jobs/${job.id}/photos/${p.id}`, {}, 'DELETE')} className="absolute right-1 top-1 hidden rounded-full bg-black/60 px-1.5 text-xs text-white group-hover:block">✕</button>}
            </div>
          ))}
          {!list.length && <p className="col-span-3 text-xs text-ink-muted">{t('No photos yet.')}</p>}
        </div>
        {isPro && open && list.length < 10 && <FileUpload purpose="job" accept="image/jpeg,image/png,image/webp" label={phase === 'before' ? t('Add a "before" photo') : t('Add an "after" photo')} onUploaded={(f) => run(`/jobs/${job.id}/photos`, { fileKey: f.key, phase })} />}
      </div>
    );
  };

  return (
    <Card className="space-y-4 p-5 sm:p-6" data-testid="job-photos">
      <div>
        <h2 className="font-semibold text-ink dark:text-white">📷 {t('Before and after')}</h2>
        <p className="text-sm text-ink-muted">{isPro ? t('Photos of the work help if anything is unclear later, and with the customer\'s permission they can go on your profile.') : t('Photos of the work, added by the professional.')}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{column('before')}{column('after')}</div>

      {isPro && !consent && ['IN_PROGRESS', 'COMPLETED'].includes(job.status) && photos.some((p) => p.phase === 'after') && (
        <div className="space-y-2 rounded-xl bg-surface-sunk p-4 dark:bg-white/5">
          <div className="text-sm font-medium text-ink dark:text-white">{t('Show these on your profile?')}</div>
          <p className="text-xs text-ink-muted">{t('The customer is asked first. Only the photos and this title are shown, never their name or address.')}</p>
          <div className="flex flex-wrap gap-2">
            <Input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={80} placeholder={t('Title, e.g. New bathroom tiles')} className="max-w-sm" />
            <Button size="sm" loading={busy} disabled={caption.trim().length < 3} onClick={() => run(`/jobs/${job.id}/portfolio/request`, { caption })}>{t('Ask the customer')}</Button>
          </div>
        </div>
      )}
      {isPro && consent === 'requested' && <Alert tone="blue">{t('Waiting for the customer to allow the photos on your profile.')}</Alert>}
      {isPro && consent === 'granted' && <Alert tone="green">✓ {job.published ? t('The customer allowed it. The before/after photos are on your profile.') : t('The customer allowed it. The photos go on your profile when the job is completed.')}</Alert>}
      {isPro && consent === 'refused' && <p className="text-sm text-ink-muted">{t('The customer prefers to keep these photos private.')}</p>}

      {isCustomer && consent === 'requested' && (
        <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50 p-4 dark:border-brand-900 dark:bg-brand-950/40" data-testid="portfolio-consent">
          <div className="text-sm font-medium text-ink dark:text-white">{t('{name} would like to show these before/after photos on their profile, titled “{caption}”.', { name, caption: job.portfolioCaption })}</div>
          <p className="text-xs text-ink-soft dark:text-white/70">{t('Your name and address are never shown. You can change your mind later.')}</p>
          <div className="flex gap-2">
            <Button size="sm" loading={busy} onClick={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: true })}>{t('Allow')}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: false })}>{t('No, keep them private')}</Button>
          </div>
        </div>
      )}
      {isCustomer && consent === 'granted' && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-ink-muted">
          <span>✓ {t('You allowed these photos on {name}\'s profile.', { name })}</span>
          <Button size="sm" variant="ghost" loading={busy} onClick={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: false })}>{t('Take back')}</Button>
        </div>
      )}
      {err && <Alert>{err}</Alert>}

      {view && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4" onClick={() => setView(null)} onKeyDown={(e) => e.key === 'Escape' && setView(null)} role="dialog" aria-modal="true" aria-label={t('Photo')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={view.url} alt={t('Photo')} className="max-h-full max-w-full rounded-lg" />
          <button type="button" autoFocus onClick={() => setView(null)} aria-label={t('Close')} className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"><X className="h-5 w-5" /></button>
        </div>
      )}
    </Card>
  );
}

/** Public profile: a portfolio photo that has a "before" photo too; tap to switch. */
export function BeforeAfter({ after, before, title }: { after: string; before: string; title: string }) {
  const { t } = useT();
  const [showBefore, setShowBefore] = useState(false);
  return (
    <button type="button" onClick={() => setShowBefore(!showBefore)} className="relative block w-full" aria-label={showBefore ? t('Show after') : t('Show before')}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={showBefore ? before : after} alt={title} className="aspect-square w-full object-cover" loading="lazy" />
      <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-xs font-medium text-white">{showBefore ? t('Before') : t('After')} · {t('tap to compare')}</span>
    </button>
  );
}
