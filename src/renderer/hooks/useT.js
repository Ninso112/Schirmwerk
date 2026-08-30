// Komfortabler Wrapper um useLocale, der nur die t-Funktion liefert.
// Praktisch fuer Komponenten, die nur Strings brauchen, ohne
// selbst den ganzen useLocale-Aufruf zu machen.

import { useLocale } from './useLocale.js';

/**
 * Liefert die t-Funktion der aktuellen Locale.
 * @returns {(key: string, params?: Record<string, string|number>) => string}
 */
export function useT() {
  const { t } = useLocale();
  return t;
}
