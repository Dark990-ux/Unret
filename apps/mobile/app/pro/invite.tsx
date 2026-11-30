import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { useTheme } from '@/components/theme';
import { Badge, Button, Card, Loader, Row, Screen, Section, Text } from '@/components/ui';
import { date } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Mine = { code: string; link: string; joined: number; rewarded: number; freeMonthCredits: number; rules: { days: number; yearlyLimit: number; freeDays: number }; invited: { firstName: string; status: 'PENDING' | 'REWARDED' | 'EXPIRED'; createdAt: string }[] };

/** "Invite a colleague": share the personal link; both get a free month when the colleague completes a first job. */
export default function Invite() {
  const th = useTheme();
  const { t, intl } = useT();
  const { data: m, loading, refresh, refreshing } = useApi<Mine>('/referrals/mine');
  const [copied, setCopied] = useState(false);
  if (loading || !m) return <Loader />;
  const message = t('I use UNRET to get customers. Join with my link and we both get a free month of Standard: {link}', { link: m.link });
  const tone = { PENDING: 'amber', REWARDED: 'green', EXPIRED: 'gray' } as const;
  const label = { PENDING: t('Waiting for their first job'), REWARDED: t('Free month given ✓'), EXPIRED: t('No reward') };
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Card style={{ backgroundColor: th.sunSoft, borderColor: th.sunSoft }}>
        <Text variant="h2">🎁 {t('Invite a colleague')}</Text>
        <Text>{t('Know a good electrician, plumber, cleaner…? Invite them: when they complete their first job on UNRET, you both get a free month of Standard.')}</Text>
        <Text variant="small">{t('Your code')}: <Text style={{ fontWeight: '700', letterSpacing: 1 }}>{m.code}</Text></Text>
        <Button title={`📤 ${t('Share my link')}`} onPress={() => Share.share({ message })} />
        <Button variant="outline" title={copied ? t('Copied ✓') : t('Copy link')} onPress={async () => { await Clipboard.setStringAsync(m.link); setCopied(true); setTimeout(() => setCopied(false), 2000); }} />
      </Card>
      <Row style={{ flexWrap: 'nowrap' }}>
        <Card style={{ flex: 1, alignItems: 'center' }}><Text variant="h2">{m.joined}</Text><Text variant="small">{t('joined')}</Text></Card>
        <Card style={{ flex: 1, alignItems: 'center' }}><Text variant="h2">{m.rewarded}</Text><Text variant="small">{t('free months earned')}</Text></Card>
      </Row>
      {m.freeMonthCredits > 0 && <Text variant="small">🎁 {t('{n} free month(s) waiting: they start when your card plan ends.', { n: m.freeMonthCredits })}</Text>}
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
          <Text variant="small">2. {t('They complete their first job for a customer within {n} days.', { n: m.rules.days })}</Text>
          <Text variant="small">3. {t('You both get {n} days of Standard, free. Nothing is ever charged for it.', { n: m.rules.freeDays })}</Text>
          <Text variant="small">{t('Up to {n} free months a year. Jobs you hire them for yourself do not count.', { n: m.rules.yearlyLimit })}</Text>
        </Card>
      </Section>
    </Screen>
  );
}
