// Eingebettete Bilder (Karten, Handouts), siehe shared/bilder.js.
//
// ponytail: ersetzte Bilder bleiben liegen — ein Undo kann auf sie
// zurückverweisen. Aufräumen, wenn Kampagnen merklich wachsen.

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
