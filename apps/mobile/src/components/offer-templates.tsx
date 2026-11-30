import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useTheme } from './theme';
import { Alert, Button, Input, Row, Text } from './ui';
import { api } from '@/lib/api';
import { durationLabel, majorToMinor, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export type OfferTemplate = {
  id: string; name: string; categoryId: string | null; categoryName: string | null; priceMinor: number; priceType: 'FIXED' | 'ESTIMATED'; description: string;
  materialsIncluded: boolean; materialsNote: string | null; additionalExpenses: string | null; depositPercent: number | null; depositNote: string | null;
  durationMinutes: number | null; message: string | null; useCount: number; lastUsedAt: string | null;
};
export type TemplateFields = { price: string; priceType: string; description: string; materialsIncluded: boolean; materialsNote: string; additionalExpenses: string; depositPercent: string; depositNote: string; message?: string };

export const fieldsFromTemplate = (x: OfferTemplate): TemplateFields => ({
  price: String(x.priceMinor / 100), priceType: x.priceType, description: x.description, materialsIncluded: x.materialsIncluded,
  materialsNote: x.materialsNote ?? '', additionalExpenses: x.additionalExpenses ?? '', depositPercent: x.depositPercent ? String(x.depositPercent) : '', depositNote: x.depositNote ?? '',
  message: x.message ?? '',
});
export const templateBody = (f: TemplateFields, name: string, categoryId?: string | null, durationMinutes?: number | null) => ({
  name, categoryId: categoryId || undefined, priceMinor: majorToMinor(f.price), priceType: f.priceType, description: f.description.trim(), materialsIncluded: f.materialsIncluded,
  materialsNote: f.materialsNote || undefined, additionalExpenses: f.additionalExpenses || undefined,
  depositPercent: f.depositPercent ? Number(f.depositPercent) : undefined, depositNote: f.depositPercent && f.depositNote ? f.depositNote : undefined,
  durationMinutes: durationMinutes || undefined, message: f.message || undefined,
});
export const templateSummary = (x: OfferTemplate, t: (s: string, v?: Record<string, string | number>) => string) =>
  [x.materialsIncluded ? t('materials included') : t('materials extra'), x.durationMinutes ? durationLabel(x.durationMinutes, t) : null, x.depositPercent ? t('{n}% deposit', { n: x.depositPercent }) : null].filter(Boolean).join(' · ');

/** Saved offers above the offer form: one tap fills everything, then "Send offer". */
export function TemplateChips({ requestId, currency, selected, onPick }: { requestId: string; currency: string; selected: string | null; onPick: (x: OfferTemplate) => void }) {
  const th = useTheme();
  const { t, intl } = useT();
  const list = useApi<OfferTemplate[]>('/offer-templates', { requestId });
  if (!list.data) return null;
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 12, backgroundColor: th.sunk }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="label">📋 {t('Your templates')}</Text>
        <Text variant="small" style={{ color: th.brand }} onPress={() => router.push('/pro/templates')}>{list.data.length ? t('Manage') : t('What are templates?')}</Text>
      </Row>
      {!list.data.length ? <Text variant="small">{t('Save offers you send often (e.g. “Socket replacement – 150 lei + materials”) and fill this form in one tap. Use “Save as template” below.')}</Text> : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {list.data.map((x) => {
            const on = selected === x.id;
            return (
              <Pressable key={x.id} onPress={() => onPick(x)} accessibilityRole="button" accessibilityState={{ selected: on }}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: on ? 2 : 1, borderColor: on ? th.brand : th.line, backgroundColor: on ? th.brandSoft : th.card, maxWidth: 220 }}>
                <Text variant="label" numberOfLines={1} style={{ fontSize: 14 }}>{x.name}</Text>
                <Text variant="small">{x.priceType === 'ESTIMATED' ? '~' : ''}{money(x.priceMinor, currency, intl)}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

export function SaveAsTemplate({ fields, categoryId, durationMinutes }: { fields: TemplateFields; categoryId?: string | null; durationMinutes?: number | null }) {
  const th = useTheme();
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = !!fields.price && fields.description.trim().length >= 10;
  const save = async () => {
    setBusy(true); setMsg(null);
    try { await api('/offer-templates', { body: templateBody(fields, name.trim() || fields.description.trim().slice(0, 40), categoryId, durationMinutes) }); setMsg({ ok: true, text: t('Saved. Next time pick it above the form.') }); setOpen(false); setName(''); }
    catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 8 }}>
      {!open ? <Text variant="small" style={{ color: ready ? th.brand : th.muted }} onPress={ready ? () => setOpen(true) : undefined}>💾 {t('Save as template')}</Text> : (
        <>
          <Input value={name} onChangeText={setName} placeholder={t('Template name, e.g. Socket replacement')} maxLength={60} autoFocus />
          <Row><Button small variant="outline" title={t('Save template')} onPress={save} loading={busy} /><Button small variant="ghost" title={t('Cancel')} onPress={() => setOpen(false)} /></Row>
        </>
      )}
      {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
    </View>
  );
}
