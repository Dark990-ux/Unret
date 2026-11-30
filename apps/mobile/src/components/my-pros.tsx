import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { Avatar, Button, Card, Text } from './ui';
import { Rating } from './domain';
import { useTheme } from './theme';
import { absUrl, api } from '@/lib/api';
import { date, money } from '@/lib/format';
import { useT } from '@/lib/i18n';

export type MyPro = {
  professionalId: string; name: string; avatarUrl: string | null; city: string | null; ratingAvg: number; ratingCount: number; saved: boolean; timesHired: number; acceptingRequests: boolean;
  lastJob: { id: string; title: string; categoryId: string; categoryName: string; at: string; priceMinor: number; currency: string } | null;
  service: { categoryId: string; name: string } | null;
  bookNow: { categoryId: string; priceMinor: number; currency: string; durationMinutes: number } | null;
};

/**
 * "🔁 Book again" for a past job: the booking screen with the same address when the professional sells the
 * service with "Book now", otherwise a request with the old details that goes only to the same professional.
 */
export async function bookAgain(jobId: string) {
  try {
    const r = await api<any>(`/rebook/jobs/${jobId}`);
    if (r.bookNow) {
      router.push({ pathname: '/pros/book', params: {
        professionalId: r.professionalId, categoryId: r.bookNow.categoryId, name: r.professionalName, service: r.title,
        city: r.city ?? '', lat: r.lat != null ? String(r.lat) : '', lng: r.lng != null ? String(r.lng) : '', address: r.addressText ?? '', payment: r.paymentMethod ?? '',
      } });
      return;
    }
  } catch { /* fall back to a request */ }
  router.push({ pathname: '/requests/new', params: { repeat: jobId } });
}

/** A professional the customer hired or saved, with a one-tap way to book them again. */
export function MyProCard({ p, compact }: { p: MyPro; compact?: boolean }) {
  const th = useTheme();
  const { t, intl } = useT();
  const price = p.bookNow ? ` – ${money(p.bookNow.priceMinor, p.bookNow.currency, intl)}` : '';
  const action = !p.acceptingRequests ? null
    : p.lastJob ? <Button small title={`🔁 ${p.bookNow ? t('Book again') + price : t('Request again')}`} variant={p.bookNow ? 'primary' : 'outline'} onPress={() => bookAgain(p.lastJob!.id)} />
    : p.bookNow && p.service ? <Button small title={`⚡ ${t('Book now')}${price}`} onPress={() => router.push({ pathname: '/pros/book', params: { professionalId: p.professionalId, categoryId: p.bookNow!.categoryId, name: p.name, service: p.service!.name, city: p.city ?? '' } })} />
    : <Button small variant="outline" title={t('Request a quote')} onPress={() => router.push({ pathname: '/requests/new', params: { category: p.service?.categoryId ?? '', professionalId: p.professionalId, professionalName: p.name } })} />;
  return (
    <Card style={compact ? { width: 250 } : undefined}>
      <Pressable onPress={() => router.push(`/pros/${p.professionalId}`)} accessibilityRole="button" style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Avatar name={p.name} url={absUrl(p.avatarUrl)} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="label" numberOfLines={1}>{p.name}{p.saved ? '  ♥' : ''}</Text>
          <Rating avg={p.ratingAvg} count={p.ratingCount} />
        </View>
      </Pressable>
      <Text variant="small" numberOfLines={compact ? 2 : 3}>
        {p.lastJob
          ? `${p.timesHired > 1 ? t('Hired {n} times', { n: p.timesHired }) : t('Hired once')} · ${t('last')}: ${p.lastJob.title}, ${date(p.lastJob.at, intl)}`
          : `${t('Saved')}${p.service ? ` · ${p.service.name}` : ''}`}
      </Text>
      {action ?? <Text variant="small" style={{ color: th.danger }}>{t('Not taking new requests at the moment')}</Text>}
    </Card>
  );
}
