// Sicherheitswerkzeuge am Tisch: Lines (kommt nie vor), Veils (passiert
// nur ausgeblendet) und die X-Karte. Gespeichert in campaign_meta.safety,
// damit das Spielerfenster die X-Karte sieht und die KI die Grenzen kennt.

export const SICHERHEIT_META_KEY = 'safety';

export function leseSicherheit(roh) {
  let d = null;
  try { d = typeof roh === 'string' && roh ? JSON.parse(roh) : null; } catch { d = null; }
  return {
    lines: typeof d?.lines === 'string' ? d.lines : '',
    veils: typeof d?.veils === 'string' ? d.veils : '',
    xKarte: d?.xKarte === true,
  };
}

export const schreibeSicherheit = (s) => JSON.stringify(s);

/** Nicht-leere Zeilen eines Freitextfelds. */
export const zeilen = (text) => String(text || '').split('\n').map((z) => z.trim()).filter(Boolean);
