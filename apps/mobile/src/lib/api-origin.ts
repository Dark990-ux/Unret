export const API_ORIGIN = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

/**
 * The website's address, for links (terms, privacy, sharing a profile). EXPO_PUBLIC_WEB_URL when set; otherwise the
 * server address: on an UNRET server the website and the API share one address (docs/share-the-app.md).
 */
export const WEB_ORIGIN = (process.env.EXPO_PUBLIC_WEB_URL || (/^https:\/\//.test(API_ORIGIN) ? API_ORIGIN : 'https://unret.ro')).replace(/\/$/, '');
