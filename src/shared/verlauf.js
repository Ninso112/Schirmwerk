// Verlauf eines Eintrags aus dem Changelog: welche Felder sich wann wie
// geändert haben.

// Technische Felder, die im Verlauf niemanden interessieren.
const UNINTERESSANT = new Set(['id', 'created_at', 'updated_at', 'sort_order']);

const alsObjekt = (roh) => {
  if (roh && typeof roh === 'object') return roh;
  try { return roh ? JSON.parse(roh) : null; } catch { return null; }
};

/** Wert lesbar machen: Listen und Objekte als kurzer Text, lange Texte gekürzt. */
export function anzeigeWert(wert, max = 140) {
  if (wert == null || wert === '') return '—';
  let text = typeof wert === 'object' ? JSON.stringify(wert) : String(wert);
  // JSON-Spalten kommen als Text an; gleich aussehen lassen wie Objekte.
  if (typeof wert === 'string' && /^[[{]/.test(wert.trim())) {
    try { text = JSON.stringify(JSON.parse(wert)); } catch { /* bleibt Text */ }
  }
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * @param {{action: string, old_value: any, new_value: any}} eintrag Changelog-Zeile
 * @returns {Array<{feld: string, alt: string, neu: string}>} geänderte Felder (nur bei update)
 */
export function feldAenderungen(eintrag) {
  if (eintrag?.action !== 'update') return [];
  const alt = alsObjekt(eintrag.old_value) || {};
  const neu = alsObjekt(eintrag.new_value) || {};
  return Object.keys(neu)
    .filter((feld) => !UNINTERESSANT.has(feld))
    .map((feld) => ({ feld, alt: anzeigeWert(alt[feld]), neu: anzeigeWert(neu[feld]) }))
    .filter((a) => a.alt !== a.neu);
}
