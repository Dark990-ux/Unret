import { useState } from 'react';
import { Alert as RNAlert, Pressable, View } from 'react-native';
import { OfferTemplate, TemplateFields, fieldsFromTemplate, templateBody, templateSummary } from '@/components/offer-templates';
import { DepositPicker } from '@/components/payment';
import { useTheme } from '@/components/theme';
import { Alert, Button, Card, Chip, Empty, Field, Input, Loader, Row, Screen, Segmented, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { durationLabel, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

type Draft = TemplateFields & { id?: string; name: string; categoryId: string; durationMinutes: number | null };
const empty: Draft = { name: '', categoryId: '', price: '', priceType: 'FIXED', description: '', materialsIncluded: false, materialsNote: '', additionalExpenses: '', depositPercent: '', depositNote: '', message: '', durationMinutes: null };

/** Offer templates: offers a professional sends often, ready in one tap. */
export default function Templates() {
  const th = useTheme();
  const { t, intl } = useT();
  const list = useApi<OfferTemplate[]>('/offer-templates');
  const me = useApi<{ services: { categoryId: string; categoryName: string }[] }>('/professionals/me');
  const [d, setD] = useState<Draft | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!d) return;
    setBusy(true); setErr(null);
    try {
      const body = { ...templateBody(d, d.name.trim(), d.categoryId || null, d.durationMinutes), categoryId: d.categoryId || null };
      list.setData(await api(d.id ? `/offer-templates/${d.id}` : '/offer-templates', { method: d.id ? 'PATCH' : 'POST', body }));
      setD(null);
    } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const remove = (x: OfferTemplate) => RNAlert.alert(t('Delete the template “{name}”?', { name: x.name }), undefined, [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Delete'), style: 'destructive', onPress: async () => list.setData(await api(`/offer-templates/${x.id}`, { method: 'DELETE' })) },
  ]);

  if (d) {
    return (
      <Screen>
        <Text variant="h2">{d.id ? t('Edit template') : t('New template')}</Text>
        <Field label={t('Name')} required><Input value={d.name} onChangeText={(name) => setD({ ...d, name })} maxLength={60} placeholder={t('e.g. Socket replacement')} /></Field>
        <Field label={t('Service')} hint={t('Shown first for requests in this service.')}>
          <Row gap={6}>
            <Chip label={t('Any service')} selected={!d.categoryId} onPress={() => setD({ ...d, categoryId: '' })} />
            {me.data?.services.map((s) => <Chip key={s.categoryId} label={s.categoryName} selected={d.categoryId === s.categoryId} onPress={() => setD({ ...d, categoryId: s.categoryId })} />)}
          </Row>
        </Field>
        <Field label={t('Price ({cur})', { cur: 'RON' })} required><Input value={d.price} onChangeText={(price) => setD({ ...d, price: price.replace(/[^0-9.,]/g, '') })} keyboardType="decimal-pad" /></Field>
        <Segmented value={d.priceType} onChange={(priceType) => setD({ ...d, priceType })} items={[{ value: 'FIXED', label: t('Fixed price') }, { value: 'ESTIMATED', label: t('Estimate') }]} />
        <Field label={t('What is included')} required><Input multiline value={d.description} onChangeText={(description) => setD({ ...d, description })} placeholder={t('Describe the work you will do for this price.')} /></Field>
        <Pressable onPress={() => setD({ ...d, materialsIncluded: !d.materialsIncluded })} accessibilityRole="checkbox" accessibilityState={{ checked: d.materialsIncluded }} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: d.materialsIncluded ? th.brand : th.line, backgroundColor: d.materialsIncluded ? th.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{d.materialsIncluded && <Text style={{ color: th.onBrand, fontSize: 13 }}>✓</Text>}</View>
          <Text>{t('Materials included in the price')}</Text>
        </Pressable>
        <Field label={t('Materials notes')}><Input value={d.materialsNote} onChangeText={(materialsNote) => setD({ ...d, materialsNote })} placeholder={t('e.g. customer buys the sockets')} /></Field>
        <Field label={t('Additional expenses')}><Input value={d.additionalExpenses} onChangeText={(additionalExpenses) => setD({ ...d, additionalExpenses })} placeholder={t('e.g. transport 50 RON outside the city')} /></Field>
        <DepositPicker value={d.depositPercent} note={d.depositNote} price={d.price} currency="RON" onChange={(depositPercent, depositNote) => setD({ ...d, depositPercent, depositNote })} />
        <Field label={t('Usual duration')}>
          <Row gap={6}>{[null, 30, 60, 90, 120, 180, 240, 480].map((m) => <Chip key={String(m)} label={m ? durationLabel(m, t) : '—'} selected={d.durationMinutes === m} onPress={() => setD({ ...d, durationMinutes: m })} />)}</Row>
        </Field>
        <Field label={t('Message to the customer')} hint={t('Optional. Added to new offers.')}><Input multiline value={d.message ?? ''} onChangeText={(message) => setD({ ...d, message })} style={{ minHeight: 70 }} /></Field>
        {err && <Alert>{err}</Alert>}
        <Button title={t('Save template')} onPress={save} loading={busy} disabled={d.name.trim().length < 2 || !d.price || d.description.trim().length < 10} />
        <Button variant="ghost" title={t('Cancel')} onPress={() => setD(null)} />
      </Screen>
    );
  }
  return (
    <Screen onRefresh={list.refresh} refreshing={list.refreshing}>
      <Text variant="small">{t('Offers you send often, ready in one tap. Pick one above the offer form, adjust if needed, send.')}</Text>
      {(list.data?.length ?? 0) < 30 && <Button title={`＋ ${t('New template')}`} onPress={() => setD(empty)} />}
      {list.loading && !list.data ? <Loader /> : !list.data?.length ? <Empty title={t('No templates yet')} /> : list.data.map((x) => (
        <Card key={x.id}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}>
            <View style={{ flex: 1 }}><Text variant="label">{x.name}</Text><Text variant="small">{x.categoryName ?? t('Any service')}</Text></View>
            <Text variant="label">{x.priceType === 'ESTIMATED' ? '~' : ''}{money(x.priceMinor, 'RON', intl)}</Text>
          </Row>
          <Text variant="small" numberOfLines={2}>{x.description}</Text>
          <Text variant="small">{templateSummary(x, t)}{x.useCount ? ` · ${t('Used {n}×', { n: x.useCount })}` : ''}</Text>
          <Row>
            <Button small variant="ghost" title={t('Edit')} onPress={() => setD({ ...fieldsFromTemplate(x), id: x.id, name: x.name, categoryId: x.categoryId ?? '', durationMinutes: x.durationMinutes })} />
            <Button small variant="ghost" title={t('Delete')} onPress={() => remove(x)} />
          </Row>
        </Card>
      ))}
    </Screen>
  );
}
