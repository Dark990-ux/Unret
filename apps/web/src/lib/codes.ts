/**
 * Words for codes stored in the database (payment methods, report targets, verification types…), so admin
 * pages never show raw codes like TRANSFER or QUALIFICATION. Each word is an English key: translate it with t().
 */
export const PAYMENT_METHOD_WORDS: Record<string, string> = { PLATFORM: 'Through UNRET', CASH: 'Cash', TRANSFER: 'Card / bank transfer', CARD_TRANSFER: 'Card / bank transfer' };
export const PAYMENT_PROVIDER_WORDS: Record<string, string> = { stripe: 'Stripe', mock: 'Simulated payments', manual: 'Recorded by hand' };
export const VERIFICATION_TYPE_WORDS: Record<string, string> = { IDENTITY: 'Identity', BUSINESS: 'Business', QUALIFICATION: 'Qualification', ADDITIONAL: 'Additional' };
export const REPORT_TARGET_WORDS: Record<string, string> = { PROFILE: 'Professional profile', USER: 'User', REQUEST: 'Request', REVIEW: 'Review', MESSAGE: 'Message' };
export const ROLE_WORDS: Record<string, string> = { USER: 'User', ADMIN: 'Administrator', OWNER: 'Owner', SUPPORT: 'Support', MODERATOR: 'Moderator', FINANCE: 'Finance' };
export const ACCOUNT_TYPE_WORDS: Record<string, string> = { INDIVIDUAL: 'Individual', COMPANY: 'Company', TEAM_MEMBER: 'Team member' };

export const ENTITY_WORDS: Record<string, string> = {
  User: 'User', Job: 'Job', Payment: 'Payment', Offer: 'Offer', ServiceRequest: 'Request', ProfessionalProfile: 'Professional profile', Review: 'Review',
  Coupon: 'Coupon', Referral: 'Invitation', Conversation: 'Conversation', SupportTicket: 'Support ticket', PlanInvoice: 'Plan invoice',
  ProfessionalSubscription: 'Plan', PayoutAccount: 'Payout account', SavedAddress: 'Saved address', OfferTemplate: 'Offer template', ErrorGroup: 'Error',
};

const ALL: Record<string, string> = { ...ACCOUNT_TYPE_WORDS, ...VERIFICATION_TYPE_WORDS, ...PAYMENT_METHOD_WORDS };

/** A code as words: the known word, else "SOME_CODE" → "Some code". */
export function codeWord(code: string, words: Record<string, string> = ALL): string {
  if (words[code]) return words[code];
  if (/^[A-Z][A-Z0-9_]*$/.test(code) && (code.length > 3 || code.includes('_'))) return code.charAt(0) + code.slice(1).toLowerCase().replace(/_/g, ' ');
  return code;
}

/** "accountType" → "Account type". */
export const keyWords = (k: string) => { const s = k.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_.]/g, ' ').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); };
