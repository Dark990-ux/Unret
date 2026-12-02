'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { Avatar, cx } from './ui';
import { api } from '@/lib/api';
import { useT } from '@/lib/i18n';

/** The longest voice message, in seconds (the server caps it at the same value). */
export const VOICE_MAX_SECONDS = 300;

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Shows `text` with every match of `query` marked, ignoring case and diacritics (like the search itself). */
export function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim();
  if (!q || q.length < 2) return <>{text}</>;
  const hay = fold(text), needle = fold(q);
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(<mark key={at} className="rounded bg-amber-200 px-0.5 text-ink dark:bg-amber-400/40 dark:text-white">{text.slice(at, at + needle.length)}</mark>);
    from = at + needle.length;
  }
  parts.push(text.slice(from));
  return <>{parts}</>;
}

type Hit = { messageId: string; conversationId: string; kind: string; mine: boolean; createdAt: string; snippet: string; counterpart: { name: string; avatarUrl?: string | null }; request?: { title: string } | null };

/** Debounced search in all conversations (or one, with `conversationId`). */
export function useChatSearch(q: string, conversationId?: string) {
  const [results, setResults] = useState<Hit[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults(null); return; }
    let live = true;
    setBusy(true);
    const timer = setTimeout(() => {
      api<{ results: Hit[] }>(conversationId ? `/conversations/${conversationId}/search` : '/conversations/search', { query: { q: term } })
        .then((r) => live && setResults(r.results))
        .catch(() => live && setResults([]))
        .finally(() => live && setBusy(false));
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [q, conversationId]);
  return { results, busy };
}

/** Search results; each opens the conversation at that message. */
export function ChatSearchResults({ q, results, busy, onPick, showWho = true }: { q: string; results: Hit[] | null; busy: boolean; onPick?: (h: Hit) => void; showWho?: boolean }) {
  const { t, intl } = useT();
  if (q.trim().length < 2) return null;
  if (!results) return <p className="p-4 text-sm text-ink-muted" role="status">{t('Searching…')}</p>;
  if (!results.length) return <p className="p-4 text-sm text-ink-muted" role="status">{busy ? t('Searching…') : t('No messages found for “{q}”.', { q: q.trim() })}</p>;
  return (
    <ul className="divide-y divide-surface-line dark:divide-white/10" aria-label={t('Search results')} data-testid="chat-search-results">
      {results.map((h) => {
        const body = (
          <>
            {showWho && <Avatar name={h.counterpart.name} url={h.counterpart.avatarUrl} size={36} />}
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2">
                <span className="truncate text-sm font-medium text-ink dark:text-white">{showWho ? h.counterpart.name : h.mine ? t('You') : t('Them')}</span>
                <span className="shrink-0 text-xs text-ink-muted">{new Date(h.createdAt).toLocaleDateString(intl, { day: 'numeric', month: 'short', year: new Date(h.createdAt).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined })}</span>
              </div>
              <p className="line-clamp-2 text-sm text-ink-soft dark:text-white/75">{showWho && h.mine && <span className="text-ink-muted">{t('You')}: </span>}<Highlight text={h.snippet} query={q} /></p>
            </div>
          </>
        );
        return (
          <li key={h.messageId}>
            {onPick
              ? <button type="button" onClick={() => onPick(h)} className="flex w-full gap-3 px-4 py-3 text-left hover:bg-surface-sunk/60 dark:hover:bg-white/5">{body}</button>
              : <Link href={`/messages/${h.conversationId}?m=${h.messageId}&q=${encodeURIComponent(q.trim())}`} className="flex gap-3 px-4 py-3 hover:bg-surface-sunk/60 dark:hover:bg-white/5">{body}</Link>}
          </li>
        );
      })}
    </ul>
  );
}

/** A voice message: play/pause, a bar you can click to jump, and the time. */
export function VoicePlayer({ url, durationSec, mine }: { url: string; durationSec?: number | null; mine?: boolean }) {
  const { t } = useT();
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const total = durationSec || 0;
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) {
      // Only one voice message plays at a time.
      document.querySelectorAll<HTMLAudioElement>('audio[data-voice]').forEach((o) => o !== a && o.pause());
      a.play().catch(() => undefined);
    } else a.pause();
  };
  const seek = (e: React.MouseEvent<HTMLDivElement> | React.KeyboardEvent<HTMLDivElement>) => {
    const a = ref.current;
    if (!a || !total) return;
    let to: number;
    if ('key' in e) {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      to = a.currentTime + (e.key === 'ArrowRight' ? 5 : -5);
    } else {
      const r = e.currentTarget.getBoundingClientRect();
      to = ((e.clientX - r.left) / r.width) * total;
    }
    a.currentTime = Math.max(0, Math.min(total, to));
  };
  const pct = total ? Math.min(100, (pos / total) * 100) : 0;
  return (
    <div className="flex min-w-[210px] items-center gap-2.5 py-0.5" data-testid="voice-message">
      <audio ref={ref} src={url} preload="none" data-voice onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setPos(0); }} onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} />
      <button type="button" onClick={toggle} aria-label={playing ? t('Pause') : t('Play voice message')}
        className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded-full', mine ? 'bg-white text-brand-700' : 'bg-brand-700 text-white dark:bg-brand-500')}>
        {playing ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
      </button>
      <div role="slider" tabIndex={0} aria-label={t('Position')} aria-valuemin={0} aria-valuemax={total} aria-valuenow={Math.round(pos)} aria-valuetext={`${clock(pos)} / ${clock(total)}`}
        onClick={seek} onKeyDown={seek} className="relative h-6 flex-1 cursor-pointer">
        <div className={cx('absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full', mine ? 'bg-white/30' : 'bg-ink/15 dark:bg-white/20')} />
        <div className={cx('absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full', mine ? 'bg-white' : 'bg-brand-700 dark:bg-brand-300')} style={{ width: `${pct}%` }} />
      </div>
      <span className={cx('w-9 shrink-0 text-right text-xs tabular-nums', mine ? 'text-white/80' : 'text-ink-muted')}>{clock(playing || pos ? pos : total)}</span>
    </div>
  );
}

/** The best format this browser can record that phones can also play (MP4/AAC first, then WebM/Opus). */
function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

export const canRecordVoice = () => typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** Records from the microphone. `stop()` resolves with the recording; recording ends by itself at the time limit. */
export function useVoiceRecorder(onLimit: (r: { blob: Blob; seconds: number }) => void) {
  const [state, setState] = useState<'idle' | 'recording'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; started: number; tick: ReturnType<typeof setInterval>; done?: (r: { blob: Blob; seconds: number } | null) => void; cancelled?: boolean } | null>(null);
  const limitRef = useRef(onLimit);
  limitRef.current = onLimit;

  const finish = useCallback((cancel: boolean) => new Promise<{ blob: Blob; seconds: number } | null>((resolve) => {
    const r = rec.current;
    if (!r) return resolve(null);
    r.cancelled = cancel;
    r.done = resolve;
    if (r.mr.state !== 'inactive') r.mr.stop(); else resolve(null);
  }), []);

  const start = useCallback(async () => {
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setError('mic');
      return;
    }
    const mime = pickMime();
    const mr = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32000 } : undefined);
    const chunks: Blob[] = [];
    const started = Date.now();
    const tick = setInterval(() => {
      const s = (Date.now() - started) / 1000;
      setSeconds(s);
      if (s >= VOICE_MAX_SECONDS && rec.current?.mr.state === 'recording') {
        finish(false).then((r) => r && limitRef.current(r));
      }
    }, 250);
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = () => {
      const cur = rec.current;
      clearInterval(tick);
      stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      setState('idle');
      setSeconds(0);
      const secs = Math.min(VOICE_MAX_SECONDS, (Date.now() - started) / 1000);
      const out = cur?.cancelled || secs < 1 || !chunks.length ? null : { blob: new Blob(chunks, { type: (mr.mimeType || mime || 'audio/webm').split(';')[0] }), seconds: Math.max(1, Math.round(secs)) };
      cur?.done?.(out);
    };
    rec.current = { mr, stream, chunks, started, tick };
    mr.start(1000);
    setSeconds(0);
    setState('recording');
  }, [finish]);

  // Leaving the page stops the microphone.
  useEffect(() => () => { const r = rec.current; if (r) { r.cancelled = true; if (r.mr.state !== 'inactive') r.mr.stop(); } }, []);

  return { state, seconds, error, start, stop: () => finish(false), cancel: () => finish(true) };
}

/** File name for an uploaded recording, from its type. */
export const voiceFile = (blob: Blob) => new File([blob], `voice.${blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm'}`, { type: blob.type || 'audio/webm' });
