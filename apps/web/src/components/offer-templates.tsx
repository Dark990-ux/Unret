'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Alert, Button, Input, cx } from './ui-exports';
import { api } from '@/lib/api';
import { durationLabel, majorToMinor, money } from '@/lib/format';
import { useApi } from '@/lib/hooks';
import { useT } from '@/lib/i18n';

export type OfferTemplate = {
  id: string; name: string; categoryId: string | null; categoryName: string | null; priceMinor: number; priceType: 'FIXED' | 'ESTIMATED'; description: string;
  materialsIncluded: boolean; materialsNote: string | null; additionalExpenses: string | null; depositPercent: number | null; depositNote: string | null;
  durationMinutes: number | null; message: string | null; useCount: number; lastUsedAt: string | null;
};
/** The offer form's fields a template fills (strings, as in the form). */
export type TemplateFields = { price: string; priceType: string; description: string; materialsIncluded: boolean; materialsNote: string; additionalExpenses: string; depositPercent: string; depositNote: string; message?: string };

export const fieldsFromTemplate = (x: OfferTemplate): TemplateFields => ({
  price: String(x.priceMinor / 100), priceType: x.priceType, description: x.description, materialsIncluded: x.materialsIncluded,
  materialsNote: x.materialsNote ?? '', additionalExpenses: x.additionalExpenses ?? '', depositPercent: x.depositPercent ? String(x.depositPercent) : '', depositNote: x.depositNote ?? '',
  message: x.message ?? '',
});

/** Saved offers above the offer form: one tap fills everything, then "Send offer". */
export function TemplateChips({ requestId, currency, selected, onPick }: { requestId: string; currency: string; selected: string | null; onPick: (x: OfferTemplate) => void }) {
  const { t, intl } = useT();
  const list = useApi<OfferTemplate[]>('/offer-templates', { requestId });
  if (!list.data) return null;
  return (
    <div className="space-y-2 rounded-xl bg-surface-sunk p-3 dark:bg-white/5" data-testid="template-chips">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium text-ink dark:text-white">📋 {t('Your templates')}</span>
        <Link href="/pro/templates" className="text-brand-700 hover:underline dark:text-brand-300">{list.data.length ? t('Manage') : t('What are templates?')}</Link>
      </div>
      {!list.data.length ? (
        <p className="text-xs text-ink-muted">{t('Save offers you send often (e.g. “Socket replacement – 150 lei + materials”) and fill this form in one tap. Use “Save as template” below.')}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {list.data.map((x) => (
            <button key={x.id} type="button" onClick={() => onPick(x)} aria-pressed={selected === x.id} title={x.description}
              className={cx('rounded-lg border px-3 py-1.5 text-left text-sm', selected === x.id ? 'border-brand-600 bg-brand-50 font-medium text-brand-800 dark:bg-brand-900/40 dark:text-white' : 'border-surface-line bg-white hover:border-brand-300 dark:border-white/15 dark:bg-transparent')}>
              {x.name} · <span className="tabular-nums">{x.priceType === 'ESTIMATED' ? '~' : ''}{money(x.priceMinor, currency, intl)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "💾 Save as template" next to the offer form's send button. */
export function SaveAsTemplate({ fields, categoryId, durationMinutes, onSaved }: { fields: TemplateFields; categoryId?: string | null; durationMinutes?: number | null; onSaved?: () => void }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const ready = !!fields.price && fields.description.trim().length >= 10;
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      await api('/offer-templates', { body: templateBody(fields, name.trim() || fields.description.trim().slice(0, 40), categoryId, durationMinutes) });
      setMsg({ ok: true, text: t('Saved. Next time pick it above the form.') }); setOpen(false); setName(''); onSaved?.();
    } catch (e) { setMsg({ ok: false, text: t((e as Error).message) }); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-2" data-testid="save-template">
      {!open ? (
        <button type="button" disabled={!ready} onClick={() => setOpen(true)} className="text-sm text-brand-700 hover:underline disabled:cursor-not-allowed disabled:text-ink-muted disabled:no-underline dark:text-brand-300">
          💾 {t('Save as template')}
        </button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Template name, e.g. Socket replacement')} maxLength={60} className="max-w-xs" autoFocus />
          <Button type="button" size="sm" variant="outline" onClick={save} loading={busy}>{t('Save template')}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>{t('Cancel')}</Button>
        </div>
      )}
      {msg && <Alert tone={msg.ok ? 'green' : 'red'}>{msg.text}</Alert>}
    </div>
  );
}

export const templateBody = (f: TemplateFields, name: string, categoryId?: string | null, durationMinutes?: number | null) => ({
  name, categoryId: categoryId || undefined, priceMinor: majorToMinor(f.price), priceType: f.priceType, description: f.description.trim(), materialsIncluded: f.materialsIncluded,
  materialsNote: f.materialsNote || undefined, additionalExpenses: f.additionalExpenses || undefined,
  depositPercent: f.depositPercent ? Number(f.depositPercent) : undefined, depositNote: f.depositPercent && f.depositNote ? f.depositNote : undefined,
  durationMinutes: durationMinutes || undefined, message: f.message || undefined,
});

export const templateSummary = (x: OfferTemplate, t: (s: string, v?: Record<string, string | number>) => string) =>
  [x.materialsIncluded ? t('materials included') : t('materials extra'), x.durationMinutes ? durationLabel(x.durationMinutes, t) : null, x.depositPercent ? t('{n}% deposit', { n: x.depositPercent }) : null].filter(Boolean).join(' · ');
