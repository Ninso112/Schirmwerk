// Zufallstabellen: Einträge aus Freitext lesen und einen davon ziehen.
// Geteilt zwischen Würfel-Tab und KI-Werkzeug, damit beide gleich würfeln.

import { rollDie } from './dice.js';

// Gegen eingefügte Romane: eine Tabelle ist zum Würfeln da.
export const MAX_TABLE_ENTRIES = 1000;

/** Eine Zeile je Eintrag; Leerzeilen und Einrückung zählen nicht. */
export function eintraegeAusText(text) {
  return String(text ?? '')
    .split('\n')
    .map((zeile) => zeile.trim())
    .filter(Boolean)
    .slice(0, MAX_TABLE_ENTRIES);
}

/** Nur nicht-leere Texte, egal was in der Datenbank steht. */
export function gueltigeEintraege(entries) {
  return (Array.isArray(entries) ? entries : [])
    .map((e) => String(e ?? '').trim())
    .filter(Boolean);
}

/**
 * Zieht gleichverteilt einen Eintrag.
 * @returns {{wurf: number, seiten: number, text: string}|null} null bei leerer Tabelle
 */
export function wuerfleTabelle(entries) {
  const liste = gueltigeEintraege(entries);
  if (liste.length === 0) return null;
  const wurf = rollDie(liste.length);
  return { wurf, seiten: liste.length, text: liste[wurf - 1] };
}

/** Eintrag fürs Würfel-Log; Tabellenwürfe sind für die Spielleitung. */
export function tabellenLogEintrag(name, ergebnis) {
  return {
    roll_result: ergebnis.wurf,
    formula: `W${ergebnis.seiten} · ${name}`,
    outcome: ergebnis.text,
    hidden: 1,
  };
}
