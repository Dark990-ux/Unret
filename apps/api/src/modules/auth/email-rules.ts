/**
 * Whether email confirmation is switched on. EMAIL_VERIFICATION=off turns it off. In production it only works once
 * emails can be sent (SMTP_HOST), so nobody gets stuck waiting for a link that cannot arrive; in development the link
 * is shown on screen instead.
 */
export const emailCheckOn = () => process.env.EMAIL_VERIFICATION !== 'off' && (process.env.NODE_ENV !== 'production' || !!process.env.SMTP_HOST);

/** Does this person still have to confirm their email address? (Accounts without an email have nothing to confirm.) */
export const emailMissing = (u: { email?: string | null; emailVerifiedAt?: Date | null }) =>
  emailCheckOn() && !!u.email && !u.email.endsWith('@unret.invalid') && !u.emailVerifiedAt;

/** May emails other than sign-in and confirmation emails go to this address? Only once it is confirmed. */
export const emailUsable = (u: { email?: string | null; emailVerifiedAt?: Date | null }) => !!u.email && !emailMissing(u);
