// Karten der Kampagne. Ohne Changelog (siehe Schema): Nebel-Striche und
// Bildwechsel sind keine inhaltlichen Änderungen, die man zurücknimmt.

import { getDb } from './_core.js';
import { getMeta, setMeta } from './meta.js';

// Was der Renderer an einer Karte ändern darf.
const FELDER = ['name', 'image_path', 'fog'];

export function listMaps() {
  return getDb().prepare('SELECT * FROM maps ORDER BY id').all();
}

/**
 * Die erste Karte übernimmt Marker, die noch keiner Karte gehören (etwa
 * aus der Zeit vor mehreren Karten), und wird die Karte der Spieler.
 */
export function createMap({ name, image_path = '' } = {}) {
  const titel = String(name ?? '').trim();
  if (!titel) throw new Error('Die Karte braucht einen Namen.');
  const db = getDb();
  return db.transaction(() => {
    const erste = db.prepare('SELECT COUNT(*) AS n FROM maps').get().n === 0;
    const id = Number(db.prepare('INSERT INTO maps (name, image_path) VALUES (?, ?)').run(titel, String(image_path)).lastInsertRowid);
    if (erste) {
      db.prepare('UPDATE locations SET map_id = ? WHERE map_id IS NULL AND marker_x IS NOT NULL').run(id);
    }
    if (erste || !getMeta('activeMapId')) setMeta('activeMapId', id);
    return id;
  })();
}

export function updateMap(id, data = {}) {
  const felder = FELDER.filter((f) => data[f] !== undefined);
  if (felder.length === 0) return 0;
  if (data.name !== undefined && !String(data.name).trim()) throw new Error('Die Karte braucht einen Namen.');
  return getDb()
    .prepare(`UPDATE maps SET ${felder.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`)
    .run(...felder.map((f) => String(f === 'name' ? data[f].trim() : data[f])), id).changes;
}

/**
 * Löscht die Karte. Die Orte bleiben, verlieren aber ihren Marker — er
 * hätte ohne Karte keinen Ort mehr. War es die Karte der Spieler, zeigen
 * sie danach die erste übrige.
 */
export function deleteMap(id) {
  const db = getDb();
  db.transaction(() => {
    db.prepare('UPDATE locations SET marker_x = NULL, marker_y = NULL, map_id = NULL WHERE map_id = ?').run(id);
    db.prepare('DELETE FROM maps WHERE id = ?').run(id);
    if (Number(getMeta('activeMapId')) === Number(id)) {
      setMeta('activeMapId', db.prepare('SELECT id FROM maps ORDER BY id LIMIT 1').get()?.id ?? '');
    }
  })();
}
