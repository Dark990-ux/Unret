'use client';

import { useParams } from 'next/navigation';
import { useEffect } from 'react';
import { saveReferral } from '@/components/referral';
import { Alert, Button, Card, PageLoader } from '@/components/ui-exports';
import { useAuth } from '@/lib/auth';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

/** Invitation link from a professional: unret.ro/r/ION-7K3F */
export default function Page() {
  const { code } = useParams<{ code: string }>();
  const { t } = useT();
  const { me } = useAuth();
  const r = useApi<{ valid: boolean; inviter?: string; freeDays?: number }>(`/referrals/code/${encodeURIComponent(code)}`);
  useEffect(() => { if (r.data?.valid) saveReferral(code); }, [r.data, code]);
  if (r.loading) return <PageLoader />;
  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <Card className="space-y-4 p-6 text-center sm:p-8" data-testid="invitation">
        <div className="text-5xl">🎁</div>
        {r.data?.valid ? (
          <>
            <h1 className="text-2xl font-semibold text-ink dark:text-white">{t('{name} invited you to UNRET', { name: r.data.inviter ?? '' })}</h1>
            <p className="text-ink-soft dark:text-white/75">{t('Get customers for your services in your area. Create your free professional account: when you complete your first job, you both get {n} days of the Standard plan free.', { n: r.data.freeDays ?? 30 })}</p>
            {me ? (
              <Alert tone="blue">{t('You already have an account. Invitations are for new accounts.')}</Alert>
            ) : (
              <Button size="lg" className="w-full" href={`/register?ref=${encodeURIComponent(code)}&next=/pro/onboard`}>{t('Create my professional account')}</Button>
            )}
            <p className="text-xs text-ink-muted">{t('Invitation code')}: <b>{code.toUpperCase()}</b></p>
          </>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-ink dark:text-white">{t('This invitation is not valid')}</h1>
            <p className="text-ink-muted">{t('You can still create an account; you just will not get the free month.')}</p>
            <Button href="/register?next=/pro/onboard">{t('Create an account')}</Button>
          </>
        )}
      </Card>
    </div>
  );
}
