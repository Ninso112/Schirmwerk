// Gegenstands-Bibliothek: Vorlagen über alle Kampagnen hinweg, wie das
// Bestiarium für Gegner. Ein Zauberschwert legt man einmal an und
// übernimmt es in jede Kampagne, in die es passt — welche das sind,
// entscheidet der Gegenstands-Filter der Kampagne über die Schlagworte.

import { getBestiaryDb } from './bestiary.js';
import { normalisiereTags, ausgeschlosseneTags } from '../../shared/tags.js';

const FELDER = ['name', 'category', 'rarity', 'value', 'description', 'effect', 'tags'];

function bereinige(daten = {}) {
  const sauber = {};
  for (const f of FELDER) {
    if (daten[f] === undefined) continue;
    sauber[f] = f === 'tags' ? normalisiereTags(daten.tags) : String(daten[f] ?? '').slice(0, 20_000);
  }
  return sauber;
}

/**
 * @param {{suche?: string, filter?: {ausgeschlossen: string[]}}} [optionen]
 *   filter: Gegenstands-Filter der Kampagne — Ausgeschlossenes fällt weg.
 */
export function listItemVorlagen({ suche = '', filter = null } = {}) {
  // % und _ des Nutzers maskieren wie im Bestiarium: sonst fand "50%" alles.
  const q = `%${String(suche).trim().toLowerCase().replace(/[\\%_]/g, (z) => `\\${z}`)}%`;
  return getBestiaryDb()
    .prepare(`SELECT * FROM item_templates
      WHERE lower(name) LIKE ? ESCAPE '\\' OR lower(description) LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\'
      ORDER BY name COLLATE NOCASE`)
    .all(q, q, q)
    .filter((v) => !filter || ausgeschlosseneTags(v.tags, filter).length === 0);
}

export function createItemVorlage(daten) {
  const sauber = bereinige(daten);
  if (!sauber.name?.trim()) throw new Error('Die Vorlage braucht einen Namen.');
  const spalten = Object.keys(sauber);
  return Number(getBestiaryDb()
    .prepare(`INSERT INTO item_templates (${spalten.join(', ')}) VALUES (${spalten.map(() => '?').join(', ')})`)
    .run(...spalten.map((s) => sauber[s])).lastInsertRowid);
}

export function updateItemVorlage(id, daten) {
  const sauber = bereinige(daten);
  if ('name' in sauber && !sauber.name.trim()) throw new Error('Die Vorlage braucht einen Namen.');
  const spalten = Object.keys(sauber);
  if (spalten.length === 0) return 0;
  return getBestiaryDb()
    .prepare(`UPDATE item_templates SET ${spalten.map((s) => `${s} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .run(...spalten.map((s) => sauber[s]), Number(id)).changes;
}

export function deleteItemVorlage(id) {
  return getBestiaryDb().prepare('DELETE FROM item_templates WHERE id = ?').run(Number(id)).changes;
}
