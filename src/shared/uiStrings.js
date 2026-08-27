// Leichtgewichtige i18n-Implementierung.
// Verwaltet Strings fuer mehrere Sprachen mit React-Hook und
// localStorage-Persistenz. Genug fuer die meisten UI-Texte; eine
// vollstaendige Loesung mit react-intl waere Overkill fuer diesen
// Anwendungsfall.

const STORAGE_KEY = 'schirmwerk.locale';

/**
 * @typedef {'de'|'en'} Locale
 */

const TRANSLATIONS = {
  de: {
    save: 'Speichern',
    cancel: 'Abbrechen',
    delete: 'Löschen',
    edit: 'Bearbeiten',
    new: 'Neu',
    back: 'Zurück',
    close: 'Schließen',
    confirm: 'Bestätigen',
    loading: 'Lade…',
    saving: 'Speichere…',
    empty: 'Noch nichts vorhanden.',
    yes: 'Ja',
    no: 'Nein',
    search: 'Suche',
  },
  en: {
    save: 'Save',
    cancel: 'Cancel',
    delete: 'Delete',
    edit: 'Edit',
    new: 'New',
    back: 'Back',
    close: 'Close',
    confirm: 'Confirm',
    loading: 'Loading…',
    saving: 'Saving…',
    empty: 'Nothing here yet.',
    yes: 'Yes',
    no: 'No',
    search: 'Search',
  },
};

const DEFAULT_LOCALE = 'de';
const SUPPORTED = Object.keys(TRANSLATIONS);

/** @returns {Locale} */
function readStoredLocale() {
  if (typeof window === 'undefined') return DEFAULT_LOCALE;
  try {
    const stored = window.localStorage?.getItem(STORAGE_KEY);
    if (stored && SUPPORTED.includes(stored)) return stored;
  } catch { /* ignore */ }
  return DEFAULT_LOCALE;
}

function writeStoredLocale(locale) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(STORAGE_KEY, locale);
  } catch { /* ignore */ }
}

/** @type {Locale} */
let currentLocale = readStoredLocale();

/** @returns {Locale} */
export function getLocale() {
  return currentLocale;
}

/**
 * @param {Locale} locale
 */
export function setLocale(locale) {
  if (!SUPPORTED.includes(locale)) return;
  currentLocale = locale;
  writeStoredLocale(locale);
  // Komponenten ueber die Aenderung benachrichtigen
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('schirmwerk:localechange', { detail: locale }));
  }
}

export const SUPPORTED_LOCALES = SUPPORTED;

/**
 * @param {string} key
 * @param {Locale} [locale]
 * @returns {string}
 */
export function t(key, locale) {
  const dict = TRANSLATIONS[locale || currentLocale] || TRANSLATIONS[DEFAULT_LOCALE];
  return dict[key] || TRANSLATIONS[DEFAULT_LOCALE][key] || String(key);
}
