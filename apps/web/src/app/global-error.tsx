'use client';

import { useEffect } from 'react';
import { reportError } from '@/lib/errors';

/** Last resort when even the page frame crashes (no providers available here, so plain HTML in both languages). */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { reportError(error, undefined, { level: 'global', digest: error.digest }); }, [error]);
  return (
    <html lang="ro">
      <body style={{ fontFamily: 'system-ui, sans-serif', display: 'grid', placeItems: 'center', minHeight: '100vh', margin: 0, background: '#f6f6fb', color: '#14143a', textAlign: 'center' }}>
        <div>
          <div style={{ fontSize: 48 }}>🛠️</div>
          <h1 style={{ fontSize: 22 }}>Ceva nu a mers bine · Something went wrong</h1>
          <p style={{ color: '#6e7095' }}>Am fost anunțați automat. · We were notified automatically.</p>
          <button onClick={reset} style={{ marginTop: 12, padding: '10px 18px', borderRadius: 10, border: 0, background: '#2b2fd6', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>Încearcă din nou · Try again</button>
        </div>
      </body>
    </html>
  );
}
