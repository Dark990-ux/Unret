'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/errors';

/** Reports errors that no page caught (scripts, promises) to Administration → Errors. */
export function ErrorReporter() {
  useEffect(() => {
    const onError = (e: ErrorEvent) => {
      // Browser extensions and cross-origin scripts only say "Script error." — nothing useful to fix.
      if (!e.error && /^Script error\.?$/.test(e.message)) return;
      reportError(e.error ?? e.message);
    };
    const onRejection = (e: PromiseRejectionEvent) => reportError(e.reason, undefined, { kind: 'unhandledrejection' });
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => { window.removeEventListener('error', onError); window.removeEventListener('unhandledrejection', onRejection); };
  }, []);
  return null;
}
