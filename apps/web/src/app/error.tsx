'use client';

import { useEffect } from 'react';
import { Button, Container } from '@/components/ui-exports';
import { reportError } from '@/lib/errors';
import { useT } from '@/lib/i18n';

/** Shown when a page crashes; the error is reported so the team can fix it. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const { t } = useT();
  useEffect(() => { reportError(error, undefined, error.digest ? { digest: error.digest } : undefined); }, [error]);
  return (
    <Container className="py-20 text-center">
      <div className="text-5xl">🛠️</div>
      <h1 className="mt-4 text-2xl font-semibold text-ink dark:text-white">{t('Something went wrong on this page')}</h1>
      <p className="mx-auto mt-2 max-w-md text-ink-muted">{t('We were told about it automatically and will fix it. Try again, or go back to the home page.')}</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={reset}>{t('Try again')}</Button>
        <Button variant="outline" href="/">{t('Home')}</Button>
      </div>
    </Container>
  );
}
