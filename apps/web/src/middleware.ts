import { NextRequest, NextResponse } from 'next/server';

/**
 * Content-Security-Policy: the browser runs only the site's own scripts (each page gets a one-time code, the
 * "nonce", that Next.js adds to its scripts), sends data only to this site, and shows images and sounds only
 * from this site and the UNRET API. A script slipped into a page by an attacker would not run.
 */
function apiOrigin() {
  try { return new URL(process.env.PUBLIC_API_URL || 'http://localhost:4000').origin; } catch { return ''; }
}

export function middleware(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== 'production';
  const api = apiOrigin();
  const https = req.nextUrl.protocol === 'https:' || req.headers.get('x-forwarded-proto') === 'https';
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${api}`,
    `media-src 'self' blob: ${api}`,
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ['upgrade-insecure-requests'] : []),
  ].join('; ');

  const headers = new Headers(req.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp); // Next.js reads the nonce from here for its own scripts
  const res = NextResponse.next({ request: { headers } });
  res.headers.set('Content-Security-Policy', csp);
  return res;
}

export const config = {
  matcher: [{
    // Pages only: not the API proxy, live updates, built files or the service worker.
    source: '/((?!api/|socket\\.io|_next/static|_next/image|sw\\.js|offline\\.html|manifest\\.webmanifest|favicon|icon|robots\\.txt|sitemap\\.xml).*)',
    missing: [{ type: 'header', key: 'next-router-prefetch' }, { type: 'header', key: 'purpose', value: 'prefetch' }],
  }],
};
