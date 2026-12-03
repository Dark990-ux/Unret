import type { Request, Response } from 'express';
import { isProduction } from '../../common/production-check';

/**
 * The website keeps the long-lived session key in a cookie that page scripts cannot read (HttpOnly), so a
 * malicious script on the site could not steal it. The website asks for this with the `X-Session: cookie`
 * header; the app keeps receiving the key in the response, as before (it stores it in the phone's secure storage).
 *
 * The cookie is sent only to /api/v1/auth, only from the site itself (SameSite=Strict), and the header is
 * required as well, which another site cannot add to a request.
 */
export const SESSION_COOKIE = 'unret_session';
const PATH = '/api/v1/auth';

export const wantsCookie = (req: Request) => String(req.headers['x-session'] ?? '').toLowerCase() === 'cookie';

export function cookieKey(req: Request): string | undefined {
  if (!wantsCookie(req)) return undefined;
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === SESSION_COOKIE) return decodeURIComponent(part.slice(i + 1).trim()) || undefined;
  }
  return undefined;
}

/** For the website: puts the session key in the cookie and leaves it out of the answer. */
export function deliver<T extends object>(req: Request, res: Response, tokens: T): T | Omit<T, 'refreshToken'> {
  if (!wantsCookie(req) || !('refreshToken' in tokens) || typeof tokens.refreshToken !== 'string') return tokens;
  const days = Number(process.env.JWT_REFRESH_TTL_DAYS ?? 30);
  res.cookie(SESSION_COOKIE, tokens.refreshToken, { httpOnly: true, secure: isProduction(), sameSite: 'strict', path: PATH, maxAge: days * 864e5 });
  const { refreshToken: _, ...rest } = tokens;
  return rest as Omit<T, 'refreshToken'>;
}

export function clearCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, { httpOnly: true, secure: isProduction(), sameSite: 'strict', path: PATH });
}
