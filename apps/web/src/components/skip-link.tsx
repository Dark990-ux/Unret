'use client';

import { useT } from '@/lib/i18n';

/** First thing keyboard users reach: jumps over the menu to the page content, in the reader's language. */
export function SkipLink() {
  const { t } = useT();
  return <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">{t('Skip to content')}</a>;
}
