// Changelog-Lesen und Undo.
//
// Frueher lag diese Logik direkt im IPC-Handler in main.js und hat den
// Tabellennamen aus `entity_type + 's'` zusammengesetzt. Das war gleich
// dreifach kaputt: 'scene' wurde zu 'scenes' statt 'story_scenes', die
// Spaltennamen aus dem gespeicherten JSON gingen ungeprüft in das SQL,
// und Undo eines DELETE funktionierte nur für Charaktere und NPCs.

import { getDb } from './_core.js';

// entity_type (wie von writeChangelog geschrieben) → echter Tabellenname.
const ENTITY_TABLE_MAP = Object.freeze({
  character: 'characters',
  npc: 'npcs',
  scene: 'story_scenes',
  plot_hook: 'plot_hooks',
  location: 'locations',
  session: 'sessions',
  note: 'notes',
  quest: 'quests',
  faction: 'factions',
  item: 'items',
  random_table: 'random_tables',
  chronicle_entry: 'chronicle',
});

export function getTableForEntity(entityType) {
  return Object.prototype.hasOwnProperty.call(ENTITY_TABLE_MAP, entityType)
    ? ENTITY_TABLE_MAP[entityType]
    : null;
}

/** Tatsaechlich existierende Spalten einer Tabelle (Whitelist für Undo). */
function getColumns(database, table) {
  // `table` stammt ausschließlich aus ENTITY_TABLE_MAP, nie aus Nutzerdaten.
  const info = database.prepare(`PRAGMA table_info(${table})`).all();
  return new Set(info.map((c) => c.name));
}

/** SQLite bindet nur Primitives — verschachtelte Werte wieder serialisieren. */
function toBindable(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') return JSON.stringify(value);
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

/**
 * Neueste Changelog-Eintraege. Sortiert nach id statt timestamp: der
 * Timestamp hat nur Sekundengenauigkeit, mehrere Änderungen in derselben
 * Sekunde kämen sonst in beliebiger Reihenfolge.
 */
export function listChangelog(limit = 200) {
  const n = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 1000) : 200;
  return getDb().prepare(`SELECT * FROM changelog ORDER BY id DESC LIMIT ?`).all(n);
}

/**
 * Macht einen Changelog-Eintrag rückgängig.
 * @param {number} id
 * @returns {{ok: boolean, message?: string}}
 */
export function undoChangelogEntry(id) {
  const database = getDb();
  const entry = database.prepare(`SELECT * FROM changelog WHERE id = ?`).get(id);
  if (!entry) return { ok: false, message: 'Changelog-Eintrag nicht gefunden.' };

  const table = getTableForEntity(entry.entity_type);
  if (!table) {
    return { ok: false, message: `Undo für Typ "${entry.entity_type}" wird nicht unterstützt.` };
  }

  // Undo eines CREATE: den angelegten Datensatz wieder entfernen.
  // Das ging vorher gar nicht, weil old_value bei 'create' null ist.
  if (entry.action === 'create') {
    if (entry.entity_id == null) {
      return { ok: false, message: 'Eintrag hat keine Datensatz-ID.' };
    }
    database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(entry.entity_id);
    return { ok: true };
  }

  let oldVal;
  try {
    oldVal = JSON.parse(entry.old_value);
  } catch {
    oldVal = null;
  }
  if (!oldVal || typeof oldVal !== 'object' || Array.isArray(oldVal)) {
    return { ok: false, message: 'Kein verwertbarer Vorher-Zustand gespeichert.' };
  }

  // Nur Spalten zulassen, die es in der Zieltabelle wirklich gibt.
  const columns = getColumns(database, table);
  const cols = Object.keys(oldVal).filter((c) => columns.has(c));
  if (cols.length === 0) {
    return { ok: false, message: 'Vorher-Zustand enthält keine bekannten Spalten.' };
  }

  if (entry.action === 'update') {
    const setCols = cols.filter((c) => c !== 'id');
    if (setCols.length === 0) {
      return { ok: false, message: 'Nichts wiederherzustellen.' };
    }
    database
      .prepare(`UPDATE ${table} SET ${setCols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
      .run(...setCols.map((c) => toBindable(oldVal[c])), entry.entity_id);
    return { ok: true };
  }

  if (entry.action === 'delete') {
    database
      .prepare(
        `INSERT OR REPLACE INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      )
      .run(...cols.map((c) => toBindable(oldVal[c])));
    return { ok: true };
  }

  return { ok: false, message: `Unbekannte Aktion: ${entry.action}` };
}

/**
 * Stellt einen rückgängig gemachten Eintrag wieder her — das Gegenstück zu
 * undoChangelogEntry. Vorher rief die Oberfläche für Redo einfach noch
 * einmal Undo auf, was nichts änderte.
 * @param {number} id
 * @returns {{ok: boolean, message?: string}}
 */
export function redoChangelogEntry(id) {
  const database = getDb();
  const entry = database.prepare(`SELECT * FROM changelog WHERE id = ?`).get(id);
  if (!entry) return { ok: false, message: 'Changelog-Eintrag nicht gefunden.' };
  const table = getTableForEntity(entry.entity_type);
  if (!table || entry.entity_id == null) {
    return { ok: false, message: `Redo für Typ "${entry.entity_type}" wird nicht unterstützt.` };
  }

  if (entry.action === 'delete') {
    database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(entry.entity_id);
    return { ok: true };
  }

  let newVal;
  try { newVal = JSON.parse(entry.new_value); } catch { newVal = null; }
  if (!newVal || typeof newVal !== 'object' || Array.isArray(newVal)) {
    return { ok: false, message: 'Kein verwertbarer Nachher-Zustand gespeichert.' };
  }
  const columns = getColumns(database, table);
  const cols = Object.keys(newVal).filter((c) => columns.has(c) && c !== 'id');
  if (cols.length === 0) return { ok: false, message: 'Nachher-Zustand enthält keine bekannten Spalten.' };
  const werte = cols.map((c) => toBindable(newVal[c]));

  if (entry.action === 'update') {
    database
      .prepare(`UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(', ')} WHERE id = ?`)
      .run(...werte, entry.entity_id);
    return { ok: true };
  }
  if (entry.action === 'create') {
    // Unter der alten ID wieder anlegen: spätere Einträge verweisen darauf.
    database
      .prepare(`INSERT OR REPLACE INTO ${table} (id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`)
      .run(entry.entity_id, ...werte);
    return { ok: true };
  }
  return { ok: false, message: `Unbekannte Aktion: ${entry.action}` };
}
