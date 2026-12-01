import { CUSTOMER_FLAG_LABELS, CUSTOMER_TAG_LABELS } from '@unret/shared';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Card, Input, Text } from './ui';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { useT } from '@/lib/i18n';

type Summary = { completedJobs: number; ratings: number; average: number | null; praise: { tag: string; count: number }[]; warnings: { flag: string; count: number }[] };

/** Professional's request screen: how other professionals found this customer (summary only). */
export function CustomerSummary({ s, memberSince }: { s?: Summary; memberSince?: string }) {
  const th = useTheme();
  const { t, intl } = useT();
  if (!s) return null;
  return (
    <View style={{ gap: 6, padding: 10, borderRadius: 12, backgroundColor: th.sunk }}>
      <Text variant="label">{t('About this customer')}</Text>
      <Text variant="small">
        {s.average !== null ? `★ ${s.average.toFixed(1)} (${t('from {n} professionals', { n: s.ratings })})` : s.ratings ? t('Not enough ratings yet') : t('No ratings yet')}
        {' · '}{t('{n} jobs completed', { n: s.completedJobs })}{memberSince ? ` · ${t('member since {date}', { date: date(memberSince, intl) })}` : ''}
      </Text>
      {s.praise.length > 0 && <Text variant="small" style={{ color: '#15803d' }}>{s.praise.map((p) => `${CUSTOMER_TAG_LABELS[p.tag]?.icon} ${t(CUSTOMER_TAG_LABELS[p.tag]?.label ?? p.tag)} · ${p.count}`).join('   ')}</Text>}
      {s.warnings.length > 0 && <Alert tone="amber">{s.warnings.map((w) => `${CUSTOMER_FLAG_LABELS[w.flag]?.icon} ${t(CUSTOMER_FLAG_LABELS[w.flag]?.label ?? w.flag)} (${t('reported by {n} professionals', { n: w.count })})`).join('\n')}</Alert>}
    </View>
  );
}

/** Job screen (professional): rate the customer privately after the job. */
export function RateCustomer({ jobId, customerName, onDone }: { jobId: string; customerName: string; onDone: () => void }) {
  const th = useTheme();
  const { t } = useT();
  const [overall, setOverall] = useState(0);
  const [tags, setTags] = useState<string[]>([]);
  const [flags, setFlags] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (list: string[], set: (v: string[]) => void, k: string) => set(list.includes(k) ? list.filter((x) => x !== k) : [...list, k]);
  const send = async () => {
    setBusy(true); setErr(null);
    try { await api(`/jobs/${jobId}/rate-customer`, { body: { overall, tags, flags, note: note.trim() || undefined } }); onDone(); }
    catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const chip = (label: string, on: boolean, good: boolean, onPress: () => void) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: on ? (good ? '#16a34a' : '#d97706') : th.line, backgroundColor: on ? (good ? 'rgba(22,163,74,0.1)' : 'rgba(217,119,6,0.12)') : th.card }}>
      <Text style={{ fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
  return (
    <Card>
      <Text variant="h2">🔒 {t('How was working with {name}?', { name: customerName })}</Text>
      <Text variant="small">{t('Private: the customer never sees it. Other professionals see only a summary from several ratings, which helps everyone avoid bad experiences.')}</Text>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
        {[1, 2, 3, 4, 5].map((n) => <Pressable key={n} onPress={() => setOverall(n)} accessibilityRole="radio" accessibilityState={{ checked: overall === n }} accessibilityLabel={`${n}`}><Text style={{ fontSize: 34, color: n <= overall ? '#fbbf24' : th.line }}>★</Text></Pressable>)}
      </View>
      <Text variant="label">{t('What went well?')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{Object.entries(CUSTOMER_TAG_LABELS).map(([k, v]) => chip(`${v.icon} ${t(v.label)}`, tags.includes(k), true, () => toggle(tags, setTags, k)))}</View>
      <Text variant="label">{t('Any problem?')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{Object.entries(CUSTOMER_FLAG_LABELS).map(([k, v]) => chip(`${v.icon} ${t(v.label)}`, flags.includes(k), false, () => toggle(flags, setFlags, k)))}</View>
      {flags.includes('rude') && <Text variant="small">{t('The UNRET team will look into it.')}</Text>}
      <Input multiline value={note} onChangeText={setNote} maxLength={1000} placeholder={t('Note for the UNRET team only (optional)')} style={{ minHeight: 70 }} />
      {err && <Alert>{err}</Alert>}
      <Button title={t('Save rating')} onPress={send} loading={busy} disabled={!overall} />
    </Card>
  );
}
