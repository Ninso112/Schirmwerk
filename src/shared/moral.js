// Moral der Gegner im Kampf. Das Grundregelwerk kennt keine Moral-Regel;
// das hier ist eine Hilfe für die Spielleitung: Fällt die Hälfte der
// Gegner oder ihr Anführer, schlägt der Tracker eine Probe vor. Gewürfelt
// wird wie jede Probe, W100 gegen einen Moralwert.

import { evaluateW100Detailed } from './dice.js';

export const MORAL_STANDARD = 50;
/** Abzug, wenn der Anführer gefallen ist. */
export const MORAL_ANFUEHRER_ABZUG = 20;

const ANFUEHRER = /anführer|anfuehrer|hauptmann|boss|leader|kommandant|häuptling/i;

const stehtNoch = (p) => p.hp_max <= 0 || p.hp_current > 0;

/** Ist dieser Gegner ein Anführer? Über die Rolle des NSC. */
export function istAnfuehrer(teilnehmer, npcs = []) {
  const rolle = teilnehmer.role ?? npcs.find((n) => n.id === teilnehmer.id)?.role ?? '';
  return ANFUEHRER.test(String(rolle));
}

/**
 * Hat eine LP-Änderung einen Anlass für eine Moral-Probe geschaffen?
 * Nur Übergänge zählen — wer schon unter der Hälfte ist, bekommt nicht
 * bei jedem weiteren Treffer erneut eine Probe vorgeschlagen.
 * @returns {{grund: 'haelfte'|'anfuehrer', wert: number}|null}
 */
export function moralAnlass(vorher, nachher, npcs = []) {
  const gegner = (liste) => liste.filter((p) => !p.isPlayer);
  const alt = gegner(vorher);
  const neu = gegner(nachher);
  if (neu.length < 2) return null;

  const gefallenerAnfuehrer = neu.some((p) => {
    const frueher = alt.find((a) => a.id === p.id);
    return frueher && stehtNoch(frueher) && !stehtNoch(p) && istAnfuehrer(p, npcs);
  });
  if (gefallenerAnfuehrer) return { grund: 'anfuehrer', wert: MORAL_STANDARD - MORAL_ANFUEHRER_ABZUG };

  const haelfte = (liste) => liste.filter(stehtNoch).length * 2 <= liste.length;
  if (!haelfte(alt) && haelfte(neu) && neu.some(stehtNoch)) return { grund: 'haelfte', wert: MORAL_STANDARD };
  return null;
}

/**
 * Wertet eine Moral-Probe aus: Erfolg = die Gegner halten stand.
 * @returns {{wurf: number, kind: string, haelt: boolean}}
 */
export function moralProbe(wert, wurf) {
  const { kind } = evaluateW100Detailed(wurf, wert);
  return { wurf, kind, haelt: kind === 'success' || kind === 'criticalSuccess' };
}
