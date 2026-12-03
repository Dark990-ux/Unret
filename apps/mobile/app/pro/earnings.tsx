import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { useTheme } from '@/components/theme';
import { Alert, Button, Card, Chip, Loader, Screen, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';
import { BusinessDetails } from '@/components/business-details';

type Report = { currency: string; jobs: number; totals: { grossMinor: number; netMinor: number }; methods: { method: string; grossMinor: number }[] };
const METHOD: Record<string, string> = { TRANSFER: 'Card / transfer', CASH: 'Cash', PLATFORM: 'Through UNRET', DIRECT: 'Direct' };
const lastMonths = (n = 12) => { const now = new Date(); return Array.from({ length: n }, (_, i) => { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; }); };

/** Monthly earnings report for the professional and their accountant (PDF, Excel or by email). */
export default function Earnings() {
  const th = useTheme();
  const { t, intl } = useT();
  const months = lastMonths();
  const [month, setMonth] = useState(months[0]);
  const r = useApi<Report>('/documents/earnings', { month });
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const label = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString(intl, { month: 'short', year: 'numeric' });
  const act = async (what: string, fn: () => Promise<void>) => { setBusy(what); setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(null); } };
  const openLink = (format: 'html' | 'xlsx') => act(format, async () => { const { url } = await api<{ url: string }>('/documents/earnings/link', { body: { month, format } }); await Linking.openURL(url); });
  const cur = r.data?.currency ?? 'RON';
  return (
    <Screen onRefresh={r.refresh} refreshing={r.refreshing}>
      <Text variant="small">{t('Every payment you received in the month, fees, refunds and what reached you.')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {months.map((m) => <Chip key={m} label={label(m)} selected={m === month} onPress={() => setMonth(m)} />)}
      </ScrollView>
      {r.loading && !r.data ? <Loader /> : r.data && (
        <Card>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><Text variant="small">{t('Received')}</Text><Text variant="h2">{money(r.data.totals.grossMinor, cur, intl)}</Text></View>
            <View style={{ flex: 1 }}><Text variant="small">{t('Net to you')}</Text><Text variant="h2">{money(r.data.totals.netMinor, cur, intl)}</Text></View>
          </View>
          <Text variant="small">{t('Jobs with payments')}: {r.data.jobs}</Text>
          {r.data.methods.map((m) => <Text key={m.method} variant="small" style={{ color: th.soft }}>{t(METHOD[m.method] ?? m.method)}: {money(m.grossMinor, cur, intl)}</Text>)}
        </Card>
      )}
      <Button title={`✉️ ${t('Email it to me')}`} loading={busy === 'email'} onPress={() => act('email', async () => { const x = await api<{ email: string }>('/documents/earnings/email', { body: { month } }); setMsg({ ok: true, text: t('Sent to {email}. You can forward it to your accountant.', { email: x.email }) }); })} />
      <Button variant="outline" title={`🖨️ ${t('PDF / print')}`} loading={busy === 'html'} onPress={() => openLink('html')} />
      <Button variant="outline" title={`⬇️ ${t('Excel')}`} loading={busy === 'xlsx'} onPress={() => openLink('xlsx')} />
      {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
      <BusinessDetails />
    </Screen>
  );
}
