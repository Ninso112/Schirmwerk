// Leichtgewichtige i18n-Implementierung.
// Verwaltet Strings für mehrere Sprachen mit React-Hook und
// localStorage-Persistenz. Genug für die meisten UI-Texte; eine
// vollständige Lösung mit react-intl wäre Overkill für diesen
// Anwendungsfall.

import de from './locales/de.js';
import en from './locales/en.js';

const STORAGE_KEY = 'schirmwerk.locale';

/**
 * @typedef {'de'|'en'} Locale
 */

const TRANSLATIONS = { de, en };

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
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('schirmwerk:localechange', { detail: locale }));
  }
}

export const SUPPORTED_LOCALES = SUPPORTED;

/**
 * Übersetzt einen String-Key. Unterstützt Platzhalter wie {name}
 * oder {n} (analog zu IntlMessageFormat).
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @param {Locale} [locale]
 * @returns {string}
 */
export function t(key, params, locale) {
  const dict = TRANSLATIONS[locale || currentLocale] || TRANSLATIONS[DEFAULT_LOCALE];
  let str = dict[key] || TRANSLATIONS[DEFAULT_LOCALE][key] || String(key);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
    }
  }
  return str;
}

// Datenbankwerte (Status, Disposition, Kategorie, …) werden deutsch
// gespeichert und dürfen nie übersetzt zurückgeschrieben werden — sonst
// greifen Filter wie `status === 'Aktiv'` nicht mehr. enumKey() liefert
// nur den Anzeige-Key; der Wert selbst bleibt unangetastet.
const ENUM_KEYS = {
  // Szenen- und Quest-Status
  Geplant: 'statusGeplant',
  Aktiv: 'statusAktiv',
  Abgeschlossen: 'statusAbgeschlossen',
  Übersprungen: 'statusUebersprungen',
  Fehlgeschlagen: 'statusFehlgeschlagen',
  Pausiert: 'statusPausiert',
  // NPC-Disposition
  Freundlich: 'dispFreundlich',
  Neutral: 'dispNeutral',
  Feindlich: 'dispFeindlich',
  Unbekannt: 'dispUnbekannt',
  // NPC-Kategorie
  'Story-NPC': 'catStoryNpc',
  Gegner: 'catGegner',
  Statist: 'catStatist',
  // Quest-Priorität
  Niedrig: 'prioNiedrig',
  Normal: 'prioNormal',
  Kritisch: 'prioKritisch',
  // Fraktions-Gesinnung
  Gut: 'alignGut',
  'Böse': 'alignBoese',
  // Kampf-Statuseffekte
  Vergiftet: 'buffVergiftet',
  'Betäubt': 'buffBetaeubt',
  Blutend: 'buffBlutend',
  Verlangsamt: 'buffVerlangsamt',
  Geblendet: 'buffGeblendet',
  Bewusstlos: 'buffBewusstlos',
  // Skill-Kategorien
  Wissen: 'skillWissen',
  Soziales: 'skillSoziales',
  Handeln: 'skillHandeln',
  // Gegenstands-Art
  Waffe: 'catWaffe',
  'Rüstung': 'catRuestung',
  'Ausrüstung': 'catAusruestung',
  Verbrauchsgut: 'catVerbrauchsgut',
  'Schriftstück': 'catSchriftstueck',
  Wertgegenstand: 'catWertgegenstand',
  // Seltenheit
  'Gewöhnlich': 'rarGewoehnlich',
  'Ungewöhnlich': 'rarUngewoehnlich',
  Selten: 'rarSelten',
  Einzigartig: 'rarEinzigartig',
  // Ortstypen
  Ort: 'locOrt',
  Stadt: 'locStadt',
  Dorf: 'locDorf',
  Dungeon: 'locDungeon',
  Wildnis: 'locWildnis',
  'Gebäude': 'locGebaeude',
  Taverne: 'locTaverne',
  Burg: 'locBurg',
  Ruine: 'locRuine',
  Sonstiges: 'locSonstiges',
};

/**
 * Übersetzungs-Key für einen gespeicherten Enum-Wert. Unbekannte Werte
 * (z.B. aus älteren Kampagnen) fallen auf sich selbst zurück, damit sie
 * lesbar bleiben statt als Key-Name zu erscheinen.
 * @param {string} value
 * @returns {string}
 */
export function enumKey(value) {
  return Object.prototype.hasOwnProperty.call(ENUM_KEYS, value) ? ENUM_KEYS[value] : value;
}
