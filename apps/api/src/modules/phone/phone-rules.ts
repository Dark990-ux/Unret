/**
 * Whether phone confirmation is switched on. PHONE_VERIFICATION=off turns it off. In production it only works
 * once an SMS provider is connected (SMS_PROVIDER), so nobody gets stuck waiting for a code that cannot be sent;
 * in development the code is shown on screen instead.
 */
export const phoneCheckOn = () =>
  process.env.PHONE_VERIFICATION !== 'off' && (process.env.NODE_ENV !== 'production' || (!!process.env.SMS_PROVIDER && process.env.SMS_PROVIDER !== 'log'));
/** Does this person still have to confirm a phone? (Accounts older than the feature are exempt.) */
export const phoneMissing = (u: { phoneRequired?: boolean | null; phoneVerifiedAt?: Date | null }) => phoneCheckOn() && u.phoneRequired === true && !u.phoneVerifiedAt;
