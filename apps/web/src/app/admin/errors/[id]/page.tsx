'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { Alert, Button, Card, KeyValue, PageHeader, PageLoader, cx } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { api } from '@/lib/api';
import { dateTime, timeAgo } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { ERROR_STATUS, SOURCE } from '@/components/errors-ui';

export default function Page() {
  return <AdminShell><ErrorDetail /></AdminShell>;
}

function ErrorDetail() {
  const { id } = useParams<{ id: string }>();
  const { t, intl } = useT();
  const { data: g, loading, setData } = useApi<any>(`/admin/errors/${id}`);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (loading || !g) return <PageLoader />;
  const set = (status: string) => api(`/admin/errors/${id}`, { method: 'PATCH', body: { status } }).then(setData).catch((e) => setErr(e.message));
  const latest = g.events[0];
  return (
    <>
      <PageHeader title={`${g.name}: ${g.message}`.slice(0, 140)} back={{ href: '/admin/errors', label: t('Errors') }}
        subtitle={<span className="flex flex-wrap items-center gap-2"><span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', ERROR_STATUS[g.status]?.[1])}>{t(ERROR_STATUS[g.status]?.[0])}</span>{t(SOURCE[g.source]?.[0] ?? g.source)}{g.where ? ` · ${g.where}` : ''}</span>}
        actions={<div className="flex gap-2">
          {g.status !== 'RESOLVED' && <Button onClick={() => set('RESOLVED')}>✓ {t('Mark as fixed')}</Button>}
          {g.status === 'OPEN' && <Button variant="outline" onClick={() => set('IGNORED')}>{t('Ignore')}</Button>}
          {g.status !== 'OPEN' && <Button variant="outline" onClick={() => set('OPEN')}>{t('Open again')}</Button>}
        </div>} />
      {err && <div className="mb-4"><Alert>{err}</Alert></div>}
      {g.status === 'RESOLVED' && <div className="mb-4"><Alert tone="green">{t('Marked as fixed. If it happens again, it opens again and you get a notification.')}</Alert></div>}
      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="mb-2 font-semibold text-ink dark:text-white">{t('Latest occurrence')}</h2>
            {latest ? (
              <>
                <p className="mb-3 text-sm text-ink-soft dark:text-white/80">{latest.message}</p>
                <pre className="max-h-96 overflow-auto rounded-xl bg-surface-sunk p-3 text-xs leading-relaxed text-ink-soft dark:bg-black/30 dark:text-white/70" data-testid="stack">{latest.stack || t('No technical details were sent.')}</pre>
              </>
            ) : <p className="text-sm text-ink-muted">{t('Older occurrences were deleted after 30 days.')}</p>}
          </Card>
          <Card className="overflow-x-auto">
            <h2 className="p-5 pb-2 font-semibold text-ink dark:text-white">{t('Recent occurrences')}</h2>
            <table className="w-full min-w-[640px] text-sm">
              <thead><tr className="border-b border-surface-line text-left text-ink-muted dark:border-white/10">{['When', 'Person', 'Device', 'Page / screen', 'Version'].map((h) => <th key={h} className="px-4 py-2 font-medium">{t(h)}</th>)}</tr></thead>
              <tbody>
                {g.events.map((e: any) => (
                  <tr key={e.id} className="cursor-pointer border-b border-surface-line align-top last:border-0 hover:bg-surface-sunk/50 dark:border-white/10 dark:hover:bg-white/5" onClick={() => setOpen(open === e.id ? null : e.id)}>
                    <td className="whitespace-nowrap px-4 py-2 text-ink-muted">{dateTime(e.createdAt, intl)}</td>
                    <td className="px-4 py-2">{e.user ? <Link href={`/admin/users/${e.user.id}`} className="text-brand-700 hover:underline" onClick={(x) => x.stopPropagation()}>{e.user.name}</Link> : <span className="text-ink-muted">{t('not signed in')}</span>}</td>
                    <td className="max-w-[220px] truncate px-4 py-2 text-ink-muted" title={e.device ?? ''}>{e.platform ?? '—'}{e.device ? ` · ${e.device}` : ''}{e.status ? ` · ${e.method ?? ''} ${e.status}` : ''}</td>
                    <td className="max-w-[200px] truncate px-4 py-2 text-ink-muted">{e.where ?? '—'}{open === e.id && e.stack && <pre className="mt-2 whitespace-pre-wrap text-[11px]">{e.stack.slice(0, 1500)}</pre>}</td>
                    <td className="px-4 py-2 text-ink-muted">{e.release ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        </div>
        <Card className="h-fit space-y-3 p-5 text-sm">
          <h2 className="font-semibold text-ink dark:text-white">{t('Summary')}</h2>
          <KeyValue items={[
            [t('Times'), `${g.count}×`], [t('People affected'), g.people.length || '—'],
            [t('First seen'), dateTime(g.firstSeenAt, intl)], [t('Last seen'), timeAgo(g.lastSeenAt, intl)],
            [t('Version'), g.lastRelease ?? '—'], [t('Fixed'), g.resolvedAt ? dateTime(g.resolvedAt, intl) : '—'],
          ]} />
          <div className="text-xs text-ink-muted">{Object.entries(g.byPlatform).map(([k, n]) => `${k}: ${n}`).join(' · ')}</div>
          {g.people.length > 0 && (
            <div>
              <div className="mb-1 text-ink-muted">{t('People who hit it')}</div>
              <ul className="space-y-1">{g.people.slice(0, 8).map((p: any) => <li key={p.id}><Link href={`/admin/users/${p.id}`} className="text-brand-700 hover:underline">{p.name}</Link></li>)}</ul>
              <p className="mt-2 text-xs text-ink-muted">{t('Tip: after fixing it, you can send them a message from their user page.')}</p>
            </div>
          )}
        </Card>
      </div>
    </>
  );
}
