// Geteilte UI-Strings.
// Vorbereitung fuer i18n: Strings, die an mehreren Stellen vorkommen,
// werden hier zentral definiert, damit spaeter ein einfacher
// t()-Wrapper sie je nach Locale ersetzen kann, ohne dass alle
// Komponenten angefasst werden muessen.

export const UI_STRINGS = Object.freeze({
  // Buttons
  save: 'Speichern',
  cancel: 'Abbrechen',
  delete: 'Löschen',
  edit: 'Bearbeiten',
  new: 'Neu',
  back: 'Zurück',
  close: 'Schließen',
  confirm: 'Bestätigen',

  // States
  loading: 'Lade…',
  saving: 'Speichere…',
  empty: 'Noch nichts vorhanden.',

  // Common
  yes: 'Ja',
  no: 'Nein',
  search: 'Suche',
});

/**
 * Holt einen String aus UI_STRINGS. Vorbereitung fuer i18n.
 * @param {keyof typeof UI_STRINGS} key
 * @returns {string}
 */
export function t(key) {
  return UI_STRINGS[key] || String(key);
}
