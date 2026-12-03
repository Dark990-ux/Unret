import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { categoryMatches } from '@unret/shared';
import { CitySelect, useCategories } from '@/components/domain';
import { Alert, Button, Card, Chip, Field, Input, Row, Screen, Segmented, Text } from '@/components/ui';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

export default function Onboard() {
  const { t } = useT();
  const { reload, setMode } = useAuth();
  const { tree } = useCategories();
  const toggle = (id: string) => setCats((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  // Groups and services that match the search (a group's name matches all its services).
  const shown = tree.filter((p) => p.slug !== 'other-services')
    .map((p) => ({ ...p, children: p.children.filter((c) => categoryMatches(q, [c.name, ...(c.otherNames ?? []), p.name, ...(p.otherNames ?? [])])) }))
    .filter((p) => p.children.length);
  const selected = tree.flatMap((p) => p.children).filter((c) => cats.includes(c.id));
  const [f, setF] = useState({ accountType: 'INDIVIDUAL', businessName: '', registrationNumber: '', city: '', lat: 0, lng: 0, serviceRadiusKm: '25' });
  const [cats, setCats] = useState<string[]>([]);
  const [otherOn, setOtherOn] = useState(false);
  const [q, setQ] = useState('');
  const [other, setOther] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      await api('/professionals/onboard', { body: { accountType: f.accountType, businessName: f.businessName || undefined, registrationNumber: f.registrationNumber || undefined, city: f.city, lat: f.lat, lng: f.lng, serviceRadiusKm: Number(f.serviceRadiusKm) || 25, categoryIds: cats, otherService: otherOn && other.trim() ? other.trim() : undefined } });
      await reload(); setMode('professional'); router.replace('/(tabs)');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Screen>
      <Text variant="small">{t('Start with the essentials — you can complete your profile later. You keep using the same account as a customer.')}</Text>
      <Card>
        <Text variant="h2">1. {t('Account type')}</Text>
        <Segmented value={f.accountType} onChange={(accountType) => setF({ ...f, accountType })} items={[{ value: 'INDIVIDUAL', label: t('Individual professional') }, { value: 'COMPANY', label: t('Company / team') }]} />
        <Field label={f.accountType === 'COMPANY' ? t('Company name') : t('Business name (optional)')} required={f.accountType === 'COMPANY'}><Input value={f.businessName} onChangeText={(businessName) => setF({ ...f, businessName })} /></Field>
        {f.accountType === 'COMPANY' && <Field label={t('Registration number (CUI)')} required><Input value={f.registrationNumber} onChangeText={(registrationNumber) => setF({ ...f, registrationNumber })} /></Field>}
      </Card>
      <Card>
        <Text variant="h2">2. {t('Which services do you offer?')}</Text>
        <Input value={q} onChangeText={setQ} placeholder={t('Search services, e.g. plumber, painting, lessons')} accessibilityLabel={t('Search services')} autoCorrect={false} autoCapitalize="none" clearButtonMode="while-editing" />
        {selected.length > 0 && (
          <Row gap={6} style={{ marginVertical: 6 }}>
            <Text variant="small" style={{ width: '100%' }}>{t('Selected ({n}):', { n: selected.length })}</Text>
            {selected.map((c) => <Chip key={c.id} label={`${c.name} ✕`} selected accessibilityLabel={t('Remove {name}', { name: c.name })} onPress={() => toggle(c.id)} />)}
          </Row>
        )}
        {shown.map((p) => (
          <Row key={p.id} gap={6} style={{ marginBottom: 6 }}>
            <Text variant="small" style={{ width: '100%' }}>{p.icon} {p.name}</Text>
            {p.children.map((c) => <Chip key={c.id} label={`${c.name}${c.requiredVerifications.includes('QUALIFICATION') ? ' 🎓' : ''}`} selected={cats.includes(c.id)} onPress={() => toggle(c.id)} />)}
          </Row>
        ))}
        {!!q.trim() && !shown.length && (
          <View style={{ marginBottom: 8 }}>
            <Text variant="small">{t('No service matches “{q}”.', { q: q.trim() })}</Text>
            <Button small variant="outline" title={`＋ ${t('Add “{q}” as another service', { q: q.trim() })}`} onPress={() => { setOtherOn(true); setOther(q.trim().slice(0, 80)); setQ(''); }} />
          </View>
        )}
        <Row gap={6} style={{ marginBottom: 6 }}>
          <Text variant="small" style={{ width: '100%' }}>✨ {t('More services')}</Text>
          <Chip label={`＋ ${t('Other service — describe it')}`} selected={otherOn} onPress={() => setOtherOn((x) => !x)} />
        </Row>
        {otherOn && (
          <Field label={t('What exactly do you offer?')} hint={t('e.g. Piano tuning, Pool maintenance, Drone filming')} required>
            <Input value={other} onChangeText={setOther} maxLength={80} autoFocus accessibilityLabel={t('What exactly do you offer?')} />
          </Field>
        )}
        <Text variant="small">🎓 {t('Regulated service: you receive requests after your qualification is verified.')}</Text>
      </Card>
      <Card>
        <Text variant="h2">3. {t('Where do you work?')}</Text>
        <Field label={t('Base city')} required><CitySelect label={t('Base city')} value={f.city} onChange={(city, lat, lng) => setF({ ...f, city, lat: lat ?? 0, lng: lng ?? 0 })} /></Field>
        <Field label={t('Travel radius: {n} km', { n: f.serviceRadiusKm })}><Input value={f.serviceRadiusKm} onChangeText={(serviceRadiusKm) => setF({ ...f, serviceRadiusKm })} keyboardType="number-pad" /></Field>
      </Card>
      {err && <Alert>{err}</Alert>}
      <Button title={t('Create professional profile')} onPress={submit} loading={busy} disabled={(!cats.length && !(otherOn && other.trim().length >= 3)) || !f.lat || (otherOn && other.trim().length > 0 && other.trim().length < 3)} />
      <Button title={`‹ ${t('Back')}`} variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))} />
    </Screen>
  );
}
