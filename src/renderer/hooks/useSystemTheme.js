import { useEffect, useState } from 'react';

const QUERY = '(prefers-color-scheme: dark)';

/**
 * Beobachtet die System-Theme-Präferenz des Betriebssystems.
 * Gibt 'dark' oder 'light' zurück und aktualisiert sich, wenn der User
 * sein System-Theme umstellt.
 */
export function useSystemTheme() {
  const [systemTheme, setSystemTheme] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
    return window.matchMedia(QUERY).matches ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mql = window.matchMedia(QUERY);
    const onChange = (e) => setSystemTheme(e.matches ? 'dark' : 'light');
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  return systemTheme;
}

/**
 * Löst eine Theme-Einstellung ('dark' | 'light' | 'system') in den
 * tatsächlich anzuwendenden Wert auf.
 */
export function resolveTheme(setting, systemTheme) {
  if (setting === 'system' || setting == null) return systemTheme;
  return setting;
}
