import type { MetadataRoute } from 'next';
import { SITE_URL } from '@/lib/seo';

/** Search engines may read public pages; account and admin pages stay out. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/api/', '/dashboard', '/messages', '/settings', '/jobs', '/requests', '/pro/', '/notifications', '/payments', '/saved', '/verify-phone', '/verify-email', '/reset-password', '/unsubscribe', '/r/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  };
}
