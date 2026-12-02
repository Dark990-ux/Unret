import { useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import { useUploader } from './domain';
import { useTheme } from './theme';
import { Alert, Button, Card, Input, Row, Section, Text } from './ui';
import { absUrl, api } from '@/lib/api';
import { useT } from '@/lib/i18n';

type Photo = { id: string; phase: 'before' | 'after'; url: string };

/** Job screen: before/after photos (camera or gallery) and the customer's permission for the profile. */
export function JobPhotos({ job, onUpdated }: { job: any; onUpdated: (j: any) => void }) {
  const th = useTheme();
  const { t } = useT();
  const up = useUploader('job');
  const isPro = job.viewerRole === 'professional';
  const isCustomer = job.viewerRole === 'customer';
  const photos: Photo[] = job.photos ?? [];
  const open = ['ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED'].includes(job.status);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const run = async (path: string, body: object = {}, method = 'POST') => {
    setBusy(true); setErr(null);
    try { onUpdated(await api(path, { method, body: method === 'DELETE' ? undefined : body })); } catch (e) { setErr(t((e as Error).message)); } finally { setBusy(false); }
  };
  const add = async (phase: 'before' | 'after', camera: boolean) => {
    const f = camera ? await up.takePhoto() : await up.pickImage();
    if (f) await run(`/jobs/${job.id}/photos`, { fileKey: f.key, phase });
  };
  if (!photos.length && !(isPro && open)) return null;
  const consent = job.portfolioConsent as null | 'requested' | 'granted' | 'refused';
  const name = job.professional.displayName;
  const size = 92;

  const row = (phase: 'before' | 'after') => {
    const list = photos.filter((p) => p.phase === phase);
    return (
      <View style={{ gap: 6 }}>
        <Text variant="label">{phase === 'before' ? t('Before') : t('After')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {list.map((p) => (
            <Pressable key={p.id} onPress={() => setView(p.url)} onLongPress={isPro ? () => run(`/jobs/${job.id}/photos/${p.id}`, {}, 'DELETE') : undefined} accessibilityRole="imagebutton" accessibilityLabel={phase === 'before' ? t('Before') : t('After')}>
              <Image source={{ uri: absUrl(p.url)! }} style={{ width: size, height: size, borderRadius: 10, backgroundColor: th.sunk }} />
            </Pressable>
          ))}
          {!list.length && <Text variant="small">{t('No photos yet.')}</Text>}
        </View>
        {isPro && open && list.length < 10 && (
          <Row gap={6}>
            <Button small variant="outline" title={`📷 ${t('Take photo')}`} loading={up.busy} onPress={() => add(phase, true)} />
            <Button small variant="ghost" title={t('From gallery')} onPress={() => add(phase, false)} />
          </Row>
        )}
      </View>
    );
  };

  return (
    <Section title={`📷 ${t('Before and after')}`}>
      <Card>
        <Text variant="small">{isPro ? t('Photos of the work help if anything is unclear later, and with the customer\'s permission they can go on your profile.') : t('Photos of the work, added by the professional.')}</Text>
        {row('before')}
        {row('after')}
        {isPro && photos.length > 0 && <Text variant="small">{t('Press and hold a photo to remove it.')}</Text>}

        {isPro && !consent && ['IN_PROGRESS', 'COMPLETED'].includes(job.status) && photos.some((p) => p.phase === 'after') && (
          <View style={{ gap: 8, padding: 10, borderRadius: 12, backgroundColor: th.sunk }}>
            <Text variant="label">{t('Show these on your profile?')}</Text>
            <Text variant="small">{t('The customer is asked first. Only the photos and this title are shown, never their name or address.')}</Text>
            <Input value={caption} onChangeText={setCaption} maxLength={80} placeholder={t('Title, e.g. New bathroom tiles')} />
            <Button small title={t('Ask the customer')} loading={busy} disabled={caption.trim().length < 3} onPress={() => run(`/jobs/${job.id}/portfolio/request`, { caption })} />
          </View>
        )}
        {isPro && consent === 'requested' && <Alert tone="blue">{t('Waiting for the customer to allow the photos on your profile.')}</Alert>}
        {isPro && consent === 'granted' && <Alert tone="green">✓ {job.published ? t('The customer allowed it. The before/after photos are on your profile.') : t('The customer allowed it. The photos go on your profile when the job is completed.')}</Alert>}
        {isPro && consent === 'refused' && <Text variant="small">{t('The customer prefers to keep these photos private.')}</Text>}

        {isCustomer && consent === 'requested' && (
          <View style={{ gap: 8, padding: 10, borderRadius: 12, backgroundColor: th.brandSoft }}>
            <Text variant="label">{t('{name} would like to show these before/after photos on their profile, titled “{caption}”.', { name, caption: job.portfolioCaption })}</Text>
            <Text variant="small">{t('Your name and address are never shown. You can change your mind later.')}</Text>
            <Row>
              <Button small title={t('Allow')} loading={busy} onPress={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: true })} />
              <Button small variant="outline" title={t('No, keep them private')} disabled={busy} onPress={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: false })} />
            </Row>
          </View>
        )}
        {isCustomer && consent === 'granted' && (
          <Row style={{ alignItems: 'center' }}>
            <Text variant="small" style={{ flex: 1 }}>✓ {t('You allowed these photos on {name}\'s profile.', { name })}</Text>
            <Button small variant="ghost" title={t('Take back')} onPress={() => run(`/jobs/${job.id}/portfolio/answer`, { allow: false })} />
          </Row>
        )}
        {(err || up.error) && <Alert>{err ?? up.error}</Alert>}
      </Card>
      <Modal visible={!!view} transparent animationType="fade" onRequestClose={() => setView(null)}>
        <Pressable onPress={() => setView(null)} accessibilityRole="button" accessibilityLabel={t('Close')} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.9)', justifyContent: 'center', padding: 12 }}>
          {view && <Image source={{ uri: absUrl(view)! }} style={{ width: '100%', height: '80%' }} resizeMode="contain" />}
        </Pressable>
      </Modal>
    </Section>
  );
}
