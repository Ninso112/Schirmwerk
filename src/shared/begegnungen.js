// Begegnungstabellen je Ort: welche Gegner-Vorlagen (Bestiarium) hier wie
// häufig auftauchen, wahlweise nur bei Tag oder Nacht.

import { rollFormula } from './dice.js';

export const BEGEGNUNG_ZEITEN = ['immer', 'tag', 'nacht'];

// Tag im Sinne der Begegnungen: 06:00 bis vor 20:00 Spielwelt-Zeit.
const TAG_VON = 6 * 60;
const TAG_BIS = 20 * 60;

/** Nur brauchbare Zeilen; Gewicht mindestens 1. */
export function leseBegegnungen(roh) {
  let liste = roh;
  if (typeof liste === 'string') {
    try { liste = JSON.parse(liste); } catch { liste = []; }
  }
  return (Array.isArray(liste) ? liste : [])
    .filter((b) => b && Number.isInteger(b.template_id))
    .map((b) => ({
      template_id: b.template_id,
      anzahl: String(b.anzahl ?? '1').trim() || '1',
      gewicht: Math.max(1, Math.round(Number(b.gewicht) || 1)),
      zeit: BEGEGNUNG_ZEITEN.includes(b.zeit) ? b.zeit : 'immer',
    }));
}

/** Tag oder Nacht zur Spielwelt-Zeit; ohne Kalender null (dann gilt alles). */
export function tageszeitVon(minuten) {
  if (!Number.isInteger(minuten)) return null;
  const imTag = minuten % (24 * 60);
  return imTag >= TAG_VON && imTag < TAG_BIS ? 'tag' : 'nacht';
}

/**
 * Zieht gewichtet eine Begegnung, die zur Tageszeit passt.
 * @param {number|null} minuten Spielwelt-Zeit, null ohne Kalender
 * @param {() => number} zufall Zahl in [0, 1)
 */
export function waehleBegegnung(begegnungen, minuten = null, zufall = Math.random) {
  const zeit = tageszeitVon(minuten);
  const passend = begegnungen.filter((b) => b.zeit === 'immer' || zeit === null || b.zeit === zeit);
  const summe = passend.reduce((a, b) => a + b.gewicht, 0);
  if (summe === 0) return null;
  let rest = zufall() * summe;
  for (const b of passend) {
    rest -= b.gewicht;
    if (rest < 0) return b;
  }
  return passend.at(-1);
}

/** "1W4+1" wird gewürfelt, "3" genommen; höchstens 20, mindestens 1. */
export function wuerfleAnzahl(anzahl) {
  const text = String(anzahl ?? '1').trim();
  let n = Number(text);
  if (!Number.isFinite(n)) {
    try { n = rollFormula(text).total; } catch { n = 1; }
  }
  return Math.max(1, Math.min(20, Math.round(n)));
}
