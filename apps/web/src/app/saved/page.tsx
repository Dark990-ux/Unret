'use client';

import { Heart } from 'lucide-react';
import { MyPro, MyProCard } from '@/components/my-pros';
import { Button, Container, Empty, PageHeader, PageLoader } from '@/components/ui-exports';
import { RequireAuth } from '@/components/shell';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

/** "Your professionals": everyone you hired before (latest first) and the ones you saved — book any of them again. */
export default function Page() {
  const { t } = useT();
  const { data, loading } = useApi<MyPro[]>('/rebook/professionals');
  return (
    <RequireAuth>
      <Container className="max-w-5xl">
        <PageHeader title={t('Your professionals')} subtitle={t('The people you hired before and the ones you saved. Book them again in one tap.')} />
        {loading ? <PageLoader /> : !data?.length ? (
          <Empty icon={<Heart className="h-8 w-8" />} title={t('No professionals yet')} text={t('After a job, or when you tap “Save” on a profile, the professional appears here.')} action={<Button href="/search">{t('Find professionals')}</Button>} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.map((p) => <MyProCard key={p.professionalId} p={p} />)}</div>
        )}
      </Container>
    </RequireAuth>
  );
}
