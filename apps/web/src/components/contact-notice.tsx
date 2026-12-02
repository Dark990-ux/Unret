'use client';

import { CONTACT_PLACEHOLDER, hasContacts } from '@unret/shared';
import { useT } from '@/lib/i18n';

/** Under a text field: warns that phone numbers, emails and messenger links will be hidden. */
export function ContactHint({ text, open }: { text: string | null | undefined; open?: boolean }) {
  const { t } = useT();
  if (open || !text || !hasContacts(text)) return null;
  return <p className="mt-1 text-xs text-amber-800 dark:text-amber-300" role="status" data-testid="contact-hint">📵 {t('Phone numbers, emails and messenger links are hidden until an offer is accepted. Keeping the conversation on UNRET keeps you protected: payments, reviews and support.')}</p>;
}

/** In a chat before an accepted job: explains hidden contact details. */
export function ChatContactNotice({ typed, open, messages, justHidden }: { typed: string; open: boolean; messages: { body?: string | null }[]; justHidden: boolean }) {
  const { t } = useT();
  if (open) return null;
  const show = justHidden || hasContacts(typed) || messages.some((m) => m.body?.includes(CONTACT_PLACEHOLDER));
  if (!show) return null;
  return (
    <div className="mx-4 mb-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-500/10 dark:text-amber-200" role="status" data-testid="chat-contact-notice">
      📵 {t('Contact details appear here once an offer is accepted. Until then, talk on UNRET: your payment, reviews and our support only cover what happens here.')}
    </div>
  );
}
