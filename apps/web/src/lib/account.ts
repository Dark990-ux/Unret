import { BadgeCheck, Camera, MapPin, ShieldCheck } from 'lucide-react';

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

/** Steps that make an account complete and safe, in the order we suggest them. */
export function profileSteps(s: AccountSummary) {
  return [
    { done: s.profile.photo, label: 'Add a profile photo', href: '/settings?tab=profile', icon: Camera },
    { done: s.profile.city, label: 'Choose your city', href: '/settings?tab=profile', icon: MapPin },
    { done: s.security.emailVerified, label: 'Confirm your email address', href: '/settings?tab=security', icon: BadgeCheck },
    { done: s.security.phoneVerified, label: 'Confirm your phone number', href: '/settings?tab=security', icon: BadgeCheck },
    { done: s.addresses > 0, label: 'Save your home address', href: '/settings?tab=addresses', icon: MapPin },
    { done: s.security.twoFactor || s.security.passkeys > 0, label: 'Protect your account with two-step sign-in or a passkey', href: '/settings?tab=security', icon: ShieldCheck },
  ];
}

