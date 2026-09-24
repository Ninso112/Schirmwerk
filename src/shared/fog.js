// Nebel des Krieges über der Kampagnenkarte.
//
// Gespeichert als Folge von Pinselstrichen: [x, y, r, aufdecken]. x und y
// sind Anteile von Bildbreite und -höhe (wie marker_x/y), r ein Anteil der
// Bildbreite; aufdecken ist 1 (aufdecken) oder 0 (wieder verdecken).
// Spätere Striche überdecken frühere. Ohne Strich ist alles verdeckt.
//
// ponytail: jeder Pinseltupfer ist ein Eintrag; bei zehntausenden wäre
// eine gerasterte Maske kleiner.

export const FOG_META_KEY = 'mapFog';
export const MAX_FOG_OPS = 20000;

// Ein Kreis, der jede Karte ganz abdeckt ("alles aufdecken").
export const ALLES = [0.5, 0.5, 4, 1];

/** Liest den gespeicherten Stand; Unlesbares wird zu "aus, alles verdeckt". */
export function leseNebel(roh) {
  let daten = null;
  try { daten = typeof roh === 'string' && roh ? JSON.parse(roh) : null; } catch { daten = null; }
  const ops = Array.isArray(daten?.ops)
    ? daten.ops.filter((op) => Array.isArray(op) && op.length === 4 && op.slice(0, 3).every(Number.isFinite))
    : [];
  return { enabled: daten?.enabled === true, ops: ops.slice(-MAX_FOG_OPS) };
}

export function schreibeNebel({ enabled, ops }) {
  return JSON.stringify({ enabled: Boolean(enabled), ops: (ops || []).slice(-MAX_FOG_OPS) });
}

/**
 * Liegt der Punkt (Anteile wie marker_x/y) frei? `seitenverhaeltnis` ist
 * Höhe/Breite des Bildes: r bezieht sich auf die Breite, der Abstand muss
 * deshalb in Breiteneinheiten gemessen werden.
 */
export function istAufgedeckt(ops, x, y, seitenverhaeltnis) {
  for (let i = ops.length - 1; i >= 0; i--) {
    const [ox, oy, r, aufdecken] = ops[i];
    const dx = x - ox;
    const dy = (y - oy) * seitenverhaeltnis;
    if (dx * dx + dy * dy <= r * r) return aufdecken === 1;
  }
  return false;
}
