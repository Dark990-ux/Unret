import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Footer, SiteHeader } from '@/components/shell';
import { Providers } from './providers';
import { ConnectionBanner } from '@/components/connection-banner';
import { NotificationToasts } from '@/components/notify';
import { ErrorReporter } from '@/components/error-reporter';
import { ConsentBanner } from '@/components/consent';
import { THEME_SCRIPT } from '@/components/theme';
import { SkipLink } from '@/components/skip-link';
import { RouteTitle } from '@/components/route-title';
import { FeedbackButton, NoticeBanner } from '@/components/beta';
import './globals.css';

export const metadata: Metadata = {
  // The site opens in Romanian, so search engines and link previews get the Romanian name and description.
  title: { default: 'UNRET — Găsește profesioniști de încredere', template: '%s · UNRET' },
  description: 'UNRET te pune în legătură cu profesioniști și firme de servicii. Postezi cererea gratuit, compari oferte și alegi cu încredere.',
  manifest: '/manifest.webmanifest',
  applicationName: 'UNRET',
  // "Add to Home Screen" on iPhone and Android: opens full screen with the UNRET icon, like an app.
  icons: { icon: '/icon.svg', apple: '/apple-touch-icon.png' },
  appleWebApp: { capable: true, title: 'UNRET', statusBarStyle: 'default' },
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
          <SkipLink />
          <RouteTitle />
          <NoticeBanner />
          <SiteHeader />
          <main id="main" className="flex-1">{children}</main>
          <Footer />
          <NotificationToasts />
          <ErrorReporter />
          <FeedbackButton />
          <ConsentBanner />
          <ConnectionBanner />
        </Providers>
      </body>
    </html>
  );
}
