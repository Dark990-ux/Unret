'use client';

import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ArrowLeft, Mic, Paperclip, Search, Send, Trash2, X } from 'lucide-react';
import { ChatSearchResults, Highlight, VoicePlayer, canRecordVoice, clock, useChatSearch, useVoiceRecorder, voiceFile, VOICE_MAX_SECONDS } from '@/components/chat-extras';
import { Alert, Button, Card, Container, Empty, PageLoader, StatusBadge, cx } from '@/components/ui-exports';
import { RequireAuth } from '@/components/shell';
import { ReportButton } from '@/components/report';
import { api, upload } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { emitRealtime, useRealtime } from '@/lib/realtime';
import { ChatContactNotice } from '@/components/contact-notice';
import { ConversationList } from '@/components/conversations';

export default function Page() {
  return <RequireAuth><Thread /></RequireAuth>;
}

function Thread() {
  const { id } = useParams<{ id: string }>();
  const { t, intl } = useT();
  const { me } = useAuth();
  const params = useSearchParams();
  // Opened from a search result: start at that message, with the search words marked.
  const startAt = params.get('m');
  const [mark, setMark] = useState(params.get('q') ?? '');
  const [focusId, setFocusId] = useState<string | null>(startAt);
  const { data, loading, setData } = useApi<{ conversation: any; messages: any[]; hasMore?: boolean; hasNewer?: boolean; otherLastReadAt?: string | null; contactsOpen?: boolean }>(`/conversations/${id}/messages`, startAt ? { around: startAt } : undefined);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const search = useChatSearch(searchOpen ? q : '', id);
  const [newer, setNewer] = useState(false);
  const [canVoice, setCanVoice] = useState(false);
  useEffect(() => setCanVoice(canRecordVoice()), []);
  const [typing, setTyping] = useState(false);
  const [older, setOlder] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastTypingSent = useRef(0);
  const keepBottom = useRef(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [justHidden, setJustHidden] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (focusId) return;
    if (keepBottom.current) bottom.current?.scrollIntoView({ block: 'end' });
    keepBottom.current = true;
  }, [data?.messages.length, typing, focusId]);
  // Scroll to the message picked in search and flash it.
  useEffect(() => {
    if (!focusId || !data?.messages.some((m) => m.id === focusId)) return;
    document.getElementById(`msg-${focusId}`)?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setFocusId(null), 2500);
    return () => clearTimeout(t);
  }, [focusId, data]);
  const jumpTo = async (messageId: string, words: string) => {
    setMark(words);
    if (data?.messages.some((m) => m.id === messageId)) { setFocusId(messageId); return; }
    try {
      const r = await api<any>(`/conversations/${id}/messages`, { query: { around: messageId } });
      keepBottom.current = false;
      setFocusId(messageId);
      setData((d) => (d ? { ...d, messages: r.messages, hasMore: r.hasMore, hasNewer: r.hasNewer } : d));
    } catch (e) { setErr((e as Error).message); }
  };
  const loadNewer = async () => {
    if (!data?.messages.length) return;
    setNewer(true);
    try {
      const r = await api<any>(`/conversations/${id}/messages`, { query: { after: data.messages[data.messages.length - 1].createdAt } });
      keepBottom.current = false;
      setData((d) => (d ? { ...d, hasNewer: r.hasNewer, messages: [...d.messages, ...r.messages.filter((m: any) => !d.messages.some((x) => x.id === m.id))] } : d));
    } catch (e) { setErr((e as Error).message); } finally { setNewer(false); }
  };
  /** Back to the latest messages (after looking at an older search result). */
  const toLatest = async () => {
    const r = await api<any>(`/conversations/${id}/messages`);
    setMark('');
    setFocusId(null);
    setData((d) => (d ? { ...d, messages: r.messages, hasMore: r.hasMore, hasNewer: false } : d));
  };
  useRealtime<any>('message', (m) => {
    if (m.conversationId !== id) return;
    // While looking at older messages (from search), new ones arrive when going back to the latest.
    setData((d) => (d && !d.hasNewer && !d.messages.some((x) => x.id === m.id) ? { ...d, messages: [...d.messages, m] } : d));
    if (!m.mine) { setTyping(false); api(`/conversations/${id}/read`, { method: 'POST' }).catch(() => undefined); }
  });
  // Back online after a break: load the messages that arrived meanwhile.
  useRealtime('resync', () => {
    const last = data?.messages[data.messages.length - 1];
    if (!data || data.hasNewer) return;
    api<any>(`/conversations/${id}/messages`, last ? { query: { after: last.createdAt } } : {})
      .then((r) => setData((d) => (d ? { ...d, messages: [...d.messages, ...r.messages.filter((m: any) => !d.messages.some((x) => x.id === m.id))] } : d)))
      .catch(() => undefined);
  });
  useRealtime<any>('read', (e) => { if (e.conversationId === id) setData((d) => (d ? { ...d, otherLastReadAt: e.readAt } : d)); });
  useRealtime<any>('typing', (e) => {
    if (e.conversationId !== id) return;
    setTyping(e.typing);
    clearTimeout(typingTimer.current);
    if (e.typing) typingTimer.current = setTimeout(() => setTyping(false), 6000);
  });
  const onType = (v: string) => {
    setText(v);
    const now = Date.now();
    if (v.trim() && now - lastTypingSent.current > 2500) { lastTypingSent.current = now; emitRealtime('typing', { conversationId: id, typing: true }); }
  };
  const loadOlder = async () => {
    if (!data?.messages.length) return;
    setOlder(true);
    try {
      const r = await api<any>(`/conversations/${id}/messages`, { query: { before: data.messages[0].createdAt } });
      keepBottom.current = false;
      setData((d) => (d ? { ...d, hasMore: r.hasMore, messages: [...r.messages.filter((m: any) => !d.messages.some((x) => x.id === m.id)), ...d.messages] } : d));
    } catch (e) { setErr((e as Error).message); } finally { setOlder(false); }
  };

  const send = async (attachmentKey?: string, voice?: { voiceKey: string; durationSec: number }) => {
    if (!text.trim() && !attachmentKey && !voice) return;
    setSending(true);
    setErr(null);
    try {
      if (data?.hasNewer) await toLatest();
      const m = await api(`/conversations/${id}/messages`, { body: voice ? { ...voice } : { body: text, attachmentKey } });
      if (!voice) setText('');
      setJustHidden(!!m.contactHidden);
      lastTypingSent.current = 0;
      emitRealtime('typing', { conversationId: id, typing: false });
      setData((d) => (d && !d.messages.some((x) => x.id === m.id) ? { ...d, messages: [...d.messages, { ...m, mine: true }] } : d));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  };

  const sendVoice = async (r: { blob: Blob; seconds: number } | null) => {
    if (!r) return;
    setSending(true);
    try {
      const up = await upload(voiceFile(r.blob), 'voice');
      await send(undefined, { voiceKey: up.key, durationSec: r.seconds });
    } catch (x) {
      setErr((x as Error).message);
      setSending(false);
    }
  };
  const voice = useVoiceRecorder(sendVoice);
  useEffect(() => { if (voice.error === 'mic') setErr(t('UNRET can’t use your microphone. Allow microphone access for this site in your browser, then try again.')); }, [voice.error, t]);

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const up = await upload(f, 'message');
      await send(up.key);
    } catch (x) {
      setErr((x as Error).message);
    }
  };

  const c = data?.conversation;
  const isCustomer = c && me && c.customer.id === me.id;
  const other = c ? (isCustomer ? c.professional.businessName ?? c.professional.user.name : c.customer.name) : '';
  const msgs: any[] = data?.messages ?? [];
  const seenAt = data?.otherLastReadAt ? new Date(data.otherLastReadAt).getTime() : 0;
  const lastMine = [...msgs].reverse().find((m) => m.mine && m.kind !== 'SYSTEM');
  const dayOf = (d: string) => new Date(d).toDateString();
  const dayLabel = (d: string) => {
    const x = new Date(d), today = new Date(), y = new Date(Date.now() - 864e5);
    if (x.toDateString() === today.toDateString()) return t('Today');
    if (x.toDateString() === y.toDateString()) return t('Yesterday');
    return x.toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', ...(x.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
  };

  return (
    <Container className="max-w-6xl">
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <div className="hidden lg:block"><ConversationList activeId={id} /></div>
        <Card className="flex h-[calc(100vh-10rem)] min-h-[480px] flex-col overflow-hidden">
          {loading ? <PageLoader /> : !c ? <Empty title={t('Conversation not found')} /> : (
            <>
              <div className="flex items-center gap-3 border-b border-surface-line px-4 py-3 dark:border-white/10">
                <Link href="/messages" className="rounded-lg p-1 lg:hidden" aria-label={t('Back')}><ArrowLeft className="h-5 w-5" /></Link>
                <div className="min-w-0 flex-1">
                  <h1 className="sr-only">{t('Conversation with {name}', { name: other })}</h1>
                  <div className="truncate font-semibold text-ink dark:text-white">{isCustomer ? <Link href={`/pros/${c.professional.id}`} className="hover:text-brand-700">{other}</Link> : other}</div>
                  {c.request && <div className="truncate text-xs text-ink-muted">{c.request.title}</div>}
                </div>
                <button type="button" onClick={() => { setSearchOpen((o) => !o); setQ(''); }} aria-expanded={searchOpen} aria-label={t('Search in this conversation')} className="rounded-lg p-2 text-ink-muted hover:bg-surface-sunk dark:hover:bg-white/5"><Search className="h-5 w-5" /></button>
                {c.job ? <Link href={`/jobs/${c.job.id}`}><StatusBadge status={c.job.status} /></Link> : c.request && <Link href={isCustomer ? `/requests/${c.request.id}` : `/pro/requests/${c.request.id}`} className="text-sm text-brand-700">{t('View request')}</Link>}
              </div>
              {searchOpen && (
                <div className="border-b border-surface-line dark:border-white/10">
                  <div className="relative p-3">
                    <Search className="pointer-events-none absolute left-6 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" aria-hidden />
                    <label htmlFor="thread-search" className="sr-only">{t('Search in this conversation')}</label>
                    <input id="thread-search" type="search" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search in this conversation…')} autoComplete="off"
                      onKeyDown={(e) => { if (e.key === 'Escape') setSearchOpen(false); }}
                      className="h-10 w-full rounded-xl border border-surface-line bg-white pl-9 pr-9 text-sm focus:border-brand-600 focus:outline-none dark:border-white/15 dark:bg-white/5 [&::-webkit-search-cancel-button]:hidden" />
                    <button type="button" onClick={() => setSearchOpen(false)} aria-label={t('Close search')} className="absolute right-5 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:text-ink dark:hover:text-white"><X className="h-4 w-4" /></button>
                  </div>
                  <div className="max-h-64 overflow-y-auto"><ChatSearchResults q={q} {...search} showWho={false} onPick={(h) => { jumpTo(h.messageId, q); setSearchOpen(false); }} /></div>
                </div>
              )}
              <div className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
                {data!.hasMore && <div className="text-center"><Button size="sm" variant="ghost" loading={older} onClick={loadOlder}>{t('Load earlier messages')}</Button></div>}
                {!msgs.length && <p className="py-10 text-center text-sm text-ink-muted">{t('Say hello to {name}. Messages are private between the two of you.', { name: other })}</p>}
                {msgs.map((m, i) => <Fragment key={m.id}>
                  {(i === 0 || dayOf(msgs[i - 1].createdAt) !== dayOf(m.createdAt)) && <div className="py-1 text-center text-[11px] font-medium uppercase tracking-wide text-ink-muted" data-testid="day-separator">{dayLabel(m.createdAt)}</div>}
                  {m.kind === 'SYSTEM' ? (
                  <div id={`msg-${m.id}`} className="text-center text-xs text-ink-muted"><span className={cx('rounded-full bg-surface-sunk px-3 py-1 dark:bg-white/5', focusId === m.id && 'ring-2 ring-amber-400')}><Highlight text={m.body} query={mark} /></span></div>
                ) : (
                  <div id={`msg-${m.id}`} className={cx('flex', m.mine ? 'justify-end' : 'justify-start')}>
                    <div className={cx('group max-w-[80%] rounded-2xl px-3.5 py-2 text-sm transition-shadow', m.mine ? 'rounded-br-md bg-brand-700 text-white' : 'rounded-bl-md bg-surface-sunk text-ink dark:bg-white/10 dark:text-white', focusId === m.id && 'ring-4 ring-amber-400/70')}>
                      {m.kind === 'VOICE' && m.attachmentUrl ? <VoicePlayer url={m.attachmentUrl} durationSec={m.durationSec} mine={m.mine} /> : m.attachmentUrl && (m.attachmentMime === 'application/pdf'
                        ? <a href={m.attachmentUrl} target="_blank" rel="noreferrer" className="mb-1 block underline">📄 {m.attachmentName}</a>
                        // eslint-disable-next-line @next/next/no-img-element
                        : <a href={m.attachmentUrl} target="_blank" rel="noreferrer"><img src={m.attachmentUrl} alt="" className="mb-1 max-h-60 rounded-lg" /></a>)}
                      {m.body && <p className="whitespace-pre-wrap break-words"><Highlight text={m.body} query={mark} /></p>}
                      <div className={cx('mt-0.5 flex items-center gap-2 text-[10px]', m.mine ? 'text-white/70' : 'text-ink-muted')}>
                        {new Date(m.createdAt).toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' })}
                        {m.mine && <span aria-label={new Date(m.createdAt).getTime() <= seenAt ? t('Seen') : t('Sent')} title={new Date(m.createdAt).getTime() <= seenAt ? t('Seen') : t('Sent')}>{new Date(m.createdAt).getTime() <= seenAt ? '✓✓' : '✓'}</span>}
                        {!m.mine && <span className="opacity-0 group-hover:opacity-100"><ReportButton targetType="MESSAGE" targetId={m.id} small /></span>}
                      </div>
                    </div>
                  </div>
                )}
                  {m === lastMine && new Date(m.createdAt).getTime() <= seenAt && <div className="-mt-2 text-right text-[11px] text-ink-muted" data-testid="seen">{t('Seen')}</div>}
                </Fragment>)}
                {data!.hasNewer && <div className="flex justify-center gap-2"><Button size="sm" variant="ghost" loading={newer} onClick={loadNewer}>{t('Load later messages')}</Button><Button size="sm" variant="secondary" onClick={toLatest}>{t('Go to latest')}</Button></div>}
                {typing && <div className="flex justify-start" data-testid="typing"><div className="rounded-2xl rounded-bl-md bg-surface-sunk px-3.5 py-2 text-sm text-ink-muted dark:bg-white/10">{t('{name} is typing…', { name: other })}</div></div>}
                <div ref={bottom} />
              </div>
              {err && <div className="px-4"><Alert>{err}</Alert></div>}
              <ChatContactNotice typed={text} open={!!data.contactsOpen} messages={data.messages} justHidden={justHidden} />
              {voice.state === 'recording' ? (
                <div className="flex items-center gap-3 border-t border-surface-line p-3 dark:border-white/10" data-testid="voice-recording">
                  <button type="button" onClick={() => voice.cancel()} className="rounded-lg p-2 text-ink-muted hover:bg-surface-sunk hover:text-red-600 dark:hover:bg-white/5" aria-label={t('Delete recording')}><Trash2 className="h-5 w-5" /></button>
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-600" aria-hidden />
                  <span className="text-sm tabular-nums text-ink dark:text-white" role="timer" aria-live="off">{clock(voice.seconds)}</span>
                  <span className="flex-1 truncate text-sm text-ink-muted">{voice.seconds > VOICE_MAX_SECONDS - 30 ? t('Stops by itself at {m} minutes', { m: VOICE_MAX_SECONDS / 60 }) : t('Recording…')}</span>
                  <Button type="button" onClick={async () => sendVoice(await voice.stop())} aria-label={t('Send voice message')}><Send className="h-4 w-4" /></Button>
                </div>
              ) : (
              <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex items-end gap-2 border-t border-surface-line p-3 dark:border-white/10">
                <button type="button" onClick={() => fileRef.current?.click()} className="rounded-lg p-2 text-ink-muted hover:bg-surface-sunk dark:hover:bg-white/5" aria-label={t('Attach file')}><Paperclip className="h-5 w-5" /></button>
                <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" onChange={onFile} tabIndex={-1} aria-label={t('Attach file')} />
                <label className="sr-only" htmlFor="msg">{t('Message')}</label>
                <textarea id="msg" value={text} onChange={(e) => onType(e.target.value)} rows={1} placeholder={t('Write a message…')}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }}
                  className="max-h-32 min-h-[40px] flex-1 resize-none rounded-xl border border-surface-line bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none dark:border-white/15 dark:bg-white/5" />
                {!text.trim() && canVoice
                  ? <Button type="button" loading={sending} onClick={() => voice.start()} aria-label={t('Record a voice message')} title={t('Record a voice message')}><Mic className="h-4 w-4" /></Button>
                  : <Button type="submit" loading={sending} disabled={!text.trim()} aria-label={t('Send')}><Send className="h-4 w-4" /></Button>}
              </form>
              )}
            </>
          )}
        </Card>
      </div>
    </Container>
  );
}
