'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { PhoneVerify } from '@/components/phone-verify';
import { RequireAuth } from '@/components/shell';
import { useAuth } from '@/lib/auth';
import { useT } from '@/lib/i18n';

function Inner() {
  const { t } = useT();
  const { me } = useAuth();
  const router = useRouter();
  const raw = useSearchParams().get('next') || '/dashboard';
  const next = raw.startsWith('/') ? raw : '/dashboard';
  useEffect(() => { if (me && !me.needsPhone) router.replace(next); }, [me, next, router]);
  return (
    <div className="mx-auto max-w-md space-y-4 px-4 py-12">
      <h1 className="sr-only">{t('Confirm your phone number')}</h1>
      <PhoneVerify onDone={() => router.replace(next)} />
      <p className="text-center text-sm text-ink-muted"><button className="underline" onClick={() => router.replace(next)}>{t('Later')}</button> · {t('You can look around now and confirm before posting a request or offering services.')}</p>
    </div>
  );
}

export default function Page() {
  return <RequireAuth><Suspense><Inner /></Suspense></RequireAuth>;
}
