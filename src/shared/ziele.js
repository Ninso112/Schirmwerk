// Persönliche Ziele eines Spielercharakters (characters.ziele, JSON):
// ein Text und ein Fortschritt in Schritten. `geaendert` hält fest, wann
// sich zuletzt etwas bewegt hat — daraus zählt die App, seit wie vielen
// Abenden für ein Ziel nichts passiert ist.

const MAX_SCHRITTE = 10;

/** Zeitstempel aus SQLite ("2026-09-25 18:00:00", UTC) oder ISO. */
const zeitwert = (s) => {
  const text = String(s ?? '');
  return Date.parse(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
};

export function leseZiele(roh) {
  let liste = roh;
  if (typeof roh === 'string') { try { liste = JSON.parse(roh); } catch { liste = []; } }
  if (!Array.isArray(liste)) return [];
  return liste
    .filter((z) => z && typeof z.text === 'string' && z.text.trim())
    .map((z, i) => {
      const schritte = Math.min(MAX_SCHRITTE, Math.max(1, Math.round(Number(z.schritte)) || 3));
      return {
        id: typeof z.id === 'string' && z.id ? z.id : `z${i}`,
        text: z.text.trim(),
        schritte,
        erreicht: Math.min(schritte, Math.max(0, Math.round(Number(z.erreicht)) || 0)),
        geaendert: typeof z.geaendert === 'string' ? z.geaendert : null,
      };
    });
}

export function neuesZiel(text, jetzt = new Date().toISOString()) {
  return { id: `z${Date.parse(jetzt)}${Math.random().toString(36).slice(2, 6)}`, text: String(text).trim(), schritte: 3, erreicht: 0, geaendert: jetzt };
}

/** Fortschritt um `delta` Schritte, geklemmt; zählt als Bewegung. */
export function schritt(ziel, delta, jetzt = new Date().toISOString()) {
  return { ...ziel, erreicht: Math.min(ziel.schritte, Math.max(0, ziel.erreicht + delta)), geaendert: jetzt };
}

export const istErreicht = (ziel) => ziel.erreicht >= ziel.schritte;

/** Sitzungen, die nach der letzten Bewegung des Ziels angelegt wurden. */
export function abendeSeit(ziel, sessions) {
  const seit = zeitwert(ziel.geaendert);
  return (Array.isArray(sessions) ? sessions : [])
    .filter((s) => !Number.isFinite(seit) || zeitwert(s.created_at) > seit).length;
}

/**
 * Offene Ziele, für die seit mindestens `ab` Abenden nichts passiert ist.
 * @returns {Array<{name: string, ziel: object, abende: number}>}
 */
export function stagnierendeZiele(charaktere, sessions, ab = 3) {
  const treffer = [];
  for (const c of Array.isArray(charaktere) ? charaktere : []) {
    if (c.is_player_character === 0) continue;
    for (const ziel of leseZiele(c.ziele)) {
      if (istErreicht(ziel)) continue;
      const abende = abendeSeit(ziel, sessions);
      if (abende >= ab) treffer.push({ name: c.name, ziel, abende });
    }
  }
  return treffer.sort((a, b) => b.abende - a.abende);
}
