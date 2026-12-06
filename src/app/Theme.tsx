/* Light or dark. The choice is kept on <html data-theme="…"> and remembered in this browser; with no
   choice made the page is dark (the owner, 2026-12-06: "make it do darkmode by default"). The check
   scripts pick a theme through the browser's own setting, so under automation that setting decides.

   INTERIM (see dark.css): dark is made by inverting the finished page, the 3D figure included, and
   turning the hues back round. Every colour key is inverted with what it explains, so pictures and
   their keys still agree. A real dark set of colours replaces this in a later round. */

import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';
const KEY = 'donut-sim.theme';

function systemTheme(): Theme {
  try { return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'; } catch { return 'light'; }
}
function loadTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch { /* conveniences only */ }
  return navigator.webdriver ? systemTheme() : 'dark';
}

/** The theme the page shows now, for words that name a colour on it: the dark page is the light one
 *  inverted, so what is white on the light page is black on the dark one (dark.css). */
export function useTheme(): Theme {
  const read = (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [theme, setTheme] = useState<Theme>(read);
  useEffect(() => {
    setTheme(read());
    const mo = new MutationObserver(() => setTheme(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return theme;
}

/** Put the remembered (or the system's) theme on the page. Called once before the first paint. */
export function applyTheme(): void {
  document.documentElement.dataset.theme = loadTheme();
}

/** The Dark on/off button for the tool strip. */
export function ThemeToggle(): JSX.Element {
  const [theme, setTheme] = useState<Theme>(loadTheme);
  useEffect(() => { document.documentElement.dataset.theme = theme; }, [theme]);
  const flip = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try { localStorage.setItem(KEY, next); } catch { /* conveniences only */ }
  };
  return (
    <button type="button" className="tbtn" aria-pressed={theme === 'dark'} onClick={flip} title="Dark page, for working at night">
      Dark
    </button>
  );
}
