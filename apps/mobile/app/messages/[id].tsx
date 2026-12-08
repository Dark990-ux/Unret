import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Image, KeyboardAvoidingView, Linking, Platform, Pressable, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useUploader } from '@/components/domain';
import { useTheme } from '@/components/theme';
import { Alert, Button, Loader, Text } from '@/components/ui';
import { absUrl, api } from '@/lib/api';
import { Highlight, SearchResults, VOICE_MAX_SECONDS, VoicePlayer, clock, useChatSearch, useVoiceRecorder } from '@/components/chat-extras';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { CONTACT_PLACEHOLDER, hasContacts } from '@unret/shared';
import { emitRealtime, signal, useRealtime } from '@/lib/realtime';

export default function Thread() {
  const { id, m: startAt, q: startQ } = useLocalSearchParams<{ id: string; m?: string; q?: string }>();
  const { t, intl } = useT();
  const th = useTheme();
  const { me } = useAuth();
  // Opened from a search result: start at that message, with the search words marked.
  const { data, loading, setData } = useApi<{ conversation: any; messages: any[]; hasMore?: boolean; hasNewer?: boolean; otherLastReadAt?: string | null; contactsOpen?: boolean }>(`/conversations/${id}/messages`, startAt ? { around: startAt } : undefined);
  const [mark, setMark] = useState(startQ ?? '');
  const [focusId, setFocusId] = useState<string | null>(startAt ?? null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [q, setQ] = useState('');
  const results = useChatSearch(searchOpen ? q : '', id);
  const [newer, setNewer] = useState(false);
  const [justHidden, setJustHidden] = useState(false);
  const [typing, setTyping] = useState(false);
  const [older, setOlder] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout>>();
  const lastTypingSent = useRef(0);
  const keepBottom = useRef(true);
  useEffect(() => { if (data) signal('unread'); }, [!!data]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const list = useRef<FlatList>(null);
  const up = useUploader('message');

  useRealtime<any>('message', (m) => {
    if (m.conversationId !== id) return;
    setData((d) => (d && !d.hasNewer && !d.messages.some((x) => x.id === m.id) ? { ...d, messages: [...d.messages, m] } : d));
    if (!m.mine) { setTyping(false); api(`/conversations/${id}/read`, { method: 'POST' }).then(() => signal('unread')).catch(() => undefined); }
  });
  // Back online or back from the background: load the messages that arrived meanwhile.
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
  useEffect(() => {
    if (focusId) return;
    if (keepBottom.current) setTimeout(() => list.current?.scrollToEnd({ animated: false }), 50);
    keepBottom.current = true;
  }, [data?.messages.length, typing, focusId]);
  // Scroll to the message picked in search and mark it for a moment.
  useEffect(() => {
    const i = focusId ? data?.messages.findIndex((x) => x.id === focusId) ?? -1 : -1;
    if (i < 0) return;
    setTimeout(() => list.current?.scrollToIndex({ index: i, viewPosition: 0.5, animated: false }), 80);
    const tm = setTimeout(() => setFocusId(null), 2500);
    return () => clearTimeout(tm);
  }, [focusId, data]);
  const jumpTo = async (messageId: string, words: string) => {
    setMark(words);
    setSearchOpen(false);
    if (data?.messages.some((x) => x.id === messageId)) { setFocusId(messageId); return; }
    try {
      const r = await api<any>(`/conversations/${id}/messages`, { query: { around: messageId } });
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
      setData((d) => (d ? { ...d, hasNewer: r.hasNewer, messages: [...d.messages, ...r.messages.filter((x: any) => !d.messages.some((y) => y.id === x.id))] } : d));
    } catch (e) { setErr((e as Error).message); } finally { setNewer(false); }
  };
  const toLatest = async () => {
    const r = await api<any>(`/conversations/${id}/messages`);
    setMark(''); setFocusId(null);
    setData((d) => (d ? { ...d, messages: r.messages, hasMore: r.hasMore, hasNewer: false } : d));
  };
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
    setSending(true); setErr(null);
    try {
      if (data?.hasNewer) await toLatest();
      const m = await api(`/conversations/${id}/messages`, { body: voice ?? { body: text.trim(), attachmentKey } });
      if (!voice) setText('');
      setJustHidden(!!m.contactHidden);
      lastTypingSent.current = 0;
      emitRealtime('typing', { conversationId: id, typing: false });
      setData((d) => (d && !d.messages.some((x) => x.id === m.id) ? { ...d, messages: [...d.messages, { ...m, mine: true }] } : d));
    } catch (e) { setErr((e as Error).message); } finally { setSending(false); }
  };

  const voice = useVoiceRecorder((r) => send(undefined, { voiceKey: r.key, durationSec: r.seconds }));

  if (loading || !data) return <Loader />;
  const c = data.conversation;
  const isCustomer = c.customer.id === me?.id;
  const other = isCustomer ? c.professional.businessName ?? c.professional.user.name : c.customer.name;
  const msgs: any[] = data.messages;
  const seenAt = data.otherLastReadAt ? new Date(data.otherLastReadAt).getTime() : 0;
  const lastMine = [...msgs].reverse().find((m) => m.mine && m.kind !== 'SYSTEM');
  const dayOf = (d: string) => new Date(d).toDateString();
  const dayLabel = (d: string) => {
    const x = new Date(d), today = new Date(), y = new Date(Date.now() - 864e5);
    if (x.toDateString() === today.toDateString()) return t('Today');
    if (x.toDateString() === y.toDateString()) return t('Yesterday');
    return x.toLocaleDateString(intl, { weekday: 'long', day: 'numeric', month: 'long', ...(x.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
  };
  const time = (d: string) => new Date(d).toLocaleTimeString(intl, { hour: '2-digit', minute: '2-digit' });

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: th.bg }}>
      <Stack.Screen options={{ title: other, headerRight: () => <Pressable onPress={() => { setSearchOpen((o) => !o); setQ(''); }} accessibilityRole="button" accessibilityLabel={t('Search in this conversation')} hitSlop={10} style={{ paddingHorizontal: 8 }}><Text style={{ fontSize: 18 }}>🔍</Text></Pressable> }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        {(c.request || c.job) && (
          <Pressable onPress={() => router.push(c.job ? `/jobs/${c.job.id}` : isCustomer ? `/requests/${c.request.id}` : `/pro/requests/${c.request.id}`)}
            style={{ padding: 10, backgroundColor: th.card, borderBottomWidth: 1, borderColor: th.line }} accessibilityRole="link">
            <Text variant="small" numberOfLines={1}>📋 {c.request?.title}{c.job ? ` · ${t('Go to job')}` : ` · ${t('View request')}`}</Text>
          </Pressable>
        )}
        {searchOpen && (
          <View style={{ backgroundColor: th.card, borderBottomWidth: 1, borderColor: th.line, maxHeight: 300 }}>
            <TextInput value={q} onChangeText={setQ} autoFocus placeholder={t('Search in this conversation…')} placeholderTextColor={th.muted} accessibilityLabel={t('Search in this conversation')} returnKeyType="search"
              style={{ margin: 10, borderWidth: 1, borderColor: th.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, color: th.text, fontSize: 15 }} />
            <FlatList data={[0]} keyExtractor={() => 'r'} keyboardShouldPersistTaps="handled" renderItem={() => <SearchResults q={q} results={results} showWho={false} onPick={(h) => jumpTo(h.messageId, q)} />} />
          </View>
        )}
        <FlatList ref={list} onScrollToIndexFailed={(e) => setTimeout(() => list.current?.scrollToIndex({ index: e.index, viewPosition: 0.5, animated: false }), 200)} data={msgs} keyExtractor={(m) => m.id} contentContainerStyle={{ padding: 12, gap: 8, flexGrow: 1 }}
          ListHeaderComponent={data.hasMore ? <Button small variant="ghost" title={t('Load earlier messages')} loading={older} onPress={loadOlder} /> : null}
          ListEmptyComponent={<Text variant="small" style={{ textAlign: 'center', paddingVertical: 40 }}>{t('Say hello to {name}. Messages are private between the two of you.', { name: other })}</Text>}
          ListFooterComponent={data.hasNewer ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>
              <Button small variant="ghost" title={t('Load later messages')} loading={newer} onPress={loadNewer} />
              <Button small variant="soft" title={t('Go to latest')} onPress={toLatest} />
            </View>
          ) : typing ? (
            <View testID="typing" style={{ alignSelf: 'flex-start', backgroundColor: th.card, borderRadius: 16, borderBottomLeftRadius: 4, paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: th.line }}>
              <Text variant="small">{t('{name} is typing…', { name: other })}</Text>
            </View>
          ) : null}
          renderItem={({ item: m, index: i }) => <View style={{ gap: 6 }}>
            {(i === 0 || dayOf(msgs[i - 1].createdAt) !== dayOf(m.createdAt)) && <Text variant="small" style={{ textAlign: 'center', fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, paddingTop: 4 }}>{dayLabel(m.createdAt)}</Text>}
            {m.kind === 'SYSTEM' ? (
            <Text variant="small" style={{ textAlign: 'center', paddingVertical: 4 }}><Highlight text={m.body} query={mark} color={th.muted} /></Text>
          ) : (
            <View style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: m.mine ? th.brand : th.card, borderRadius: 16, borderBottomRightRadius: m.mine ? 4 : 16, borderBottomLeftRadius: m.mine ? 16 : 4, padding: 10, borderWidth: focusId === m.id ? 3 : m.mine ? 0 : 1, borderColor: focusId === m.id ? th.star : th.line }}>
              {m.kind === 'VOICE' && m.attachmentUrl ? <VoicePlayer url={m.attachmentUrl} durationSec={m.durationSec} mine={m.mine} /> : m.attachmentUrl && (m.attachmentMime === 'application/pdf'
                ? <Text style={{ color: m.mine ? th.onBrand : th.brand, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(absUrl(m.attachmentUrl)!)}>📄 {m.attachmentName}</Text>
                : <Pressable onPress={() => Linking.openURL(absUrl(m.attachmentUrl)!)} accessibilityRole="imagebutton" accessibilityLabel={t('Open photo')}><Image source={{ uri: absUrl(m.attachmentUrl)! }} style={{ width: 200, height: 160, borderRadius: 10, marginBottom: 4 }} /></Pressable>)}
              {!!m.body && <Highlight text={m.body} query={mark} color={m.mine ? th.onBrand : th.text} />}
              <Text style={{ fontSize: 11, marginTop: 2, color: m.mine ? th.onBrand : th.muted, opacity: 0.75 }}>{time(m.createdAt)}{m.mine ? (new Date(m.createdAt).getTime() <= seenAt ? '  ✓✓' : '  ✓') : ''}</Text>
            </View>
          )}
            {m === lastMine && new Date(m.createdAt).getTime() <= seenAt && <Text variant="small" style={{ alignSelf: 'flex-end', fontSize: 11 }}>{t('Seen')}</Text>}
          </View>} />
        {(err || up.error || voice.error) && <View style={{ paddingHorizontal: 12 }}><Alert>{err ?? up.error ?? t(voice.error!)}</Alert></View>}
        {!data.contactsOpen && (justHidden || hasContacts(text) || data.messages.some((x) => x.body?.includes(CONTACT_PLACEHOLDER))) && (
          <View style={{ marginHorizontal: 12, marginBottom: 6, padding: 8, borderRadius: 10, backgroundColor: th.sunSoft }}>
            <Text variant="small" style={{ color: th.onSun }}>📵 {t('Contact details appear here once an offer is accepted. Until then, talk on UNRET: your payment, reviews and our support only cover what happens here.')}</Text>
          </View>
        )}
        {voice.state !== 'idle' ? (
          <View testID="voice-recording" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderTopWidth: 1, borderColor: th.line, backgroundColor: th.card }}>
            <Button small variant="ghost" title="🗑" label={t('Delete recording')} onPress={voice.cancel} disabled={voice.state === 'sending'} />
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: th.danger }} />
            <Text style={{ fontVariant: ['tabular-nums'] }}>{clock(voice.seconds)}</Text>
            <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>{voice.state === 'sending' ? t('Sending…') : voice.seconds > VOICE_MAX_SECONDS - 30 ? t('Stops by itself at {m} minutes', { m: VOICE_MAX_SECONDS / 60 }) : t('Recording…')}</Text>
            <Button small title="➤" label={t('Send voice message')} onPress={voice.send} loading={voice.state === 'sending'} />
          </View>
        ) : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, borderTopWidth: 1, borderColor: th.line, backgroundColor: th.card }}>
          <Button small variant="ghost" title="📎" label={t('Attach file')} loading={up.busy} onPress={async () => { const f = await up.pickImage(); if (f) send(f.key); }} />
          <TextInput value={text} onChangeText={onType} onKeyPress={(e: any) => { if (Platform.OS === 'web' && e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) { e.preventDefault(); send(); } }} placeholder={t('Write a message…')} placeholderTextColor={th.muted} multiline accessibilityLabel={t('Message')}
            style={{ flex: 1, maxHeight: 120, minHeight: 40, borderWidth: 1, borderColor: th.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, color: th.text, fontSize: 15 }} />
          {text.trim()
            ? <Button small title="➤" label={t('Send')} onPress={() => send()} loading={sending} />
            : <Button small title="🎤" label={t('Record a voice message')} onPress={voice.start} loading={sending} />}
        </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
