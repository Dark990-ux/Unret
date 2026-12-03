import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Footer, SiteHeader } from '@/components/shell';
import { Providers } from './providers';
import { ConnectionBanner } from '@/components/connection-banner';
import { NotificationToasts } from '@/components/notify';
import { ErrorReporter } from '@/components/error-reporter';
import { ConsentBanner } from '@/components/consent';
import { THEME_SCRIPT } from '@/components/theme';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'UNRET — Find trusted professionals', template: '%s · UNRET' },
  description: 'UNRET connects customers with independent professionals and service companies. Post a request, compare offers, hire with confidence.',
  manifest: '/manifest.webmanifest',
  applicationName: 'UNRET',
};

export const viewport: Viewport = { themeColor: '#2b2fd6', width: 'device-width', initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The page's one-time script code (see middleware.ts): the inline theme script must carry it to run.
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        {/* Light or dark before the page is shown (no white flash). */}
        <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="flex min-h-screen flex-col">
        <Providers>
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2">Skip to content</a>
          <SiteHeader />
          <main id="main" className="flex-1">{children}</main>
          <Footer />
          <NotificationToasts />
          <ErrorReporter />
          <ConsentBanner />
          <ConnectionBanner />
        </Providers>
      </body>
    </html>
  );
}
