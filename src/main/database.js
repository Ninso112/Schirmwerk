import Database from 'better-sqlite3';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { app } from 'electron';

// DB-Instanz (intern)
let db = null;
let activeCampaign = 'default';

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  age INTEGER,
  profession TEXT,
  background TEXT,
  hp_current INTEGER DEFAULT 10,
  hp_max INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  inventory TEXT DEFAULT '[]',
  relationships TEXT DEFAULT '[]',
  notes TEXT DEFAULT '',
  is_player_character INTEGER DEFAULT 1,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS npcs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT DEFAULT '',
  description TEXT DEFAULT '',
  motivation TEXT DEFAULT '',
  disposition TEXT DEFAULT 'Neutral',
  faction TEXT DEFAULT '',
  category TEXT DEFAULT 'Story-NPC',
  hp_current INTEGER DEFAULT 10,
  hp_max INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  attacks TEXT DEFAULT '[]',
  specials TEXT DEFAULT '',
  portrait_path TEXT DEFAULT '',
  location_id INTEGER,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS story_scenes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  act INTEGER DEFAULT 1,
  chapter INTEGER DEFAULT 1,
  sort_order INTEGER DEFAULT 0,
  status TEXT DEFAULT 'Geplant',
  dm_notes TEXT DEFAULT '',
  linked_npc_ids TEXT DEFAULT '[]',
  linked_location_id INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS plot_hooks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  description TEXT NOT NULL,
  resolved INTEGER DEFAULT 0,
  linked_scene_ids TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  atmosphere TEXT DEFAULT '',
  type TEXT DEFAULT 'Ort',
  parent_location_id INTEGER,
  map_image_path TEXT DEFAULT '',
  marker_x REAL,
  marker_y REAL,
  secrets TEXT DEFAULT '',
  linked_npc_ids TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_number INTEGER,
  date TEXT,
  players_present TEXT DEFAULT '[]',
  summary TEXT DEFAULT '',
  decisions TEXT DEFAULT '',
  cliffhanger TEXT DEFAULT '',
  linked_scene_ids TEXT DEFAULT '[]',
  chat_history TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dice_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER,
  timestamp TEXT DEFAULT (datetime('now')),
  character_name TEXT DEFAULT '',
  skill_name TEXT DEFAULT '',
  skill_value INTEGER,
  roll_result INTEGER,
  formula TEXT DEFAULT '',
  outcome TEXT DEFAULT '',
  hidden INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS enemy_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  hp INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  attacks TEXT DEFAULT '[]',
  specials TEXT DEFAULT '',
  difficulty TEXT DEFAULT 'Mittel'
);

CREATE TABLE IF NOT EXISTS changelog (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT DEFAULT (datetime('now')),
  entity_type TEXT,
  entity_id INTEGER,
  action TEXT,
  old_value TEXT,
  new_value TEXT,
  source TEXT DEFAULT 'manual'
);
`;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

export function initDatabase(campaignName = 'default') {
  const campaignDir = path.join(app.getPath('userData'), 'kampagnen', campaignName);
  mkdirSync(campaignDir, { recursive: true });

  const dbPath = path.join(campaignDir, 'kampagne.db');
  db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  // Execute each CREATE TABLE statement separately
  const statements = SCHEMA_SQL
    .split(';')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  for (const stmt of statements) {
    db.prepare(stmt).run();
  }

  activeCampaign = campaignName;
  return db;
}

export function getDb() {
  if (!db) throw new Error('Datenbank nicht initialisiert. initDatabase() zuerst aufrufen.');
  return db;
}

export function closeDatabase() {
  db?.close();
  db = null;
}

// ---------------------------------------------------------------------------
// JSON helpers
// ---------------------------------------------------------------------------

/**
 * Parse JSON fields in a database row.
 * jsonFields is an array of field names that contain JSON strings.
 * Falls back to {} for objects and [] for arrays on parse errors.
 */
function parseJsonFields(row, jsonFields) {
  if (!row || !jsonFields || jsonFields.length === 0) return row;

  const result = { ...row };
  for (const field of jsonFields) {
    if (result[field] == null) continue;
    try {
      result[field] = JSON.parse(result[field]);
    } catch {
      // Determine fallback by inspecting the raw string start character
      const raw = String(result[field]).trimStart();
      result[field] = raw.startsWith('[') ? [] : {};
    }
  }
  return result;
}

/**
 * Stringify JSON fields in a data object before writing to the database.
 */
function stringifyJsonFields(data, jsonFields) {
  if (!jsonFields || jsonFields.length === 0) return { ...data };

  const result = { ...data };
  for (const field of jsonFields) {
    if (field in result && result[field] !== null && result[field] !== undefined) {
      if (typeof result[field] !== 'string') {
        result[field] = JSON.stringify(result[field]);
      }
    }
  }
  return result;
}

// ---------------------------------------------------------------------------
// Changelog helper
// ---------------------------------------------------------------------------

function writeChangelog(entityType, entityId, action, oldValue, newValue) {
  if (!entityType) return;
  const database = getDb();
  database
    .prepare(
      `INSERT INTO changelog (entity_type, entity_id, action, old_value, new_value)
       VALUES (?, ?, ?, ?, ?)`,
    )
    .run(
      entityType,
      entityId,
      action,
      oldValue != null ? JSON.stringify(oldValue) : null,
      newValue != null ? JSON.stringify(newValue) : null,
    );
}

// ---------------------------------------------------------------------------
// Generic CRUD helpers
// ---------------------------------------------------------------------------

export function dbGetAll(table, where = {}, jsonFields = []) {
  const database = getDb();
  const keys = Object.keys(where).filter(
    (k) => where[k] !== undefined && where[k] !== null && where[k] !== '',
  );

  let sql = `SELECT * FROM ${table}`;
  const params = [];

  if (keys.length > 0) {
    const conditions = keys.map((k) => {
      if (k === 'search') {
        params.push(`%${where[k]}%`);
        return `name LIKE ?`;
      }
      params.push(where[k]);
      return `${k} = ?`;
    });
    sql += ` WHERE ${conditions.join(' AND ')}`;
  }

  const rows = database.prepare(sql).all(...params);
  return rows.map((row) => parseJsonFields(row, jsonFields));
}

export function dbGetById(table, id, jsonFields = []) {
  const database = getDb();
  const row = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  return row ? parseJsonFields(row, jsonFields) : null;
}

export function dbInsert(table, data, jsonFields = [], entityType = null) {
  const database = getDb();
  const prepared = stringifyJsonFields(data, jsonFields);

  const cols = Object.keys(prepared);
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map((c) => prepared[c]);

  const stmt = database.prepare(
    `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`,
  );
  const result = stmt.run(...values);
  const newId = result.lastInsertRowid;

  writeChangelog(entityType, newId, 'create', null, data);

  return newId;
}

export function dbUpdate(table, id, data, jsonFields = [], entityType = null) {
  const database = getDb();

  // Fetch old value for changelog before mutating
  let oldValue = null;
  if (entityType) {
    oldValue = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  }

  const prepared = stringifyJsonFields(data, jsonFields);

  // Always update updated_at if the column exists (characters, npcs, story_scenes)
  const withTimestamp = { ...prepared, updated_at: "datetime('now')" };

  // Build SET clause – updated_at gets a special SQL expression, not a parameter
  const cols = Object.keys(prepared);
  const setClauses = cols.map((c) => `${c} = ?`);
  setClauses.push(`updated_at = datetime('now')`);

  const values = cols.map((c) => prepared[c]);
  values.push(id);

  // Avoid "no columns" edge case
  if (cols.length === 0) return 0;

  const stmt = database.prepare(
    `UPDATE ${table} SET ${setClauses.join(', ')} WHERE id = ?`,
  );
  const result = stmt.run(...values);

  writeChangelog(entityType, id, 'update', oldValue, data);

  // Suppress unused variable lint warning
  void withTimestamp;

  return result.changes;
}

export function dbDelete(table, id, entityType = null) {
  const database = getDb();

  let oldValue = null;
  if (entityType) {
    oldValue = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  }

  database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);

  writeChangelog(entityType, id, 'delete', oldValue, null);
}

// ---------------------------------------------------------------------------
// Character helpers
// ---------------------------------------------------------------------------

const CHAR_JSON_FIELDS = ['skills', 'inventory', 'relationships'];

export function getAllCharacters() {
  return dbGetAll('characters', {}, CHAR_JSON_FIELDS);
}

export function getCharacterById(id) {
  return dbGetById('characters', id, CHAR_JSON_FIELDS);
}

export function createCharacter(data) {
  return dbInsert('characters', data, CHAR_JSON_FIELDS, 'character');
}

export function updateCharacter(id, data) {
  return dbUpdate('characters', id, data, CHAR_JSON_FIELDS, 'character');
}

export function deleteCharacter(id) {
  return dbDelete('characters', id, 'character');
}

// ---------------------------------------------------------------------------
// NPC helpers
// ---------------------------------------------------------------------------

const NPC_JSON_FIELDS = ['skills', 'attacks', 'linked_npc_ids'];

export function getAllNpcs(filters = {}) {
  return dbGetAll('npcs', filters, NPC_JSON_FIELDS);
}

export function getNpcById(id) {
  return dbGetById('npcs', id, NPC_JSON_FIELDS);
}

export function createNpc(data) {
  return dbInsert('npcs', data, NPC_JSON_FIELDS, 'npc');
}

export function updateNpc(id, data) {
  return dbUpdate('npcs', id, data, NPC_JSON_FIELDS, 'npc');
}

export function deleteNpc(id) {
  return dbDelete('npcs', id, 'npc');
}

// ---------------------------------------------------------------------------
// Context builder for AI system prompt
// ---------------------------------------------------------------------------

export function buildContext() {
  if (!db) return {};
  const database = db;

  const characters = database
    .prepare(`SELECT id, name, profession, hp_current, hp_max, skills FROM characters`)
    .all()
    .map((row) => parseJsonFields(row, ['skills']));

  const npcs = database
    .prepare(`SELECT id, name, role, category, disposition, faction, hp_current, hp_max FROM npcs`)
    .all();

  const currentScene = database
    .prepare(`SELECT * FROM story_scenes WHERE status = 'Aktiv' ORDER BY sort_order ASC LIMIT 1`)
    .get() || null;

  let location = null;
  if (currentScene && currentScene.linked_location_id) {
    location = database
      .prepare(`SELECT id, name, description, atmosphere FROM locations WHERE id = ?`)
      .get(currentScene.linked_location_id) || null;
  }

  return {
    characters,
    npcs,
    currentScene,
    location,
    activeCampaign,
  };
}
