import { ADMIN_ROLE_PERMISSIONS, checkIban, formatMoney, hasAdminPermission } from '@unret/shared';

describe('IBAN check', () => {
  it('accepts a valid Romanian IBAN, with spaces', () => expect(checkIban('RO49 AAAA 1B31 0075 9384 0000')).toMatchObject({ valid: true, country: 'RO' }));
  it('rejects a wrong check digit', () => expect(checkIban('RO48AAAA1B31007593840000').valid).toBe(false));
  it('rejects nonsense', () => expect(checkIban('hello').valid).toBe(false));
});

describe('money', () => {
  it('formats bani as lei', () => expect(formatMoney(15050, 'RON', 'en-GB')).toMatch(/150\.50/));
  it('missing amount → dash', () => expect(formatMoney(null, 'RON')).toBe('—'));
});

describe('admin roles', () => {
  it('Owner can do everything', () => expect(hasAdminPermission('OWNER', 'team.manage')).toBe(true));
  it('Support handles tickets but cannot manage coupons or the team', () => {
    expect(hasAdminPermission('SUPPORT', 'tickets.manage')).toBe(true);
    expect(hasAdminPermission('SUPPORT', 'coupons.manage')).toBe(false);
    expect(hasAdminPermission('SUPPORT', 'team.manage')).toBe(false);
  });
  it('every role can see the dashboard and tickets', () => {
    for (const role of Object.keys(ADMIN_ROLE_PERMISSIONS)) expect(hasAdminPermission(role, 'tickets.manage')).toBe(true);
  });
  it('no role → nothing', () => expect(hasAdminPermission(null, 'dashboard.view')).toBe(false));
});
