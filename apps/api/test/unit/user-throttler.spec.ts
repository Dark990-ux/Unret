import { UserThrottlerGuard } from '../../src/common/user-throttler.guard';

/** Phones on the same mobile network share one IP address: renewing a session is counted per session. */
const tracker = (req: Record<string, unknown>) => (UserThrottlerGuard.prototype as any).getTracker.call({}, req);

describe('rate-limit tracking', () => {
  it('counts session renewals per session, not per shared IP address', async () => {
    const a = await tracker({ ip: '10.0.0.1', originalUrl: '/api/v1/auth/refresh', body: { refreshToken: 'key-a' }, headers: {} });
    const b = await tracker({ ip: '10.0.0.1', originalUrl: '/api/v1/auth/refresh', body: { refreshToken: 'key-b' }, headers: {} });
    const web = await tracker({ ip: '10.0.0.1', originalUrl: '/api/v1/auth/refresh', body: {}, headers: { cookie: 'x=1; unret_session=key-c' } });
    expect(a).toMatch(/^r:/);
    expect(new Set([a, b, web]).size).toBe(3);
    expect(a).not.toContain('key-a');
  });

  it('other requests from visitors are counted per IP address', async () => {
    expect(await tracker({ ip: '10.0.0.1', originalUrl: '/api/v1/auth/login', body: { refreshToken: 'key-a' }, headers: {} })).toBe('10.0.0.1');
    expect(await tracker({ ip: '10.0.0.1', originalUrl: '/api/v1/auth/refresh', body: {}, headers: {} })).toBe('10.0.0.1');
  });
});
