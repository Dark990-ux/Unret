'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AlertOctagon, Bug } from 'lucide-react';
import { ERROR_STATUS, SOURCE } from '@/components/errors-ui';
import { Card, Empty, Input, PageHeader, PageLoader, Select, Stat, cx } from '@/components/ui-exports';
import { AdminShell } from '@/components/shell';
import { timeAgo } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export default function Page() {
  return <AdminShell><ErrorList /></AdminShell>;
}

/** Errors from the server, the website and the app, grouped by kind (Administration → Errors). */
function ErrorList() {
  const { t, intl } = useT();
  const [f, setF] = useState({ status: 'OPEN', source: '', q: '' });
  const { data, loading } = useApi<any>('/admin/errors', { ...f, pageSize: 50 });
  return (
    <>
      <PageHeader title={t('Errors')} subtitle={t('Crashes and unexpected errors from the app, the website and the server, grouped by kind. New kinds of errors are sent to you as notifications.')} />
      {data?.stats && (
        <div className="mb-5 grid gap-3 sm:grid-cols-3" data-testid="error-stats">
          <Stat icon={<Bug className="h-4 w-4" />} label={t('To fix')} value={data.stats.open} />
          <Stat icon={<AlertOctagon className="h-4 w-4" />} label={t('Occurrences in 24 hours')} value={data.stats.last24h} />
          <Stat icon={<Bug className="h-4 w-4" />} label={t('New kinds today')} value={data.stats.newToday} />
        </div>
      )}
      <Card className="mb-4 grid gap-3 p-4 sm:grid-cols-3">
        <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label={t('Status')}>
          <option value="OPEN">{t('To fix')}</option><option value="RESOLVED">{t('Fixed')}</option><option value="IGNORED">{t('Ignored')}</option><option value="all">{t('All')}</option>
        </Select>
        <Select value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} aria-label={t('Where')}>
          <option value="">{t('App, website and server')}</option>{Object.entries(SOURCE).map(([k, [l]]) => <option key={k} value={k}>{t(l)}</option>)}
        </Select>
        <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder={t('Search message or page')} aria-label={t('Search')} />
      </Card>
      {loading && !data ? <PageLoader /> : !data?.items.length ? (
        <Empty title={f.status === 'OPEN' ? t('No errors to fix 🎉') : t('Nothing here')} text={f.status === 'OPEN' ? t('When something breaks for a user, it appears here.') : undefined} />
      ) : (
        <Card className="divide-y divide-surface-line dark:divide-white/10" data-testid="error-table">
          {data.items.map((g: any) => (
            <Link key={g.id} href={`/admin/errors/${g.id}`} className="flex items-start gap-3 p-4 hover:bg-surface-sunk/50 dark:hover:bg-white/5">
              <span className="mt-0.5 text-ink-muted" title={t(SOURCE[g.source]?.[0] ?? g.source)}>{SOURCE[g.source]?.[1]}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium text-ink dark:text-white"><span className="text-ink-muted">{g.name}:</span> {g.message}</div>
                <div className="mt-0.5 truncate text-xs text-ink-muted">{t(SOURCE[g.source]?.[0] ?? g.source)}{g.where ? ` · ${g.where}` : ''}{g.lastRelease ? ` · v${g.lastRelease}` : ''} · {t('first seen {when}', { when: timeAgo(g.firstSeenAt, intl) })}</div>
              </div>
              <div className="w-24 text-right"><div className="font-semibold tabular-nums text-ink dark:text-white">{g.count}×</div><div className="text-xs text-ink-muted">{g.last24h ? t('{n} today', { n: g.last24h }) : timeAgo(g.lastSeenAt, intl)}</div></div>
              <div className="hidden w-24 text-right text-xs text-ink-muted sm:block">{g.usersAffected ? t('{n} people', { n: g.usersAffected }) : '—'}</div>
              <span className={cx('rounded-full px-2 py-0.5 text-xs font-medium', ERROR_STATUS[g.status]?.[1])}>{t(ERROR_STATUS[g.status]?.[0] ?? g.status)}</span>
            </Link>
          ))}
        </Card>
      )}
    </>
  );
}
