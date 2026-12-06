'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Names the browser tab after the page's main heading on pages that do not name it themselves (help, search,
 * how it works…), so tabs, history and screen readers can tell pages apart. The home page keeps the site name.
 */
export function RouteTitle() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname === '/' || pathname.startsWith('/servicii')) return;
    let done = false;
    const apply = () => {
      const h1 = document.querySelector('main h1') as HTMLElement | null;
      const text = h1?.innerText.trim().replace(/\s+/g, ' ');
      if (!text) return false;
      document.title = `${text.length > 70 ? text.slice(0, 67) + '…' : text} · UNRET`;
      return true;
    };
    if (apply()) return;
    // The heading often appears after the page's data has loaded.
    const obs = new MutationObserver(() => { if (!done && apply()) { done = true; obs.disconnect(); } });
    obs.observe(document.body, { childList: true, subtree: true });
    const stop = setTimeout(() => obs.disconnect(), 8000);
    return () => { obs.disconnect(); clearTimeout(stop); };
  }, [pathname]);
  return null;
}
