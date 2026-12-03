import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Alert, Button, Card, Field, Input, Row, Section, Text } from './ui';
import { api } from '@/lib/api';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Billing = { billingName: string | null; billingVatCode: string | null; billingAddress: string | null; billingCity: string | null; billingCounty: string | null; suggestedName: string; suggestedCity: string | null; complete: boolean };

/** Earnings screen: the business details shown on work statements and monthly reports. */
export function BusinessDetails() {
  const { t } = useT();
  const b = useApi<Billing>('/professionals/me/billing');
  const [f, setF] = useState({ billingName: '', billingVatCode: '', billingAddress: '', billingCity: '', billingCounty: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (b.data) setF({ billingName: b.data.billingName ?? b.data.suggestedName, billingVatCode: b.data.billingVatCode ?? '', billingAddress: b.data.billingAddress ?? '', billingCity: b.data.billingCity ?? b.data.suggestedCity ?? '', billingCounty: b.data.billingCounty ?? '' });
  }, [b.data]);
  const save = async () => {
    setBusy(true); setMsg(null);
    try { b.setData(await api('/professionals/me/billing', { method: 'PUT', body: { ...f, billingVatCode: f.billingVatCode || undefined } })); setMsg({ ok: true, text: t('Saved.') }); }
    catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(false); }
  };
  if (!b.data) return null;
  return (
      <Section title={`🧾 ${t('Business details')}`}>
        <Card>
          <Text variant="small">{t('Shown on your work statements and monthly reports. For a company or PFA, write the registered name and the CUI.')}</Text>
          <Field label={t('Name or company')} required><Input value={f.billingName} onChangeText={(billingName) => setF({ ...f, billingName })} maxLength={200} /></Field>
          <Field label={t('CUI (companies and PFAs)')}><Input value={f.billingVatCode} onChangeText={(billingVatCode) => setF({ ...f, billingVatCode })} maxLength={20} placeholder="RO12345678" autoCapitalize="characters" /></Field>
          <Field label={t('Address')} required><Input value={f.billingAddress} onChangeText={(billingAddress) => setF({ ...f, billingAddress })} maxLength={300} /></Field>
          <Row style={{ flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Field label={t('City')} required><Input value={f.billingCity} onChangeText={(billingCity) => setF({ ...f, billingCity })} maxLength={120} /></Field></View>
            <View style={{ flex: 1 }}><Field label={t('County')} required><Input value={f.billingCounty} onChangeText={(billingCounty) => setF({ ...f, billingCounty })} maxLength={60} /></Field></View>
          </Row>
          {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
          <Button title={t('Save business details')} onPress={save} loading={busy} disabled={!f.billingName.trim() || !f.billingAddress.trim() || !f.billingCity.trim() || !f.billingCounty.trim()} />
        </Card>
      </Section>
  );
}
