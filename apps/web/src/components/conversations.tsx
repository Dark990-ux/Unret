'use client';

import Link from 'next/link';
import { useState } from 'react';
import { MessagesSquare, Search, X } from 'lucide-react';
import { ChatSearchResults, useChatSearch } from './chat-extras';
import { Avatar, Badge, Card, Empty, PageLoader } from './ui';
import { timeAgo } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useRealtime } from '@/lib/realtime';

export function ConversationList({ activeId }: { activeId?: string }) {
  const { t, intl } = useT();
  const { data, loading, reload } = useApi<any[]>('/conversations');
  const [q, setQ] = useState('');
  const search = useChatSearch(q);
  useRealtime('message', () => reload());
  useRealtime('resync', () => reload());
  if (loading) return <PageLoader />;
  if (!data?.length) return <Empty icon={<MessagesSquare className="h-8 w-8" />} title={t('No conversations yet')} text={t('Conversations with professionals and customers appear here.')} />;
  const searching = q.trim().length >= 2;
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const byName = searching ? data.filter((c) => fold(`${c.counterpart.name} ${c.request?.title ?? ''}`).includes(fold(q.trim()))) : data;
  const preview = (m: any) => m.kind === 'VOICE' ? `🎤 ${t('Voice message')}` : m.body || t('Attachment');
  return (
    <Card className="divide-y divide-surface-line overflow-hidden dark:divide-white/10">
      <div className="relative p-3">
        <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
        <label htmlFor="chat-search" className="sr-only">{t('Search messages')}</label>
        <input id="chat-search" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search people and messages…')} autoComplete="off"
          className="h-10 w-full rounded-xl border border-surface-line bg-white pl-9 pr-9 text-sm focus:border-brand-600 focus:outline-none dark:border-white/15 dark:bg-white/5 [&::-webkit-search-cancel-button]:hidden" />
        {q && <button type="button" onClick={() => setQ('')} aria-label={t('Clear search')} className="absolute right-5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink dark:hover:text-white"><X className="h-4 w-4" /></button>}
      </div>
      {searching && <div className="bg-surface-sunk/50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:bg-white/5">{t('Conversations')}</div>}
      {searching && !byName.length && <p className="p-4 text-sm text-ink-muted">{t('No conversations with that name.')}</p>}
      {byName.map((c) => (
        <Link key={c.id} href={`/messages/${c.id}`} className={`flex gap-3 p-4 hover:bg-surface-sunk/60 dark:hover:bg-white/5 ${activeId === c.id ? 'bg-brand-50/60 dark:bg-brand-900/20' : ''}`}>
          <Avatar name={c.counterpart.name} url={c.counterpart.avatarUrl} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium text-ink dark:text-white">{c.counterpart.name}</span>
              <span className="shrink-0 text-xs text-ink-muted">{timeAgo(c.lastMessageAt, intl)}</span>
            </div>
            {c.request && <div className="truncate text-xs text-brand-700 dark:text-brand-300">{c.request.title}</div>}
            <div className="flex items-center justify-between gap-2">
              <span className={`truncate text-sm ${c.unread ? 'font-medium text-ink dark:text-white' : 'text-ink-muted'}`}>{c.lastMessage ? `${c.lastMessage.mine ? t('You') + ': ' : ''}${preview(c.lastMessage)}` : t('No messages yet')}</span>
              {c.unread > 0 && <Badge tone="green">{c.unread}</Badge>}
            </div>
          </div>
        </Link>
      ))}
      {searching && <>
        <div className="bg-surface-sunk/50 px-4 py-1.5 text-xs font-semibold uppercase tracking-wide text-ink-muted dark:bg-white/5">{t('Messages')}</div>
        <ChatSearchResults q={q} {...search} />
      </>}
    </Card>
  );
}

