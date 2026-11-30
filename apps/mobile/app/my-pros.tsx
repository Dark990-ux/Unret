import { router } from 'expo-router';
import { MyPro, MyProCard } from '@/components/my-pros';
import { Button, Empty, Loader, Screen, Text } from '@/components/ui';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

/** "Your professionals": everyone you hired before (latest first) and the ones you saved. */
export default function MyPros() {
  const { t } = useT();
  const list = useApi<MyPro[]>('/rebook/professionals');
  return (
    <Screen onRefresh={list.refresh} refreshing={list.refreshing}>
      <Text variant="small">{t('The people you hired before and the ones you saved. Book them again in one tap.')}</Text>
      {list.loading && !list.data ? <Loader /> : !list.data?.length
        ? <Empty title={t('No professionals yet')} text={t('After a job, or when you tap “Save” on a profile, the professional appears here.')} action={<Button title={t('Find professionals')} onPress={() => router.push('/search')} />} />
        : list.data.map((p) => <MyProCard key={p.professionalId} p={p} />)}
    </Screen>
  );
}
