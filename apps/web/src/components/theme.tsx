'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cx } from './ui-exports';
import { useT } from '@/lib/i18n';

export type ThemeChoice = 'system' | 'light' | 'dark';
const KEY = 'unret.theme';

/**
 * Runs in <head> before the page is shown, so a dark page never flashes white: the saved choice, or the
 * device setting for "Automatic".
 */
export const THEME_SCRIPT = `(function(){try{var c=localStorage.getItem('${KEY}')||'system';var d=c==='dark'||(c==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);var r=document.documentElement;r.classList.toggle('dark',d);r.style.colorScheme=d?'dark':'light';}catch(e){}})();`;

function read(): ThemeChoice {
  try { const v = localStorage.getItem(KEY); return v === 'light' || v === 'dark' ? v : 'system'; } catch { return 'system'; }
}
function apply(choice: ThemeChoice) {
  const dark = choice === 'dark' || (choice === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
}

/** The person's choice (Automatic / Light / Dark), saved in this browser. "Automatic" follows the device. */
export function useThemeChoice() {
  const [choice, setChoice] = useState<ThemeChoice>('system');
  useEffect(() => {
    setChoice(read());
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystem = () => { if (read() === 'system') apply('system'); };
    const onOther = () => { setChoice(read()); apply(read()); };
    mq.addEventListener('change', onSystem);
    window.addEventListener('unret:theme', onOther);
    window.addEventListener('storage', onOther);
    return () => { mq.removeEventListener('change', onSystem); window.removeEventListener('unret:theme', onOther); window.removeEventListener('storage', onOther); };
  }, []);
  const set = (c: ThemeChoice) => {
    try { if (c === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); } catch { /* private mode */ }
    setChoice(c); apply(c);
    window.dispatchEvent(new Event('unret:theme'));
  };
  return [choice, set] as const;
}

const OPTIONS: { value: ThemeChoice; label: string; Icon: typeof Sun }[] = [
  { value: 'system', label: 'Automatic', Icon: Monitor },
  { value: 'light', label: 'Light', Icon: Sun },
  { value: 'dark', label: 'Dark', Icon: Moon },
];

/** Three-way switch: Automatic / Light / Dark. */
export function ThemeSwitch({ compact }: { compact?: boolean }) {
  const { t } = useT();
  const [choice, set] = useThemeChoice();
  return (
    <div role="radiogroup" aria-label={t('Appearance')} className="inline-flex rounded-lg border border-surface-line p-0.5 dark:border-white/15" data-testid="theme-switch">
      {OPTIONS.map(({ value, label, Icon }) => (
        <button key={value} type="button" role="radio" aria-checked={choice === value} title={t(label)} onClick={() => set(value)}
          className={cx('inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm', choice === value ? 'bg-brand-700 text-white' : 'text-ink-soft hover:text-ink dark:text-white/70 dark:hover:text-white')}>
          <Icon className="h-4 w-4" />{!compact && t(label)}
        </button>
      ))}
    </div>
  );
}

/** One button for the header (signed out): switches between light and dark. */
export function ThemeButton() {
  const { t } = useT();
  const [choice, set] = useThemeChoice();
  const [dark, setDark] = useState(false);
  useEffect(() => { setDark(document.documentElement.classList.contains('dark')); }, [choice]);
  return (
    <button type="button" onClick={() => set(dark ? 'light' : 'dark')} aria-label={dark ? t('Light') : t('Dark')} title={dark ? t('Light') : t('Dark')}
      className="hidden rounded-lg p-2 text-ink-soft hover:text-ink sm:inline-flex dark:text-white/70 dark:hover:text-white" data-testid="theme-button">
      {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
