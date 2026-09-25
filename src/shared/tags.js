// Schlagworte (Bestiarium, Gegenstände, Gegenstands-Bibliothek) und der
// Gegenstands-Filter einer Kampagne: welche Arten von Gegenständen es in
// diesem Setting nicht gibt — in Fantasy etwa keine Schusswaffen.

/**
 * Schlagworte als kommagetrennte Liste ablegen — mit Kommas an beiden
 * Enden. So findet ein LIKE '%,fliegt,%' genau das Schlagwort und nicht
 * jedes, das es als Teilwort enthält ("fliegt" vs. "entfliegt").
 */
export function normalisiereTags(roh) {
  const liste = Array.isArray(roh) ? roh : String(roh ?? '').split(',');
  const sauber = [...new Set(
    liste.map((t) => String(t).trim().toLowerCase()).filter(Boolean),
  )].sort();
  return sauber.length ? `,${sauber.join(',')},` : '';
}

/** Umkehrung: aus der Ablageform wieder eine lesbare Liste machen. */
export function tagsAlsListe(roh) {
  return String(roh ?? '').split(',').map((t) => t.trim()).filter(Boolean);
}

export const ITEM_FILTER_META_KEY = 'itemFilter';

/** @returns {{ausgeschlossen: string[]}} */
export function leseItemFilter(roh) {
  let d = null;
  try { d = typeof roh === 'string' && roh ? JSON.parse(roh) : null; } catch { d = null; }
  return { ausgeschlossen: tagsAlsListe(normalisiereTags(Array.isArray(d?.ausgeschlossen) ? d.ausgeschlossen : [])) };
}

export const schreibeItemFilter = (f) => JSON.stringify({ ausgeschlossen: tagsAlsListe(normalisiereTags(f?.ausgeschlossen ?? [])) });

/** Schlagworte eines Gegenstands, die in der Kampagne ausgeschlossen sind. */
export function ausgeschlosseneTags(tagsRoh, filter) {
  const verboten = new Set(filter?.ausgeschlossen ?? []);
  return tagsAlsListe(normalisiereTags(tagsRoh)).filter((t) => verboten.has(t));
}
