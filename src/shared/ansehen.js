// Ansehen der Gruppe bei einer Fraktion: -3 (verfeindet) bis +3 (verbündet).
// Ab -2 gilt eine Fraktion als feindlich — dann warnt die App.

export const ANSEHEN_MIN = -3;
export const ANSEHEN_MAX = 3;
export const FEINDLICH_AB = -2;

export function klemmeAnsehen(wert) {
  const n = Math.round(Number(wert));
  if (!Number.isFinite(n)) return 0;
  return Math.max(ANSEHEN_MIN, Math.min(ANSEHEN_MAX, n));
}

/** Übersetzungsschlüssel der Stufe, z.B. "reputation_-3". */
export const ansehenKey = (wert) => `reputation_${klemmeAnsehen(wert)}`;

export const istFeindlich = (wert) => klemmeAnsehen(wert) <= FEINDLICH_AB;

/** Wird die Fraktion durch diese Änderung gerade feindlich? */
export const wirdFeindlich = (vorher, nachher) => !istFeindlich(vorher) && istFeindlich(nachher);
