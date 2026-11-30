'use client';

import Link from 'next/link';
import { Rating } from './domain';
import { BookAgainButton, BookNowButton } from './booking';
import { Avatar, Button, Card } from './ui-exports';
import { date, money } from '@/lib/format';
import { useT } from '@/lib/i18n';

export type MyPro = {
  professionalId: string; name: string; avatarUrl: string | null; city: string | null; ratingAvg: number; ratingCount: number; saved: boolean; timesHired: number; acceptingRequests: boolean;
  lastJob: { id: string; title: string; categoryId: string; categoryName: string; at: string; priceMinor: number; currency: string } | null;
  service: { categoryId: string; name: string } | null;
  bookNow: { categoryId: string; priceMinor: number; currency: string; durationMinutes: number } | null;
};

/** A professional the customer hired or saved, with a one-tap way to book them again. */
export function MyProCard({ p }: { p: MyPro }) {
  const { t, intl } = useT();
  const price = p.bookNow ? ` – ${money(p.bookNow.priceMinor, p.bookNow.currency, intl)}` : '';
  return (
    <Card className="flex h-full flex-col gap-3 p-4" data-testid="my-pro">
      <Link href={`/pros/${p.professionalId}`} className="flex items-center gap-3">
        <Avatar name={p.name} url={p.avatarUrl} size={48} />
        <div className="min-w-0">
          <div className="truncate font-medium text-ink hover:text-brand-700 dark:text-white">{p.name} {p.saved && <span className="text-red-500" aria-label={t('Saved')}>♥</span>}</div>
          <Rating avg={p.ratingAvg} count={p.ratingCount} />
        </div>
      </Link>
      <p className="flex-1 text-sm text-ink-muted">
        {p.lastJob
          ? <>{p.timesHired > 1 ? t('Hired {n} times', { n: p.timesHired }) : t('Hired once')} · {t('last')}: <span className="text-ink-soft dark:text-white/70">{p.lastJob.title}</span>, {date(p.lastJob.at, intl)} ({money(p.lastJob.priceMinor, p.lastJob.currency, intl)})</>
          : <>{t('Saved')}{p.service ? ` · ${p.service.name}` : ''}</>}
      </p>
      {!p.acceptingRequests ? (
        <p className="text-xs text-amber-700 dark:text-amber-300">{t('Not taking new requests at the moment')}</p>
      ) : p.lastJob ? (
        <BookAgainButton jobId={p.lastJob.id} size="sm" className="w-full" variant={p.bookNow ? 'primary' : 'outline'} label={p.bookNow ? `${t('Book again')}${price}` : t('Request again')} />
      ) : p.bookNow && p.service ? (
        <BookNowButton size="sm" className="w-full" pro={{ id: p.professionalId, displayName: p.name, city: p.city }}
          service={{ categoryId: p.bookNow.categoryId, categoryName: p.service.name, description: null, indicativePriceMinor: p.bookNow.priceMinor, currency: p.bookNow.currency, durationMinutes: p.bookNow.durationMinutes }} />
      ) : (
        <Button size="sm" variant="outline" className="w-full" href={`/requests/new?category=${p.service?.categoryId ?? ''}&pro=${p.professionalId}`}>{t('Request a quote')}</Button>
      )}
    </Card>
  );
}
