/** The numbers and checklist on the Account tab (GET /users/me/summary). */
export interface AccountSummary {
  memberSince: string;
  requests: { open: number; drafts: number };
  jobs: { active: number; completed: number };
  professionals: { hired: number; saved: number };
  reviews: { written: number; toWrite: number };
  paid: { amountMinor: number; currency: string };
  addresses: number;
  alerts: number;
  security: { twoFactor: boolean; passkeys: number; phoneVerified: boolean; emailVerified: boolean };
  profile: { photo: boolean; city: boolean };
}

export type SettingsSection = 'profile' | 'addresses' | 'notifications' | 'security' | 'privacy';

/** Steps that make an account complete and safe, in the order we suggest them. */
export function profileSteps(s: AccountSummary): { done: boolean; label: string; section: SettingsSection; icon: string }[] {
  return [
    { done: s.profile.photo, label: 'Add a profile photo', section: 'profile', icon: '📷' },
    { done: s.profile.city, label: 'Choose your city', section: 'profile', icon: '🏙️' },
    { done: s.security.emailVerified, label: 'Confirm your email address', section: 'security', icon: '✉️' },
    { done: s.security.phoneVerified, label: 'Confirm your phone number', section: 'security', icon: '📱' },
    { done: s.addresses > 0, label: 'Save your home address', section: 'addresses', icon: '📍' },
    { done: s.security.twoFactor || s.security.passkeys > 0, label: 'Protect your account with two-step sign-in or a passkey', section: 'security', icon: '🛡️' },
  ];
}
