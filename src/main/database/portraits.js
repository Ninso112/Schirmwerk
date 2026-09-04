// Porträtbilder für Charaktere, NSCs und Bestiarium-Vorlagen.
//
// Eigene Tabelle statt einer Spalte in characters/npcs: die Listen laden
// alle Datensätze auf einmal, und ein Base64-Bild pro Zeile ginge bei
// jedem Öffnen eines Tabs durch die IPC-Brücke. So wird ein Bild nur
// gelesen, wenn ein Bogen tatsächlich aufgeschlagen wird.
//
// Die Tabelle liegt sowohl in der Kampagnen-Datenbank (character, npc)
// als auch im Bestiarium (template) — deshalb ist der Zugriff auf die
// jeweilige Verbindung parametrisiert.

import { getDb } from './_core.js';
import { getBestiaryDb } from './bestiary.js';
import { istPortraitTyp, istBildDataUrl } from '../../shared/portraits.js';

export const PORTRAIT_SCHEMA = `
CREATE TABLE IF NOT EXISTS portraits (
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (entity_type, entity_id)
);
`;

/** Vorlagen liegen im Bestiarium, alles andere in der Kampagne. */
function dbFuer(typ) {
  return typ === 'template' ? getBestiaryDb() : getDb();
}

export function getPortrait(typ, id) {
  if (!istPortraitTyp(typ) || !Number.isFinite(Number(id))) return null;
  const row = dbFuer(typ)
    .prepare('SELECT data_url FROM portraits WHERE entity_type = ? AND entity_id = ?')
    .get(typ, Number(id));
  // Auch beim Lesen prüfen: die Datei könnte von Hand bearbeitet worden
  // sein, und der Wert landet direkt in einem img-src.
  return istBildDataUrl(row?.data_url) ? row.data_url : null;
}

export function setPortrait(typ, id, dataUrl) {
  if (!istPortraitTyp(typ)) throw new Error(`Unbekannter Porträt-Typ: ${typ}`);
  if (!Number.isFinite(Number(id))) throw new Error('Ungültige ID.');
  if (!istBildDataUrl(dataUrl)) throw new Error('Kein gültiges Bild.');

  dbFuer(typ)
    .prepare(
      `INSERT INTO portraits (entity_type, entity_id, data_url, updated_at)
       VALUES (?, ?, ?, datetime('now'))
       ON CONFLICT(entity_type, entity_id)
       DO UPDATE SET data_url = excluded.data_url, updated_at = datetime('now')`,
    )
    .run(typ, Number(id), dataUrl);
  return { ok: true };
}

export function deletePortrait(typ, id) {
  if (!istPortraitTyp(typ)) return { ok: false };
  dbFuer(typ)
    .prepare('DELETE FROM portraits WHERE entity_type = ? AND entity_id = ?')
    .run(typ, Number(id));
  return { ok: true };
}

/**
 * Kopiert ein Porträt zwischen zwei Einträgen — etwa von einer Vorlage
 * auf den Gegner, der daraus entsteht. Ohne das verlöre ein eingesetzter
 * Bestiarium-Eintrag sein Bild.
 */
export function copyPortrait(vonTyp, vonId, nachTyp, nachId) {
  const bild = getPortrait(vonTyp, vonId);
  if (!bild) return { ok: false };
  return setPortrait(nachTyp, nachId, bild);
}
