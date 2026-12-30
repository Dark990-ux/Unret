/** Administrator roles: a small team, each person sees and does only what their job needs. */
export const AdminRole = { OWNER: 'OWNER', SUPPORT: 'SUPPORT', MODERATOR: 'MODERATOR', FINANCE: 'FINANCE' } as const;
export type AdminRole = (typeof AdminRole)[keyof typeof AdminRole];

export const ADMIN_PERMISSIONS = {
  'dashboard.view': 'See the admin dashboard',
  'tickets.manage': 'Answer support tickets',
  'users.view': 'See users and their activity',
  'users.export': 'Download the list of all accounts with their contact details',
  'users.manage': 'Help users: verify email, reset two-factor login, send password reset, message them',
  'users.suspend': 'Suspend and reactivate accounts',
  'conversations.read': 'Read conversations that are part of a case',
  'jobs.manage': 'Cancel, complete or fix jobs and requests',
  'disputes.manage': 'Resolve disputes',
  'content.moderate': 'Handle reports and reviews',
  'verifications.manage': 'Approve or reject verifications',
  'payments.view': 'See payments and payouts',
  'payments.manage': 'Refund payments and retry payouts',
  'coupons.manage': 'Create and edit discount coupons',
  'catalog.manage': 'Edit categories and countries',
  'analytics.view': 'See platform analytics',
  'fraud.view': 'See fraud signals',
  'audit.view': 'See the audit log',
  'team.manage': 'Add and remove administrators',
  'errors.view': 'See errors from the app, website and server, and mark them fixed',
  'users.edit': 'Change a person’s name, email or phone, and mark the email confirmed',
  'users.delete': 'Delete an account for good (when the person asks, or by law)',
  'users.broadcast': 'Send a message to everyone, all customers or all professionals',
  'settings.manage': 'Change site settings: beta label, notice banner, company details',
} as const;
export type AdminPermission = keyof typeof ADMIN_PERMISSIONS;

const ALL = Object.keys(ADMIN_PERMISSIONS) as AdminPermission[];
export const ADMIN_ROLE_PERMISSIONS: Record<AdminRole, AdminPermission[]> = {
  OWNER: ALL,
  SUPPORT: ['dashboard.view', 'tickets.manage', 'users.view', 'users.manage', 'conversations.read', 'jobs.manage', 'disputes.manage', 'payments.view'],
  MODERATOR: ['dashboard.view', 'tickets.manage', 'users.view', 'users.manage', 'users.suspend', 'conversations.read', 'jobs.manage', 'content.moderate', 'verifications.manage', 'fraud.view'],
  FINANCE: ['dashboard.view', 'tickets.manage', 'users.view', 'disputes.manage', 'payments.view', 'payments.manage', 'coupons.manage', 'analytics.view'],
};

export const ADMIN_ROLE_LABELS: Record<AdminRole, { name: string; description: string }> = {
  OWNER: { name: 'Owner', description: 'Full access, including the admin team.' },
  SUPPORT: { name: 'Support', description: 'Tickets, helping users, jobs and disputes.' },
  MODERATOR: { name: 'Moderator', description: 'Reports, reviews, verifications and account safety.' },
  FINANCE: { name: 'Finance', description: 'Payments, refunds, payouts, coupons and analytics.' },
};

export function hasAdminPermission(role: string | null | undefined, permission: AdminPermission): boolean {
  return !!role && (ADMIN_ROLE_PERMISSIONS[role as AdminRole] ?? []).includes(permission);
}
