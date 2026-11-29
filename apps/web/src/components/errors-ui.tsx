import { Globe, Server, Smartphone } from 'lucide-react';

/** Labels shared by the admin error pages. */
export const SOURCE: Record<string, [string, React.ReactNode]> = {
  api: ['Server', <Server key="s" className="h-4 w-4" />],
  web: ['Website', <Globe key="w" className="h-4 w-4" />],
  app: ['App', <Smartphone key="a" className="h-4 w-4" />],
};
export const ERROR_STATUS: Record<string, [string, string]> = {
  OPEN: ['To fix', 'bg-red-100 text-red-800 dark:bg-red-500/15 dark:text-red-200'],
  RESOLVED: ['Fixed', 'bg-green-100 text-green-800 dark:bg-green-500/15 dark:text-green-200'],
  IGNORED: ['Ignored', 'bg-surface-sunk text-ink-muted dark:bg-white/10'],
};

