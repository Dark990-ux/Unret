import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { TextInput, View } from 'react-native';
import { SearchResults, useChatSearch } from '@/components/chat-extras';
import { useTheme } from '@/components/theme';
import { Avatar, Badge, Card, Empty, Loader, Row, Screen, Text } from '@/components/ui';
import { absUrl } from '@/lib/api';
import { timeAgo } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { useRealtime } from '@/lib/realtime';

export default function Messages() {
  const { t, intl } = useT();
  const { data, loading, reload, refresh, refreshing } = useApi<any[]>('/conversations');
  const { me } = useAuth();
  const th = useTheme();
  const [q, setQ] = useState('');
  const results = useChatSearch(q);
  const searching = q.trim().length >= 2;
  const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = searching ? (data ?? []).filter((c) => fold(`${c.counterpart.name} ${c.request?.title ?? ''}`).includes(fold(q.trim()))) : data ?? [];
  useRealtime('message', () => reload());
  useRealtime('resync', () => reload());
  // Fresh unread counts when coming back from a chat, and the right list after switching accounts.
  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [me?.id]);
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      {!!data?.length && (
        <TextInput value={q} onChangeText={setQ} placeholder={t('Search people and messages…')} placeholderTextColor={th.muted} accessibilityLabel={t('Search messages')} returnKeyType="search" clearButtonMode="while-editing"
          style={{ borderWidth: 1, borderColor: th.line, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, color: th.text, fontSize: 15, backgroundColor: th.card }} />
      )}
      {searching && <Text variant="label">{t('Conversations')}</Text>}
      {searching && !shown.length && <Text variant="small">{t('No conversations with that name.')}</Text>}
      {loading ? <Loader /> : !data?.length ? <Empty title={t('No conversations yet')} text={t('Conversations with professionals and customers appear here.')} /> : shown.map((c) => (
        <Card key={c.id} onPress={() => router.push(`/messages/${c.id}`)}>
          <Row style={{ flexWrap: 'nowrap' }} gap={12}>
            <Avatar name={c.counterpart.name} url={absUrl(c.counterpart.avatarUrl)} />
            <View style={{ flex: 1, gap: 2 }}>
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>{c.counterpart.name}</Text>
                <Text variant="small">{timeAgo(c.lastMessageAt, intl)}</Text>
              </Row>
              {c.request && <Text variant="small" numberOfLines={1}>{c.request.title}</Text>}
              <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
                <Text numberOfLines={1} style={{ flex: 1, fontWeight: c.unread ? '600' : '400', fontSize: 14 }}>{c.lastMessage ? `${c.lastMessage.mine ? t('You') + ': ' : ''}${c.lastMessage.kind === 'VOICE' ? `🎤 ${t('Voice message')}` : c.lastMessage.body || t('Attachment')}` : t('No messages yet')}</Text>
                {c.unread > 0 && <Badge tone="green">{c.unread}</Badge>}
              </Row>
            </View>
          </Row>
        </Card>
      ))}
      {searching && <>
        <Text variant="label">{t('Messages')}</Text>
        <Card><SearchResults q={q} results={results} onPick={(h) => router.push(`/messages/${h.conversationId}?m=${h.messageId}&q=${encodeURIComponent(q.trim())}`)} /></Card>
      </>}
    </Screen>
  );
}
