'use client';

import { ShieldCheck } from 'lucide-react';
import { useT } from '@/lib/i18n';

/** Shown where people sign in or sign up: we never ask for passwords or personal details outside the app. */
export function SecurityNotice({ className = '' }: { className?: string }) {
  const { t } = useT();
  return (
    <aside aria-label={t('Your safety')} className={`flex gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-950 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-50 ${className}`}>
      <ShieldCheck className="mt-0.5 h-5 w-5 flex-none text-emerald-700 dark:text-emerald-300" aria-hidden />
      <div>
        <p className="font-semibold">{t('UNRET will never ask for your password or personal details')}</p>
        <p className="mt-0.5 leading-snug">{t('Not by phone, email, SMS or chat. Type your password only on this page. Your data travels over a secure connection and is kept protected.')}</p>
      </div>
    </aside>
  );
}
