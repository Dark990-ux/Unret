import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { useTheme } from '@/components/theme';
import { Badge, Button, Card, Loader, Row, Screen, Section, Text } from '@/components/ui';
import { date } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Mine = { code: string; link: string; joined: number; working: number; invited: { firstName: string; status: 'PENDING' | 'WORKING'; createdAt: string }[] };

/** "Invite a colleague": share the personal link and see who joined. There is no reward. */
export default function Invite() {
  const th = useTheme();
  const { t, intl } = useT();
  const { data: m, loading, refresh, refreshing } = useApi<Mine>('/referrals/mine');
  const [copied, setCopied] = useState(false);
  if (loading || !m) return <Loader />;
  const message = t('I use UNRET to get customers. It is free for professionals. Join with my link: {link}', { link: m.link });
  const tone = { PENDING: 'gray', WORKING: 'green' } as const;
  const label = { PENDING: t('No job yet'), WORKING: t('First job done ✓') };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Card style={{ backgroundColor: th.sunSoft, borderColor: th.sunSoft }}>
        <Text variant="h2">🤝 {t('Invite a colleague')}</Text>
        <Text>{t('Know a good electrician, plumber, cleaner…? Invite them to UNRET. It is free for professionals.')}</Text>
        <Text variant="small">{t('Your code')}: <Text style={{ fontWeight: '700', letterSpacing: 1 }}>{m.code}</Text></Text>
        <Button title={`📤 ${t('Share my link')}`} onPress={() => Share.share({ message })} />
        <Button variant="outline" title={copied ? t('Copied ✓') : t('Copy link')} onPress={async () => { await Clipboard.setStringAsync(m.link); setCopied(true); setTimeout(() => setCopied(false), 2000); }} />
      </Card>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Card style={{ flex: 1, alignItems: 'center' }}><Text variant="h2">{m.joined}</Text><Text variant="small">{t('joined')}</Text></Card>
        <Card style={{ flex: 1, alignItems: 'center' }}><Text variant="h2">{m.working}</Text><Text variant="small">{t('first jobs done')}</Text></Card>
      </Row>
      <Section title={t('Your invitations')}>
        {!m.invited.length ? <Text variant="small">{t('Nobody has joined with your link yet.')}</Text> : m.invited.map((x, i) => (
          <Card key={i}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <View><Text variant="label">{x.firstName}</Text><Text variant="small">{t('joined {date}', { date: date(x.createdAt, intl) })}</Text></View>
              <Badge tone={tone[x.status]}>{label[x.status]}</Badge>
            </Row>
          </Card>
        ))}
      </Section>
      <Section title={t('How it works')}>
        <Card>
          <Text variant="small">1. {t('Your colleague creates a professional account with your link or code.')}</Text>
          <Text variant="small">2. {t('You see here when they join and when they finish their first job for a customer.')}</Text>
        </Card>
      </Section>
    </Screen>
  );
}
