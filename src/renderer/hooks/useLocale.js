// React-Hook fuer i18n: liefert die aktuelle Locale und re-rendert
// bei Wechsel. t(key) aus uiStrings.js liefert den lokalisierten String.

import { useState, useEffect, useCallback } from 'react';
import { t as tRaw, getLocale, setLocale as setLocaleRaw, SUPPORTED_LOCALES } from '../../shared/uiStrings.js';

/**
 * @returns {{
 *   locale: string,
 *   setLocale: (locale: string) => void,
 *   t: (key: string, params?: Record<string, string|number>) => string,
 *   supported: string[]
 * }}
 */
export function useLocale() {
  const [locale, setLocaleState] = useState(getLocale);

  useEffect(() => {
    const handler = (e) => setLocaleState(e.detail);
    window.addEventListener('schirmwerk:localechange', handler);
    return () => window.removeEventListener('schirmwerk:localechange', handler);
  }, []);

  const setLocale = useCallback((next) => {
    setLocaleRaw(next);
    // setLocaleRaw dispatched das Event, das unseren Listener triggert
  }, []);

  const t = useCallback((key, params) => tRaw(key, params, locale), [locale]);

  return { locale, setLocale, t, supported: SUPPORTED_LOCALES };
}

// Re-Export fuer Komponenten, die SUPPORTED_LOCALES direkt importieren
export { SUPPORTED_LOCALES };

