// Spotlight-Zähler: wie oft stand welcher Spielercharakter heute Abend im
// Mittelpunkt? Gespeichert in campaign_meta.spotlight.

export const SPOTLIGHT_META_KEY = 'spotlight';

export function leseSpotlight(roh) {
  let d = null;
  try { d = typeof roh === 'string' && roh ? JSON.parse(roh) : null; } catch { d = null; }
  const zaehler = {};
  for (const [id, n] of Object.entries(d?.zaehler || {})) {
    if (Number.isInteger(n) && n > 0) zaehler[id] = n;
  }
  return { seit: typeof d?.seit === 'string' ? d.seit : null, zaehler };
}

export const schreibeSpotlight = (s) => JSON.stringify(s);

export function zaehle(s, charId, jetzt = new Date().toISOString()) {
  return { seit: s.seit || jetzt, zaehler: { ...s.zaehler, [charId]: (s.zaehler[charId] || 0) + 1 } };
}

/**
 * Anteile je Charakter, dazu wer zuletzt am wenigsten dran war. Ohne
 * einen einzigen Zähler ist niemand "zu kurz gekommen".
 * @returns {{zeilen: Array<{id: number, name: string, n: number, anteil: number}>, zuKurz: string[]}}
 */
export function auswertung(s, charaktere) {
  const zeilen = (charaktere || []).map((c) => ({ id: c.id, name: c.name, n: s.zaehler[c.id] || 0 }));
  const summe = zeilen.reduce((a, z) => a + z.n, 0);
  const mit = zeilen.map((z) => ({ ...z, anteil: summe ? z.n / summe : 0 }));
  if (summe === 0 || zeilen.length < 2) return { zeilen: mit, zuKurz: [] };
  const min = Math.min(...zeilen.map((z) => z.n));
  return { zeilen: mit, zuKurz: zeilen.filter((z) => z.n === min).map((z) => z.name) };
}
