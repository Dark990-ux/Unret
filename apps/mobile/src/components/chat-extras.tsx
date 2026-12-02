import { Audio, AVPlaybackStatus } from 'expo-av';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useTheme } from './theme';
import { Avatar, Text } from './ui';
import { absUrl, api, upload } from '@/lib/api';
import { useT } from '@/lib/i18n';

/** The longest voice message, in seconds (the server caps it at the same value). */
export const VOICE_MAX_SECONDS = 300;
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Text with the search words marked, ignoring case and diacritics. */
export function Highlight({ text, query, color }: { text: string; query?: string; color?: string }) {
  const th = useTheme();
  const q = query?.trim();
  if (!q || q.length < 2) return <Text color={color}>{text}</Text>;
  const hay = fold(text), needle = fold(q);
  const parts: React.ReactNode[] = [];
  let from = 0;
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) {
    if (at > from) parts.push(text.slice(from, at));
    parts.push(<Text key={at} style={{ backgroundColor: th.sunSoft, color: th.onSun }}>{text.slice(at, at + needle.length)}</Text>);
    from = at + needle.length;
  }
  parts.push(text.slice(from));
  return <Text color={color}>{parts}</Text>;
}

export type Hit = { messageId: string; conversationId: string; mine: boolean; createdAt: string; snippet: string; counterpart: { name: string; avatarUrl?: string | null } };

/** Debounced search in all conversations, or in one with `conversationId`. */
export function useChatSearch(q: string, conversationId?: string) {
  const [results, setResults] = useState<Hit[] | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults(null); return; }
    let live = true;
    const timer = setTimeout(() => {
      api<{ results: Hit[] }>(conversationId ? `/conversations/${conversationId}/search` : '/conversations/search', { query: { q: term } })
        .then((r) => live && setResults(r.results)).catch(() => live && setResults([]));
    }, 300);
    return () => { live = false; clearTimeout(timer); };
  }, [q, conversationId]);
  return results;
}

export function SearchResults({ q, results, onPick, showWho = true }: { q: string; results: Hit[] | null; onPick: (h: Hit) => void; showWho?: boolean }) {
  const { t, intl } = useT();
  const th = useTheme();
  if (q.trim().length < 2) return null;
  if (!results) return <Text variant="small" style={{ padding: 12 }}>{t('Searching…')}</Text>;
  if (!results.length) return <Text variant="small" style={{ padding: 12 }}>{t('No messages found for “{q}”.', { q: q.trim() })}</Text>;
  return (
    <View>
      {results.map((h) => (
        <Pressable key={h.messageId} onPress={() => onPick(h)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: th.line }}>
          {showWho && <Avatar name={h.counterpart.name} url={absUrl(h.counterpart.avatarUrl)} size={36} />}
          <View style={{ flex: 1, gap: 2 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>{showWho ? h.counterpart.name : h.mine ? t('You') : t('Them')}</Text>
              <Text variant="small">{new Date(h.createdAt).toLocaleDateString(intl, { day: 'numeric', month: 'short' })}</Text>
            </View>
            <Text variant="small" numberOfLines={2}>{showWho && h.mine ? `${t('You')}: ` : ''}<Highlight text={h.snippet} query={q} color={th.soft} /></Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** Only one voice message plays at a time. */
let playing: Audio.Sound | null = null;

export function VoicePlayer({ url, durationSec, mine }: { url: string; durationSec?: number | null; mine?: boolean }) {
  const { t } = useT();
  const th = useTheme();
  const sound = useRef<Audio.Sound | null>(null);
  const [on, setOn] = useState(false);
  const [pos, setPos] = useState(0);
  const [width, setWidth] = useState(1);
  const total = durationSec || 0;
  useEffect(() => () => { sound.current?.unloadAsync().catch(() => undefined); }, []);
  const onStatus = (s: AVPlaybackStatus) => {
    if (!s.isLoaded) return;
    setPos(s.positionMillis / 1000);
    setOn(s.isPlaying);
    if (s.didJustFinish) { setOn(false); setPos(0); sound.current?.setPositionAsync(0).catch(() => undefined); }
  };
  const toggle = async () => {
    if (on) { await sound.current?.pauseAsync(); return; }
    if (playing && playing !== sound.current) await playing.pauseAsync().catch(() => undefined);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => undefined);
    if (!sound.current) {
      const { sound: s } = await Audio.Sound.createAsync({ uri: absUrl(url)! }, { shouldPlay: true, progressUpdateIntervalMillis: 250 }, onStatus);
      sound.current = s;
    } else await sound.current.playAsync();
    playing = sound.current;
  };
  const seek = async (x: number) => {
    if (!total) return;
    const to = Math.max(0, Math.min(total, (x / width) * total));
    setPos(to);
    await sound.current?.setPositionAsync(to * 1000).catch(() => undefined);
  };
  const fg = mine ? th.onBrand : th.brand;
  return (
    <View testID="voice-message" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 }}>
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={on ? t('Pause') : t('Play voice message')}
        style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? th.onBrand : th.brand }}>
        <Text style={{ color: mine ? th.brand : th.onBrand, fontSize: 14 }}>{on ? '❚❚' : '▶'}</Text>
      </Pressable>
      <Pressable style={{ flex: 1, height: 24, justifyContent: 'center' }} onLayout={(e) => setWidth(e.nativeEvent.layout.width || 1)} onPress={(e) => seek(e.nativeEvent.locationX)}
        accessibilityRole="adjustable" accessibilityLabel={t('Position')} accessibilityValue={{ min: 0, max: total, now: Math.round(pos), text: `${clock(pos)} / ${clock(total)}` }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: fg, opacity: 0.25 }} />
        <View style={{ position: 'absolute', left: 0, height: 4, borderRadius: 2, backgroundColor: fg, width: `${total ? Math.min(100, (pos / total) * 100) : 0}%` }} />
      </Pressable>
      <Text style={{ fontSize: 12, color: mine ? th.onBrand : th.muted, minWidth: 34, textAlign: 'right' }}>{clock(on || pos ? pos : total)}</Text>
    </View>
  );
}

/** Records from the microphone; uploads with `send()`. Stops by itself at the limit. */
export function useVoiceRecorder(onSend: (r: { key: string; seconds: number }) => Promise<void> | void) {
  const [state, setState] = useState<'idle' | 'recording' | 'sending'>('idle');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<Audio.Recording | null>(null);
  const sendRef = useRef(onSend);
  sendRef.current = onSend;

  const finish = useCallback(async (keep: boolean) => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    let secs = 0;
    try {
      const st = await r.stopAndUnloadAsync();
      secs = (st.durationMillis ?? 0) / 1000;
    } catch { /* already stopped */ }
    await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true }).catch(() => undefined);
    const uri = r.getURI();
    setSeconds(0);
    if (!keep || !uri || secs < 1) { setState('idle'); return; }
    setState('sending');
    try {
      const ext = Platform.OS === 'web' ? 'webm' : 'm4a';
      let file: { uri: string; name: string; mimeType: string; file?: Blob } = { uri, name: `voice.${ext}`, mimeType: 'audio/mp4' };
      if (Platform.OS === 'web') {
        const blob = await (await fetch(uri)).blob();
        file = { uri, name: `voice.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`, mimeType: blob.type || 'audio/webm', file: blob };
      }
      const up = await upload(file, 'voice');
      await sendRef.current({ key: up.key, seconds: Math.max(1, Math.min(VOICE_MAX_SECONDS, Math.round(secs))) });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setState('idle');
    }
  }, []);

  const start = useCallback(async () => {
    setError(null);
    const perm = await Audio.requestPermissionsAsync();
    if (!perm.granted) { setError('Microphone access is needed to record voice messages.'); return; }
    await playing?.pauseAsync().catch(() => undefined);
    await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
    // AAC in an .m4a file: small, and plays on every phone and browser.
    const { recording } = await Audio.Recording.createAsync({
      ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
      android: { ...Audio.RecordingOptionsPresets.HIGH_QUALITY.android, bitRate: 64000, sampleRate: 44100, numberOfChannels: 1 },
      ios: { ...Audio.RecordingOptionsPresets.HIGH_QUALITY.ios, bitRate: 64000, sampleRate: 44100, numberOfChannels: 1 },
    }, (s) => {
      const secs = (s.durationMillis ?? 0) / 1000;
      setSeconds(secs);
      if (secs >= VOICE_MAX_SECONDS) finish(true);
    }, 250);
    rec.current = recording;
    setSeconds(0);
    setState('recording');
  }, [finish]);

  // Leaving the chat stops the microphone without sending.
  useEffect(() => () => { rec.current?.stopAndUnloadAsync().catch(() => undefined); rec.current = null; }, []);

  return { state, seconds, error, start, send: () => finish(true), cancel: () => finish(false) };
}
