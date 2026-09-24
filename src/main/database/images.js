// Eingebettete Bilder (Karten, Handouts), siehe shared/bilder.js.
//
// Ersetzte Bilder bleiben erst liegen — ein Undo kann auf sie zurück-
// verweisen. Weg kommen sie nur über "Kampagne aufräumen", und nur, wenn
// auch das Änderungsprotokoll sie nicht mehr kennt.

import { getDb } from './_core.js';
import { istBildDataUrl } from '../../shared/portraits.js';
import { bildRef, istDateipfad } from '../../shared/bilder.js';

export function speichereBild(dataUrl) {
  if (!istBildDataUrl(dataUrl)) throw new Error('Kein gültiges Bild.');
  return Number(getDb().prepare('INSERT INTO images (data_url) VALUES (?)').run(dataUrl).lastInsertRowid);
}

/** Data-URL zum Verweis, oder null (gelöscht, nie vorhanden). */
export function holeBild(id) {
  const wert = getDb().prepare('SELECT data_url FROM images WHERE id = ?').get(Number(id))?.data_url;
  return istBildDataUrl(wert) ? wert : null;
}

/** Karten und Handouts, die noch auf eine Datei zeigen. */
export function bilderMitDateipfad() {
  const db = getDb();
  return [
    ...db.prepare("SELECT 'maps' AS tabelle, id, image_path FROM maps").all(),
    ...db.prepare("SELECT 'handouts' AS tabelle, id, image_path FROM handouts").all(),
  ].filter((e) => istDateipfad(e.image_path));
}

/** Ersetzt den Dateipfad durch den Verweis auf das eingebettete Bild. */
export function bettePfadEin(tabelle, id, bildId) {
  if (tabelle !== 'maps' && tabelle !== 'handouts') throw new Error(`Unbekannte Tabelle: ${tabelle}`);
  getDb().prepare(`UPDATE ${tabelle} SET image_path = ? WHERE id = ?`).run(bildRef(bildId), id);
}

/**
 * IDs aller Bilder, auf die noch etwas zeigt: Karten, Handouts, Meta-Werte
 * (etwa das gerade gezeigte Handout) und das Änderungsprotokoll — ein
 * Rückgängig darf nie auf ein gelöschtes Bild zeigen.
 */
function verwendeteBildIds(db) {
  const ids = new Set();
  const texte = db.prepare(`
    SELECT image_path AS t FROM maps
    UNION ALL SELECT image_path FROM handouts
    UNION ALL SELECT value FROM campaign_meta
    UNION ALL SELECT old_value FROM changelog WHERE old_value LIKE '%bild:%'
    UNION ALL SELECT new_value FROM changelog WHERE new_value LIKE '%bild:%'
  `).pluck().all();
  for (const t of texte) {
    for (const m of String(t ?? '').matchAll(/bild:(\d+)/g)) ids.add(Number(m[1]));
  }
  return ids;
}

/** Anzahl und Grösse aller und der verwaisten Bilder. */
export function bildStatistik() {
  const db = getDb();
  const verwendet = verwendeteBildIds(db);
  const alle = db.prepare('SELECT id, length(data_url) AS bytes FROM images').all();
  const waisen = alle.filter((b) => !verwendet.has(b.id));
  const summe = (l) => l.reduce((n, b) => n + b.bytes, 0);
  return { bilder: alle.length, bilderBytes: summe(alle), verwaist: waisen.length, verwaistBytes: summe(waisen) };
}

/** Löscht die verwaisten Bilder und gibt den Platz der Datei frei. */
export function entferneVerwaisteBilder() {
  const db = getDb();
  const verwendet = verwendeteBildIds(db);
  const waisen = db.prepare('SELECT id FROM images').pluck().all().filter((id) => !verwendet.has(id));
  const loesche = db.prepare('DELETE FROM images WHERE id = ?');
  db.transaction(() => { for (const id of waisen) loesche.run(id); })();
  // Ohne VACUUM bleibt die Datei gleich gross, der Platz nur intern frei.
  db.exec('VACUUM');
  return { entfernt: waisen.length };
}
