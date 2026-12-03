/**
 * The company that runs UNRET. Romanian law (Legea 365/2002, OG 21/1992) requires these details to be
 * shown on the website. Fill in the real values before launch; while a value starts with "[" the website
 * shows a visible "to complete" marker so it cannot be forgotten.
 */
export const COMPANY = {
  /** Legal name, e.g. "UNRET Services SRL" */
  legalName: '[Company name SRL]',
  /** Fiscal code (CUI / CIF), with "RO" if VAT-registered */
  cui: '[CUI]',
  /** Trade registry number, e.g. J40/1234/2026 (or the EUID) */
  tradeRegister: '[J00/0000/2026]',
  /** Registered office */
  address: '[Street, number, city, county, postal code]',
  /** Share capital, e.g. "200 lei" */
  shareCapital: '[200 lei]',
  email: 'contact@unret.ro',
  /** Data protection contact (GDPR) */
  privacyEmail: 'privacy@unret.ro',
  phone: '[+40 ...]',
  website: 'https://unret.ro',
} as const;

/** True while a company detail is still a placeholder. */
export const isPlaceholder = (v: string) => v.startsWith('[');

/** Consumer protection links required on Romanian online shops / platforms. */
export const CONSUMER_LINKS = {
  /** ANPC — Alternative Dispute Resolution (SAL), Ordinul ANPC nr. 449/2022 */
  anpcSal: 'https://anpc.ro/ce-este-sal/',
  /** ANPC — the consumer protection authority (complaints) */
  anpc: 'https://anpc.ro/',
} as const;
