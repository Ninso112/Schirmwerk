import Database from 'better-sqlite3';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { app } from 'electron';
import { SCENE_STATUS } from '../shared/constants.js';

// DB-Instanz (intern)
let db = null;
let activeCampaign = 'default';

export function getActiveCampaign() {
  return activeCampaign;
}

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
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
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
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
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

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  folder TEXT DEFAULT 'Allgemein',
  title TEXT NOT NULL,
  content TEXT DEFAULT '',
  tags TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS quests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT DEFAULT 'Aktiv',
  reward TEXT DEFAULT '',
  priority TEXT DEFAULT 'Normal',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS factions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  alignment TEXT DEFAULT 'Unbekannt',
  goals TEXT DEFAULT '',
  secrets TEXT DEFAULT '',
  related_npc_ids TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS combat_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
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

  // Migrations: add columns to older databases that might not have them
  const migrations = [
    `ALTER TABLE locations ADD COLUMN updated_at TEXT DEFAULT (datetime('now'))`,
    `ALTER TABLE sessions ADD COLUMN updated_at TEXT DEFAULT (datetime('now'))`,
  ];
  for (const sql of migrations) {
    try { db.prepare(sql).run(); } catch { /* column already exists */ }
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

function parseJsonFields(row, jsonFields) {
  if (!row || !jsonFields || jsonFields.length === 0) return row;

  const result = { ...row };
  for (const field of jsonFields) {
    if (result[field] == null) continue;
    try {
      result[field] = JSON.parse(result[field]);
    } catch {
      const raw = String(result[field]).trimStart();
      result[field] = raw.startsWith('[') ? [] : {};
    }
  }
  return result;
}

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

// Whitelist erlaubter Tabellen für dbGetAll/dbGetById.
// Verhindert SQL-Injection durch ungeprüfte Identifier.
const ALLOWED_TABLES = new Set([
  'characters',
  'npcs',
  'story_scenes',
  'plot_hooks',
  'locations',
  'sessions',
  'notes',
  'quests',
  'factions',
]);

// Whitelist erlaubter WHERE-Spalten je Tabelle.
const ALLOWED_WHERE_COLUMNS = {
  characters: new Set(['name']),
  npcs: new Set(['name', 'faction', 'category', 'disposition', 'location_id']),
  story_scenes: new Set(['status', 'act', 'chapter']),
  plot_hooks: new Set(['resolved']),
  locations: new Set(['name', 'type', 'parent_location_id']),
  sessions: new Set(['session_number', 'date']),
  notes: new Set(['folder', 'title']),
  quests: new Set(['status', 'priority']),
  factions: new Set(['name', 'alignment']),
};

function assertTable(table) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unbekannte Tabelle: ${table}`);
  }
}

export function dbGetAll(table, where = {}, jsonFields = []) {
  assertTable(table);
  const database = getDb();
  const allowedCols = ALLOWED_WHERE_COLUMNS[table] || new Set();
  const keys = Object.keys(where).filter(
    (k) => where[k] !== undefined && where[k] !== null && where[k] !== '',
  );

  let sql = `SELECT * FROM ${table}`;
  const params = [];

  if (keys.length > 0) {
    const conditions = keys.map((k) => {
      if (k === 'search' && allowedCols.has('name')) {
        params.push(`%${where[k]}%`);
        return `name LIKE ?`;
      }
      if (!allowedCols.has(k)) {
        throw new Error(`Spalte "${k}" für Tabelle "${table}" nicht erlaubt.`);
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
  assertTable(table);
  const database = getDb();
  const row = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  return row ? parseJsonFields(row, jsonFields) : null;
}

export function dbInsert(table, data, jsonFields = [], entityType = null) {
  assertTable(table);
  const database = getDb();
  const prepared = stringifyJsonFields(data, jsonFields);

  const cols = Object.keys(prepared);
  // Spalten-Namen stammen aus Schema, aber wir validieren gegen den Identifier-Pattern.
  for (const c of cols) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c)) {
      throw new Error(`Ungültiger Spaltenname: ${c}`);
    }
  }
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

export function dbUpdate(table, id, data, jsonFields = [], entityType = null, withTimestamp = true) {
  assertTable(table);
  const database = getDb();

  let oldValue = null;
  if (entityType) {
    oldValue = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  }

  const prepared = stringifyJsonFields(data, jsonFields);

  const cols = Object.keys(prepared);
  for (const c of cols) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c)) {
      throw new Error(`Ungültiger Spaltenname: ${c}`);
    }
  }
  const setClauses = cols.map((c) => `${c} = ?`);
  if (withTimestamp) {
    setClauses.push(`updated_at = datetime('now')`);
  }

  const values = cols.map((c) => prepared[c]);
  values.push(id);

  if (cols.length === 0) return 0;

  const stmt = database.prepare(
    `UPDATE ${table} SET ${setClauses.join(', ')} WHERE id = ?`,
  );
  const result = stmt.run(...values);

  writeChangelog(entityType, id, 'update', oldValue, data);

  return result.changes;
}

export function dbDelete(table, id, entityType = null) {
  assertTable(table);
  const database = getDb();

  let oldValue = null;
  if (entityType) {
    oldValue = database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  }

  database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);

  writeChangelog(entityType, id, 'delete', oldValue, null);
}

// ---------------------------------------------------------------------------
// Dice-Log
// ---------------------------------------------------------------------------

/**
 * @typedef {Object} DiceLogEntry
 * @property {string} [character_name]
 * @property {string} [skill_name]
 * @property {number} [skill_value]
 * @property {number} roll_result
 * @property {string} formula
 * @property {string} outcome
 * @property {0|1} [hidden]
 */

/**
 * Persistiert einen Würfelwurf.
 * @param {DiceLogEntry} entry
 * @returns {number} ID des neuen Eintrags
 */
export function appendDiceLog(entry) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO dice_log (character_name, skill_name, skill_value, roll_result, formula, outcome, hidden)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    entry.character_name ?? '',
    entry.skill_name ?? '',
    entry.skill_value ?? null,
    entry.roll_result,
    entry.formula ?? '',
    entry.outcome ?? '',
    entry.hidden ? 1 : 0,
  );
  return info.lastInsertRowid;
}

/**
 * @param {{ limit?: number, character?: string }} [opts]
 */
export function listDiceLog(opts = {}) {
  const database = getDb();
  const limit = Number.isInteger(opts.limit) ? opts.limit : 50;
  if (opts.character) {
    return database
      .prepare('SELECT * FROM dice_log WHERE character_name = ? ORDER BY timestamp DESC LIMIT ?')
      .all(opts.character, limit);
  }
  return database
    .prepare('SELECT * FROM dice_log ORDER BY timestamp DESC LIMIT ?')
    .all(limit);
}

export function clearDiceLog() {
  getDb().prepare('DELETE FROM dice_log').run();
}

// ---------------------------------------------------------------------------
// Combat-Persistenz
// ---------------------------------------------------------------------------

const COMBAT_JSON_FIELDS = ['participants', 'log'];

/**
 * Lädt den aktuell laufenden Kampf-Zustand (falls vorhanden).
 * @returns {object | null}
 */
export function getCombatState() {
  const database = getDb();
  const row = database.prepare('SELECT state FROM combat_state WHERE id = 1').get();
  if (!row) return null;
  try {
    return JSON.parse(row.state);
  } catch {
    return null;
  }
}

/**
 * Speichert den Kampf-Zustand. Ersetzt den vorhandenen Eintrag vollständig.
 * @param {object} state
 */
export function saveCombatState(state) {
  if (!state) {
    deleteCombatState();
    return;
  }
  const database = getDb();
  const serialized = JSON.stringify(state);
  database
    .prepare(
      `INSERT INTO combat_state (id, state, updated_at)
       VALUES (1, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')`,
    )
    .run(serialized);
}

export function deleteCombatState() {
  getDb().prepare('DELETE FROM combat_state WHERE id = 1').run();
}

// ---------------------------------------------------------------------------
// Volltextsuche
// ---------------------------------------------------------------------------

// Konfiguration: pro Tabelle die durchsuchbaren Textspalten.
const SEARCHABLE_COLUMNS = {
  characters: ['name', 'profession', 'background', 'notes'],
  npcs: ['name', 'role', 'description', 'motivation', 'faction', 'specials', 'notes'],
  story_scenes: ['title', 'description', 'dm_notes'],
  plot_hooks: ['description'],
  locations: ['name', 'description', 'atmosphere', 'secrets'],
  sessions: ['summary', 'decisions', 'cliffhanger'],
  notes: ['title', 'content', 'folder'],
  quests: ['title', 'description', 'reward'],
  factions: ['name', 'description', 'goals', 'secrets'],
};

const SEARCH_LABEL = {
  characters: 'Charakter',
  npcs: 'NPC',
  story_scenes: 'Szene',
  plot_hooks: 'Plot-Hook',
  locations: 'Ort',
  sessions: 'Session',
  notes: 'Notiz',
  quests: 'Quest',
  factions: 'Fraktion',
};

/**
 * Volltextsuche über alle konfigurierten Entitäten.
 * @param {string} query Mindestens 2 Zeichen
 * @returns {Array<{ type: string, id: number, label: string, title: string, snippet: string, score: number }>}
 */
export function globalSearch(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const database = getDb();
  const like = `%${q}%`;
  const results = [];

  for (const [table, columns] of Object.entries(SEARCHABLE_COLUMNS)) {
    const where = columns.map((c) => `${c} LIKE ?`).join(' OR ');
    try {
      const rows = database
        .prepare(`SELECT id, ${columns.map((c) => `${c} AS ${c}`).join(', ')} FROM ${table} WHERE ${where} LIMIT 20`)
        .all(...columns.map(() => like));
      for (const row of rows) {
        let score = 0;
        let firstHit = '';
        for (const col of columns) {
          const val = String(row[col] || '');
          if (!val) continue;
          const lowerVal = val.toLowerCase();
          const lowerQ = q.toLowerCase();
          const occurrences = lowerVal.split(lowerQ).length - 1;
          if (occurrences > 0) {
            score += occurrences * (col === 'name' || col === 'title' ? 3 : 1);
            if (!firstHit) {
              const idx = lowerVal.indexOf(lowerQ);
              const start = Math.max(0, idx - 30);
              const end = Math.min(val.length, idx + q.length + 50);
              firstHit = (start > 0 ? '…' : '') + val.slice(start, end) + (end < val.length ? '…' : '');
            }
          }
        }
        const title = String(row.name || row.title || row.description || '').slice(0, 80);
        results.push({
          type: table,
          typeLabel: SEARCH_LABEL[table] || table,
          id: row.id,
          title,
          snippet: firstHit,
          score,
        });
      }
    } catch {
      // Tabelle nicht vorhanden oder andere Fehler – überspringen
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 50);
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
// Story Scene helpers
// ---------------------------------------------------------------------------

const SCENE_JSON_FIELDS = ['linked_npc_ids'];

export function getAllStoryScenes(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM story_scenes';
  const params = [];
  if (filters.status) {
    sql += ' WHERE status = ?';
    params.push(filters.status);
  }
  sql += ' ORDER BY act, chapter, sort_order';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, SCENE_JSON_FIELDS));
}

export function getSceneById(id) {
  return dbGetById('story_scenes', id, SCENE_JSON_FIELDS);
}

export function createScene(data) {
  return dbInsert('story_scenes', data, SCENE_JSON_FIELDS, 'scene');
}

export function updateScene(id, data) {
  return dbUpdate('story_scenes', id, data, SCENE_JSON_FIELDS, 'scene');
}

export function deleteScene(id) {
  return dbDelete('story_scenes', id, 'scene');
}

// ---------------------------------------------------------------------------
// Plot Hook helpers
// ---------------------------------------------------------------------------

export function getAllPlotHooks(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM plot_hooks';
  const params = [];
  if (filters.resolved !== undefined) {
    sql += ' WHERE resolved = ?';
    params.push(filters.resolved ? 1 : 0);
  }
  sql += ' ORDER BY created_at DESC';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, ['linked_scene_ids']));
}

export function createPlotHook(data) {
  return dbInsert('plot_hooks', { description: data.description || '', resolved: 0, linked_scene_ids: '[]' }, [], 'plot_hook');
}

export function resolvePlotHook(id) {
  getDb().prepare(`UPDATE plot_hooks SET resolved = 1 WHERE id = ?`).run(id);
  writeChangelog('plot_hook', id, 'update', null, { resolved: 1 });
}

export function deletePlotHook(id) {
  return dbDelete('plot_hooks', id, 'plot_hook');
}

// ---------------------------------------------------------------------------
// Location helpers
// ---------------------------------------------------------------------------

const LOCATION_JSON_FIELDS = ['linked_npc_ids'];

export function getAllLocations(filters = {}) {
  return dbGetAll('locations', filters, LOCATION_JSON_FIELDS);
}

export function getLocationById(id) {
  return dbGetById('locations', id, LOCATION_JSON_FIELDS);
}

export function createLocation(data) {
  return dbInsert('locations', data, LOCATION_JSON_FIELDS, 'location');
}

export function updateLocation(id, data) {
  return dbUpdate('locations', id, data, LOCATION_JSON_FIELDS, 'location');
}

export function deleteLocation(id) {
  return dbDelete('locations', id, 'location');
}

// ---------------------------------------------------------------------------
// Session helpers
// ---------------------------------------------------------------------------

const SESSION_JSON_FIELDS = ['players_present', 'linked_scene_ids', 'chat_history'];

export function getAllSessions() {
  return dbGetAll('sessions', {}, SESSION_JSON_FIELDS);
}

export function getSessionById(id) {
  return dbGetById('sessions', id, SESSION_JSON_FIELDS);
}

export function createSession(data) {
  return dbInsert('sessions', data, SESSION_JSON_FIELDS, 'session');
}

export function updateSession(id, data) {
  return dbUpdate('sessions', id, data, SESSION_JSON_FIELDS, 'session');
}

export function deleteSession(id) {
  return dbDelete('sessions', id, 'session');
}

// ---------------------------------------------------------------------------
// Note helpers
// ---------------------------------------------------------------------------

const NOTE_JSON_FIELDS = ['tags'];

export function getAllNotes(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM notes';
  const params = [];
  const conditions = [];
  if (filters.folder) { conditions.push('folder = ?'); params.push(filters.folder); }
  if (filters.search) {
    conditions.push('(title LIKE ? OR content LIKE ?)');
    params.push(`%${filters.search}%`, `%${filters.search}%`);
  }
  if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
  sql += ' ORDER BY updated_at DESC';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, NOTE_JSON_FIELDS));
}

export function getNoteById(id) {
  return dbGetById('notes', id, NOTE_JSON_FIELDS);
}

export function createNote(data) {
  return dbInsert('notes', data, NOTE_JSON_FIELDS, 'note');
}

export function updateNote(id, data) {
  return dbUpdate('notes', id, data, NOTE_JSON_FIELDS, 'note');
}

export function deleteNote(id) {
  return dbDelete('notes', id, 'note');
}

// ---------------------------------------------------------------------------
// Quest helpers
// ---------------------------------------------------------------------------

export function getAllQuests(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM quests';
  const params = [];
  const conditions = [];
  if (filters.status) { conditions.push('status = ?'); params.push(filters.status); }
  if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
  sql += ' ORDER BY priority DESC, created_at DESC';
  return database.prepare(sql).all(...params);
}

export function getQuestById(id) {
  return dbGetById('quests', id);
}

export function createQuest(data) {
  return dbInsert('quests', data, [], 'quest');
}

export function updateQuest(id, data) {
  return dbUpdate('quests', id, data, [], 'quest');
}

export function deleteQuest(id) {
  return dbDelete('quests', id, 'quest');
}

// ---------------------------------------------------------------------------
// Faction helpers
// ---------------------------------------------------------------------------

const FACTION_JSON_FIELDS = ['related_npc_ids'];

export function getAllFactions(filters = {}) {
  return dbGetAll('factions', filters, FACTION_JSON_FIELDS);
}

export function getFactionById(id) {
  return dbGetById('factions', id, FACTION_JSON_FIELDS);
}

export function createFaction(data) {
  return dbInsert('factions', data, FACTION_JSON_FIELDS, 'faction');
}

export function updateFaction(id, data) {
  return dbUpdate('factions', id, data, FACTION_JSON_FIELDS, 'faction');
}

export function deleteFaction(id) {
  return dbDelete('factions', id, 'faction');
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
    .prepare(`SELECT * FROM story_scenes WHERE status = ? ORDER BY sort_order ASC LIMIT 1`)
    .get(SCENE_STATUS.ACTIVE) || null;

  let location = null;
  if (currentScene && currentScene.linked_location_id) {
    location = database
      .prepare(`SELECT id, name, description, atmosphere FROM locations WHERE id = ?`)
      .get(currentScene.linked_location_id) || null;
  }

  const lastSession = database
    .prepare(`SELECT id, session_number, date, summary, cliffhanger FROM sessions ORDER BY created_at DESC LIMIT 1`)
    .get() || null;

  return {
    characters,
    npcs,
    currentScene,
    location,
    lastSession,
    activeCampaign,
  };
}
