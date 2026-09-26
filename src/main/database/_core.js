// @ts-check
// Geteilte DB-Instanz und Lifecycle.
// Alle anderen Datenbank-Module greifen via getDb() darauf zu.

import Database from 'better-sqlite3';
import path from 'node:path';
import { mkdirSync, existsSync } from 'node:fs';
import { app } from 'electron';
import { sanitizeName, getBackupDir, MIGRATIONS_KENNUNG } from '../filemanager.js';

/**
 * Spalten, die aus dem Schema geflogen sind und aus bestehenden
 * Kampagnen-Dateien entfernt werden.
 *
 * - npcs.portrait_path: überholt, seit Porträts als Data-URL in der
 *   Tabelle `portraits` liegen. Wurde zuletzt nur noch als Leerstring
 *   geschrieben und nirgends gelesen.
 * - locations.parent_location_id: war für verschachtelte Orte gedacht,
 *   nie an eine Oberfläche angeschlossen.
 */
const ENTFERNTE_SPALTEN = [
  ['npcs', 'portrait_path'],
  ['locations', 'parent_location_id'],
];

let db = null;
let activeCampaign = 'default';

export function getActiveCampaign() {
  return activeCampaign;
}

/**
 * @returns {import('better-sqlite3').Database}
 */
export function getDb() {
  if (!db) throw new Error('Datenbank nicht initialisiert. initDatabase() zuerst aufrufen.');
  return db;
}

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  age INTEGER,
  profession TEXT,
  background TEXT,
  -- Regelwerk: jeder Charakter hat 100 Lebenspunkte.
  hp_current INTEGER DEFAULT 100,
  hp_max INTEGER DEFAULT 100,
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
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS locations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  atmosphere TEXT DEFAULT '',
  type TEXT DEFAULT 'Ort',
  -- Ungenutzt. Die Kartenbilder liegen in der Tabelle maps; ein Ort
  -- verweist über map_id (per Migration ergänzt) auf seine Karte.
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
  -- Ungenutzt. Der KI-Verlauf liegt in chat_messages, weil er zur
  -- Kampagne gehört und nicht zu einer einzelnen Sitzung. Die Spalte
  -- bleibt stehen: sie kostet nichts, und eine Migration auf
  -- bestehenden Kampagnendaten wäre für nichts ein Risiko.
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
  sort_order INTEGER DEFAULT 0,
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
  sort_order INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Ausrüstung',
  rarity TEXT DEFAULT 'Gewöhnlich',
  description TEXT DEFAULT '',
  effect TEXT DEFAULT '',
  value TEXT DEFAULT '',
  quantity INTEGER DEFAULT 1,
  location_id INTEGER,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Karten der Kampagne (Stadt, Dungeon, Weltkarte …). fog ist der Nebel
-- des Krieges als JSON (siehe shared/fog.js). Ohne Changelog: jeder
-- Pinselstrich wäre sonst ein Undo-Schritt.
CREATE TABLE IF NOT EXISTS maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  image_path TEXT DEFAULT '',
  fog TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

-- Ruhmeshalle: verabschiedete Spielercharaktere (gestorben oder im
-- Ruhestand). charakter ist ein Schnappschuss des Bogens als JSON, damit
-- sich die Figur zurückholen lässt.
CREATE TABLE IF NOT EXISTS hall_of_fame (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  art TEXT DEFAULT 'tot',
  datum TEXT DEFAULT '',
  letzte_worte TEXT DEFAULT '',
  taten TEXT DEFAULT '',
  charakter TEXT DEFAULT '{}',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Hinweise und Geheimnisse, die die Gruppe entdecken kann. revealed: 1,
-- sobald die Spieler davon wissen (Datum in revealed_at).
CREATE TABLE IF NOT EXISTS clues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  text TEXT DEFAULT '',
  revealed INTEGER DEFAULT 0,
  revealed_at TEXT,
  linked_scene_id INTEGER,
  linked_location_id INTEGER,
  notes TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Bilder von Karten und Handouts als Data-URL (siehe shared/bilder.js).
-- In der Kampagne statt als Dateipfad, damit Export und Sicherung sie
-- mitnehmen. Eigene Tabelle: die Listen laden sie nie mit.
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  data_url TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

-- Vorbereitete Handouts (Brief, Steckbrief, Bild mit Text), die mit einem
-- Klick ins Spielerfenster gehen. image_path zeigt auf eine Datei.
CREATE TABLE IF NOT EXISTS handouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  text TEXT DEFAULT '',
  image_path TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Chronik der Spielwelt: was wann geschah. world_minutes ist die Zeit
-- des Spielwelt-Kalenders (shared/kalender.js), NULL ohne Kalender.
CREATE TABLE IF NOT EXISTS chronicle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  world_minutes INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Zufallstabellen (Beute, Wetter, Gerüchte …). entries ist eine
-- JSON-Liste von Texten; jeder Eintrag ist gleich wahrscheinlich, ein
-- doppelter zählt entsprechend doppelt.
CREATE TABLE IF NOT EXISTS random_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  entries TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- KI-Chat pro Kampagne. Ohne diese Tabelle begann jeder App-Start mit
-- einem leeren Verlauf: der über einen Spielabend aufgebaute Kontext war
-- am nächsten Abend weg.
CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

-- Kampagnenweite Kleinigkeiten, die in keine der Fachtabellen gehören
-- (z.B. der Pfad zum Kartenbild). Liegt bewusst in der Kampagnen-DB und
-- nicht in den App-Settings, damit ein Export die Angabe mitnimmt.
CREATE TABLE IF NOT EXISTS campaign_meta (
  key TEXT PRIMARY KEY,
  value TEXT DEFAULT '',
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Porträtbilder als Data-URL. Eigene Tabelle, damit die Listen sie nicht
-- bei jedem Laden mitschleppen — siehe database/portraits.js.
CREATE TABLE IF NOT EXISTS portraits (
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (entity_type, entity_id)
);

CREATE TABLE IF NOT EXISTS combat_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now'))
);
`;

/** Liegt die Spalte in dieser Datei (noch) vor? */
function spalteVorhanden(datenbank, tabelle, spalte) {
  try {
    return datenbank.prepare(`PRAGMA table_info(${tabelle})`).all()
      .some((s) => s.name === spalte);
  } catch {
    return false; // Tabelle fehlt — dann auch die Spalte nicht.
  }
}

/**
 * Sicherheitskopie vor einer unumkehrbaren Schema-Änderung.
 *
 * `VACUUM INTO` statt Dateikopie: es läuft auf der offenen Verbindung,
 * zieht den WAL-Inhalt mit und schreibt eine in sich stimmige Datei —
 * ein blosses copyFile der .db liesse alles im WAL Stehende zurück.
 * Das Ziel muss dabei frei sein, VACUUM INTO überschreibt nicht.
 */
function sicherungVorMigration(datenbank, kampagne) {
  const verzeichnis = getBackupDir();
  mkdirSync(verzeichnis, { recursive: true });
  const stempel = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  for (let i = 0; i < 100; i++) {
    const name = i === 0
      ? `${kampagne}-${MIGRATIONS_KENNUNG}-${stempel}.db`
      : `${kampagne}-${MIGRATIONS_KENNUNG}-${stempel}-${i}.db`;
    const ziel = path.join(verzeichnis, name);
    if (existsSync(ziel)) continue;
    datenbank.exec(`VACUUM INTO '${ziel.replace(/'/g, "''")}'`);
    return ziel;
  }
  throw new Error('Kein freier Name für die Migrations-Sicherung gefunden.');
}

/**
 * Entfernt die Spalten aus ENTFERNTE_SPALTEN — einmalig und nur, wenn
 * vorher eine Sicherung geschrieben werden konnte.
 *
 * Scheitert die Sicherung, bleibt das Schema unangetastet. Der Start
 * darf daran nicht hängenbleiben: lieber eine Datei mit zwei toten
 * Spalten als eine Anwendung, die nicht mehr hochkommt.
 *
 * @returns {{sicherung: string, entfernt: string[]}|null}
 */
export function entferneAltlastSpalten(datenbank, kampagne) {
  const faellig = ENTFERNTE_SPALTEN
    .filter(([tabelle, spalte]) => spalteVorhanden(datenbank, tabelle, spalte));
  // Der Normalfall nach dem ersten Start: nichts zu tun, keine Sicherung.
  if (faellig.length === 0) return null;

  let sicherung;
  try {
    sicherung = sicherungVorMigration(datenbank, kampagne);
  } catch (err) {
    console.warn('[Migration] Sicherung fehlgeschlagen, Spalten bleiben:', err?.message);
    return null;
  }

  const entfernt = [];
  for (const [tabelle, spalte] of faellig) {
    try {
      datenbank.exec(`ALTER TABLE ${tabelle} DROP COLUMN ${spalte}`);
      entfernt.push(`${tabelle}.${spalte}`);
    } catch (err) {
      // Einzelne Spalte blockiert (Index, Trigger, View) — die anderen
      // trotzdem versuchen. Die Sicherung von oben deckt beide ab.
      console.warn(`[Migration] ${tabelle}.${spalte} nicht entfernbar:`, err?.message);
    }
  }
  console.log(`[Migration] Entfernt: ${entfernt.join(', ') || 'nichts'} — Sicherung: ${sicherung}`);
  return { sicherung, entfernt };
}

export function initDatabase(campaignName = 'default') {
  // Der Name landet direkt in einem Pfad und in mkdirSync. Hier zu prüfen
  // statt nur am IPC-Rand, damit kein Aufrufer die Prüfung umgehen kann.
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const campaignDir = path.join(app.getPath('userData'), 'kampagnen', safeName);
  mkdirSync(campaignDir, { recursive: true });

  // Erst die neue Datei öffnen und prüfen, dann die alte schliessen.
  // Vorher umgekehrt: war die neue kaputt (keine Datenbank, beschädigt),
  // stand die App ohne brauchbare Verbindung da, zeigte aber weiter die
  // alte Kampagne an — jede Aktion scheiterte danach.
  const dbPath = path.join(campaignDir, 'kampagne.db');
  let neu = null;
  try {
    neu = new Database(dbPath);
    neu.pragma('journal_mode = WAL');
    neu.pragma('foreign_keys = ON');
    neu.exec(SCHEMA_SQL);
  } catch (err) {
    try { neu?.close(); } catch { /* nie richtig offen */ }
    throw new Error(`Kampagne „${safeName}“ lässt sich nicht öffnen: ${err.message}`);
  }

  // Die alte Verbindung schliessen, sonst bleibt das Handle (inklusive
  // WAL-Dateien) bis zum Prozessende offen.
  if (db) {
    try { db.close(); } catch { /* bereits geschlossen */ }
  }
  db = neu;
  // Sofort mit umstellen, nicht erst am Ende: wirft eine Migration unten,
  // zeigte der Name sonst auf die alte Kampagne, die Verbindung aber auf
  // die neue — Backup und Export sicherten dann die falsche Datenbank
  // unter dem alten Namen.
  activeCampaign = safeName;

  // Altlast: enemy_templates lag früher pro Kampagne und wurde nie von
  // Code berührt. Das Bestiarium liegt jetzt global in bestiarium.db.
  // Nur wegräumen, wenn die Tabelle tatsächlich leer ist — sollte doch
  // jemand von Hand Zeilen eingetragen haben, bleiben sie erhalten.
  try {
    const vorhanden = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='enemy_templates'")
      .get();
    if (vorhanden) {
      const { anzahl } = db.prepare('SELECT COUNT(*) AS anzahl FROM enemy_templates').get();
      if (anzahl === 0) db.exec('DROP TABLE enemy_templates');
    }
  } catch { /* Aufräumen ist optional, ein Fehler darf den Start nicht kippen */ }

  // FTS5-Setup: Volltext-Suche über externe Inhalts-Tabellen.
  // Wir nutzen FTS5 mit content='characters' (und analog für andere
  // Tabellen), das die Indizierung in einem separaten Index-Speicher
  // hält. Trigger synchronisieren bei INSERT/UPDATE/DELETE.
  setupFts();

  // Migrationen
  const migrations = [
    `ALTER TABLE locations ADD COLUMN updated_at TEXT DEFAULT (datetime('now'))`,
    `ALTER TABLE sessions ADD COLUMN updated_at TEXT DEFAULT (datetime('now'))`,
    // Manuelle Reihenfolge per Drag-and-Drop. Bestehende Zeilen bekommen
    // 0 und behalten damit ihre bisherige Sortierung untereinander.
    ...SORTIERBAR.filter((t) => t !== 'story_scenes')
      .map((t) => `ALTER TABLE ${t} ADD COLUMN sort_order INTEGER DEFAULT 0`),
    // Auf welcher Karte der Marker eines Ortes sitzt.
    'ALTER TABLE locations ADD COLUMN map_id INTEGER',
    // Getrennte KI-Verläufe (siehe chat.js); Bestehendes gehört zum Spielabend.
    "ALTER TABLE chat_messages ADD COLUMN thread TEXT DEFAULT 'spiel'",
    // Anfrage-ID einer KI-Antwort, um ihre Änderungen zurückzunehmen.
    'ALTER TABLE chat_messages ADD COLUMN request_id TEXT',
    // Frist einer Quest in Spielwelt-Minuten (shared/kalender.js), NULL = keine.
    'ALTER TABLE quests ADD COLUMN deadline_minutes INTEGER',
    // Regelwerk: Begabungswerte, verbrauchte Geistesblitzpunkte (je
    // Begabung) und vereinbarte Vor-/Nachteile eines Charakters.
    "ALTER TABLE characters ADD COLUMN begabungen TEXT DEFAULT '{}'",
    "ALTER TABLE characters ADD COLUMN geistesblitz_verbraucht TEXT DEFAULT '{}'",
    "ALTER TABLE characters ADD COLUMN vor_nachteile TEXT DEFAULT '[]'",
    // Erinnerung, die beim Aktivieren einer Szene erscheint.
    "ALTER TABLE story_scenes ADD COLUMN reminder TEXT DEFAULT ''",
    // Begegnungstabelle eines Ortes (JSON, siehe shared/begegnungen.js).
    "ALTER TABLE locations ADD COLUMN encounters TEXT DEFAULT '[]'",
    // Ansehen der Gruppe bei einer Fraktion, -3 bis +3 (shared/ansehen.js).
    'ALTER TABLE factions ADD COLUMN reputation INTEGER DEFAULT 0',
    // Stimmung einer Szene fürs Spielerfenster (shared/stimmung.js).
    "ALTER TABLE story_scenes ADD COLUMN mood TEXT DEFAULT ''",
    // Persönliche Ziele eines Charakters (JSON, siehe shared/ziele.js).
    "ALTER TABLE characters ADD COLUMN ziele TEXT DEFAULT '[]'",
    // Beziehungen eines NSC (JSON wie characters.relationships).
    "ALTER TABLE npcs ADD COLUMN relationships TEXT DEFAULT '[]'",
    // Schlagworte eines Gegenstands (",a,b,", siehe shared/tags.js).
    "ALTER TABLE items ADD COLUMN tags TEXT DEFAULT ''",
  ];
  for (const sql of migrations) {
    try { db.prepare(sql).run(); } catch { /* Spalte existiert bereits */ }
  }
  // Indizes für die häufigen Abfragen. Nach den Migrationen: thread kommt
  // erst per ALTER TABLE. Ohne idx_changelog_source zählte "chat:history"
  // für jede KI-Antwort das ganze Protokoll durch — bei ~24 000 Einträgen
  // 220 ms bei jedem Start und Kampagnenwechsel, mit Index unter 5 ms.
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_changelog_source ON changelog(source);
    CREATE INDEX IF NOT EXISTS idx_changelog_eintrag ON changelog(entity_type, entity_id);
    CREATE INDEX IF NOT EXISTS idx_chat_thread ON chat_messages(thread, id);
  `);
  fuegeBekanntHinzu(db);
  uebernehmeEinzelkarte(db);

  // Läuft NACH setupFts(): die Trigger sind in einer bestehenden Datei
  // ohnehin schon da, DROP COLUMN muss also mit ihnen zurechtkommen.
  // Hier zu stehen macht das sichtbar, statt es zu umgehen.
  entferneAltlastSpalten(db, safeName);

  return db;
}

/**
 * "Den Spielern bekannt" (NSCs, Orte, Fraktionen): entscheidet, was die
 * Spielerfassung des Kompendiums zeigt. Neues ist zunächst unbekannt —
 * ein frisch angelegter Schurke soll nicht aus Versehen auftauchen. Was es
 * beim Nachrüsten schon gab, gilt als bekannt; so ändert sich an einer
 * bestehenden Kampagne nichts, bis die Spielleitung etwas umstellt.
 */
export const BEKANNT_TABELLEN = Object.freeze(['npcs', 'locations', 'factions']);

function fuegeBekanntHinzu(datenbank) {
  for (const tabelle of BEKANNT_TABELLEN) {
    const vorhanden = datenbank.prepare(`PRAGMA table_info(${tabelle})`).all().some((s) => s.name === 'bekannt');
    if (vorhanden) continue;
    datenbank.transaction(() => {
      datenbank.exec(`ALTER TABLE ${tabelle} ADD COLUMN bekannt INTEGER DEFAULT 0`);
      datenbank.exec(`UPDATE ${tabelle} SET bekannt = 1`);
    })();
  }
}

/**
 * Früher hatte eine Kampagne genau eine Karte: Bildpfad und Nebel lagen in
 * campaign_meta ('mapImagePath', 'mapFog'). Einmalig in die Tabelle maps
 * übernehmen, samt der vorhandenen Marker. Die alten Schlüssel werden
 * danach gelöscht — sonst entstünde die Karte neu, sobald jemand alle
 * Karten gelöscht hat.
 */
export function uebernehmeEinzelkarte(datenbank) {
  const alt = (key) => datenbank.prepare('SELECT value FROM campaign_meta WHERE key = ?').get(key)?.value || '';
  const pfad = alt('mapImagePath');
  if (!pfad) return null;
  return datenbank.transaction(() => {
    const vorhanden = datenbank.prepare('SELECT COUNT(*) AS n FROM maps').get().n;
    let id = null;
    if (vorhanden === 0) {
      id = Number(datenbank.prepare('INSERT INTO maps (name, image_path, fog) VALUES (?, ?, ?)')
        .run('Karte', pfad, alt('mapFog')).lastInsertRowid);
      datenbank.prepare('UPDATE locations SET map_id = ? WHERE map_id IS NULL AND marker_x IS NOT NULL').run(id);
      datenbank.prepare(`INSERT INTO campaign_meta (key, value) VALUES ('activeMapId', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(String(id));
    }
    datenbank.prepare("DELETE FROM campaign_meta WHERE key IN ('mapImagePath', 'mapFog')").run();
    return id;
  })();
}

/**
 * Volltext-indizierte Spalten je Tabelle; die FTS-Tabelle heisst
 * `<tabelle>_fts`. Einzige Quelle für Index und Suche (search.js) — zwei
 * getrennt gepflegte Listen liefen sonst auseinander, und die Suche fände
 * Treffer, deren Fundstelle sie nicht anzeigen kann.
 */
export const FTS_SPALTEN = Object.freeze({
  characters: ['name', 'profession', 'background', 'notes'],
  npcs: ['name', 'role', 'description', 'motivation', 'faction', 'specials', 'notes'],
  story_scenes: ['title', 'description', 'dm_notes'],
  locations: ['name', 'description', 'atmosphere', 'secrets'],
  notes: ['title', 'content', 'folder'],
  items: ['name', 'description', 'effect', 'notes'],
  quests: ['title', 'description', 'reward'],
});

/**
 * Erstellt die FTS5-Indizes und Trigger. Bestehende Daten werden
 * einmalig indiziert. Bei späteren Änderungen synchronisieren die
 * Trigger automatisch.
 */
function setupFts() {
  for (const [table, cols] of Object.entries(FTS_SPALTEN)) {
    const name = `${table}_fts`;
    const colList = cols.join(', ');
    // FTS5-Tabelle mit content-mode 'content' anlegen, die Felder
    // sind 'rowid', 'name', 'profession', ...
    try {
      db.prepare(`CREATE VIRTUAL TABLE IF NOT EXISTS ${name} USING fts5(${colList}, content='${table}', content_rowid='id')`).run();
    } catch (err) {
      // Falls die Tabelle schon existiert, fuehre nichts aus
      console.warn(`[db] FTS5-Tabelle ${name} konnte nicht angelegt werden:`, err.message);
      continue;
    }

    // Trigger, um die FTS-Tabelle mit der Haupttabelle synchron zu halten
    const newCols = cols.map((c) => 'new.' + c).join(', ');
    const oldCols = cols.map((c) => 'old.' + c).join(', ');
    const triggers = [
      { sql: `CREATE TRIGGER IF NOT EXISTS ${table}_ai AFTER INSERT ON ${table} BEGIN INSERT INTO ${name}(rowid, ${colList}) VALUES (new.id, ${newCols}); END;` },
      { sql: `CREATE TRIGGER IF NOT EXISTS ${table}_ad AFTER DELETE ON ${table} BEGIN INSERT INTO ${name}(${name}, rowid, ${colList}) VALUES ('delete', old.id, ${oldCols}); END;` },
      { sql: `CREATE TRIGGER IF NOT EXISTS ${table}_au AFTER UPDATE ON ${table} BEGIN INSERT INTO ${name}(${name}, rowid, ${colList}) VALUES ('delete', old.id, ${oldCols}); INSERT INTO ${name}(rowid, ${colList}) VALUES (new.id, ${newCols}); END;` },
    ];
    for (const { sql } of triggers) {
      try { db.prepare(sql).run(); } catch { /* Trigger existiert bereits */ }
    }

    // Index bei jedem Start aus der Inhaltstabelle neu aufbauen.
    //
    // Vorher: nur "wenn die FTS-Tabelle leer ist" — aber count(*) auf
    // einer FTS5-Tabelle mit content='…' zählt die Zeilen der
    // Inhaltstabelle, nicht des Index. Einträge, die älter waren als die
    // Volltextsuche, wurden so nie indiziert: die Suche fand sie nicht,
    // und das erste UPDATE scheiterte im Trigger mit "database disk image
    // is malformed" (FTS-'delete' für einen nie indizierten Eintrag).
    // 'rebuild' repariert auch einen bereits verdorbenen Index.
    // ponytail: O(Zeilen) je Start; bei Kampagnen mit zehntausenden
    // Einträgen nur noch bei Bedarf (integrity-check) neu aufbauen.
    db.prepare(`INSERT INTO ${name}(${name}) VALUES ('rebuild')`).run();
  }
}

export function closeDatabase() {
  db?.close();
  db = null;
}

export function parseJsonFields(row, jsonFields) {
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

export function stringifyJsonFields(data, jsonFields) {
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

const ALLOWED_TABLES = new Set([
  'characters', 'npcs', 'story_scenes', 'plot_hooks', 'locations',
  'sessions', 'notes', 'quests', 'factions', 'items', 'random_tables', 'chronicle', 'handouts', 'clues',
]);

const ALLOWED_WHERE_COLUMNS = {
  characters: new Set(['name', 'profession', 'background']),
  npcs: new Set(['name', 'role', 'faction', 'category', 'disposition', 'location_id']),
  story_scenes: new Set(['title', 'status', 'act', 'chapter']),
  plot_hooks: new Set(['description']),
  locations: new Set(['name', 'type']),
  sessions: new Set(['session_number', 'date']),
  notes: new Set(['folder', 'title', 'content']),
  quests: new Set(['title', 'status', 'priority']),
  factions: new Set(['name', 'alignment', 'description']),
  items: new Set(['name', 'category', 'rarity', 'description', 'location_id']),
  random_tables: new Set(['name']),
  handouts: new Set(['title']),
  clues: new Set(['title']),
};

export function assertTable(table) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Unbekannte Tabelle: ${table}`);
  }
}

// Erlaubte ORDER-BY-Klauseln je Tabelle (Whitelist, verhindert SQL-Injection).
const ALLOWED_ORDER_COLUMNS = {
  characters: new Set(['name', 'created_at', 'updated_at']),
  npcs: new Set(['name', 'created_at', 'updated_at']),
  story_scenes: new Set(['act', 'chapter', 'sort_order', 'title', 'created_at']),
  plot_hooks: new Set(['sort_order', 'created_at']),
  locations: new Set(['name', 'created_at', 'updated_at']),
  sessions: new Set(['session_number', 'date', 'created_at']),
  notes: new Set(['title', 'updated_at', 'created_at']),
  quests: new Set(['sort_order', 'title', 'priority', 'created_at']),
  factions: new Set(['sort_order', 'name', 'created_at']),
  items: new Set(['name', 'category', 'rarity', 'created_at', 'updated_at']),
  random_tables: new Set(['name']),
  handouts: new Set(['title']),
  clues: new Set(['title', 'revealed']),
};

// Spalten, die nicht alphabetisch sortiert werden duerfen. 'Kritisch' <
// 'Niedrig' < 'Normal' im Textvergleich — eine Prioritäts-Sortierung
// hätte die kritischen Quests also ans Ende gestellt. Die Ausdrücke
// stammen ausschließlich aus dieser Whitelist, nie aus Aufruferdaten.
const ORDER_EXPRESSIONS = {
  items: {
    rarity: `CASE rarity WHEN 'Einzigartig' THEN 3 WHEN 'Selten' THEN 2 WHEN 'Ungewöhnlich' THEN 1 ELSE 0 END`,
  },
  quests: {
    priority: `CASE priority WHEN 'Kritisch' THEN 3 WHEN 'Normal' THEN 2 WHEN 'Niedrig' THEN 1 ELSE 0 END`,
  },
};

function orderExpression(table, column) {
  return ORDER_EXPRESSIONS[table]?.[column] ?? column;
}

/**
 * @param {string} table
 * @param {Object<string, any>} where
 * @param {string[]} jsonFields
 * @param {{order?: Array<[string, ('ASC'|'DESC')?]>}} [options] Sortierung,
 *   erstes Kriterium zuerst; nicht freigegebene Spalten werden übergangen
 * @returns {Object[]}
 */
export function dbGetAll(table, where = {}, jsonFields = [], options = {}) {
  assertTable(table);
  const database = getDb();
  const allowedCols = ALLOWED_WHERE_COLUMNS[table] || new Set();
  const allowedOrder = ALLOWED_ORDER_COLUMNS[table] || new Set();
  const keys = Object.keys(where).filter(
    (k) => where[k] !== undefined && where[k] !== null && where[k] !== '',
  );

  let sql = `SELECT * FROM ${table}`;
  const params = [];

  if (keys.length > 0) {
    const conditions = keys.map((k) => {
      if (k === 'search') {
        // search: LIKE über alle erlaubten Textspalten der Tabelle
        const textCols = Array.from(allowedCols).filter((c) => c !== 'search');
        if (textCols.length === 0) {
          throw new Error(`search fuer Tabelle "${table}" nicht unterstuetzt.`);
        }
        const like = `%${where[k]}%`;
        const parts = textCols.map((c) => {
          params.push(like);
          return `${c} LIKE ?`;
        });
        return `(${parts.join(' OR ')})`;
      }
      if (!allowedCols.has(k)) {
        throw new Error(`Spalte "${k}" für Tabelle "${table}" nicht erlaubt.`);
      }
      params.push(where[k]);
      return `${k} = ?`;
    });
    sql += ` WHERE ${conditions.join(' AND ')}`;
  }

  const order = (options.order || [])
    .filter(([spalte]) => allowedOrder.has(spalte))
    .map(([spalte, dir]) => `${orderExpression(table, spalte)} ${dir === 'DESC' ? 'DESC' : 'ASC'}`);
  if (order.length > 0) sql += ` ORDER BY ${order.join(', ')}`;

  const rows = database.prepare(sql).all(...params);
  return rows.map((row) => parseJsonFields(row, jsonFields));
}

export function dbInsert(table, data, jsonFields = [], entityType = null) {
  assertTable(table);
  const database = getDb();
  const prepared = stringifyJsonFields(data, jsonFields);

  const cols = Object.keys(prepared);
  for (const c of cols) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(c)) {
      throw new Error(`Ungültiger Spaltenname: ${c}`);
    }
  }
  const placeholders = cols.map(() => '?').join(', ');
  const values = cols.map((c) => prepared[c]);

  // Datensatz und Changelog-Eintrag gemeinsam oder gar nicht: sonst gäbe
  // es Änderungen, die sich nicht rückgängig machen lassen.
  return database.transaction(() => {
    const result = database
      .prepare(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`)
      .run(...values);
    writeChangelog(entityType, result.lastInsertRowid, 'create', null, data);
    return result.lastInsertRowid;
  })();
}

export function dbUpdate(table, id, data, jsonFields = [], entityType = null, withTimestamp = true) {
  assertTable(table);
  const database = getDb();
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

  return database.transaction(() => {
    const oldValue = entityType ? vorherZustand(database, table, id) : null;
    const result = database
      .prepare(`UPDATE ${table} SET ${setClauses.join(', ')} WHERE id = ?`)
      .run(...values);
    // Nichts getroffen (Eintrag inzwischen gelöscht, etwa durch einen
    // Auto-Save, der nach dem Löschen noch nachzieht): kein Protokoll —
    // sonst stünde dort eine Änderung an etwas, das es nicht gibt.
    if (result.changes > 0) writeChangelog(entityType, id, 'update', oldValue, data);
    return result.changes;
  })();
}

export function dbDelete(table, id, entityType = null) {
  assertTable(table);
  const database = getDb();
  database.transaction(() => {
    const oldValue = entityType ? vorherZustand(database, table, id) : null;
    database.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
    writeChangelog(entityType, id, 'delete', oldValue, null);
  })();
}

/**
 * Nur die Felder, die `table` heute als Spalte hat. Für Daten aus einer
 * anderen Schema-Fassung (ältere Kampagne, Schnappschuss der Ruhmeshalle):
 * eine dort noch vorhandene, hier entfernte Spalte liess das INSERT sonst
 * mit "no column named …" scheitern.
 */
export function nurSpaltenVon(table, data) {
  assertTable(table);
  const spalten = new Set(getDb().prepare(`PRAGMA table_info(${table})`).all().map((s) => s.name));
  return Object.fromEntries(Object.entries(data).filter(([k]) => spalten.has(k)));
}

function vorherZustand(database, table, id) {
  return database.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id);
}

/** Tabellen mit manueller Reihenfolge (Spalte sort_order). */
const SORTIERBAR = ['story_scenes', 'quests', 'factions', 'plot_hooks'];

/** sort_order für einen neuen Eintrag: ans Ende der Liste. */
export function naechsteSortierung(table) {
  if (!SORTIERBAR.includes(table)) throw new Error(`Nicht sortierbar: ${table}`);
  return getDb().prepare(`SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM ${table}`).get().n;
}

/**
 * Übernimmt eine per Drag-and-Drop gesetzte Reihenfolge. Ohne Changelog:
 * das Verschieben ist keine inhaltliche Änderung, und je Eintrag eine
 * Undo-Zeile würde die Liste der echten Änderungen zuschütten.
 * @param {string} table
 * @param {number[]} ids in der gewünschten Reihenfolge
 */
export function dbReorder(table, ids) {
  if (!SORTIERBAR.includes(table)) throw new Error(`Nicht sortierbar: ${table}`);
  if (!Array.isArray(ids) || !ids.every(Number.isInteger)) throw new Error('Ungültige ID-Liste.');
  const database = getDb();
  const stmt = database.prepare(`UPDATE ${table} SET sort_order = ? WHERE id = ?`);
  database.transaction(() => ids.forEach((id, i) => stmt.run(i + 1, id)))();
}

// Wer gerade schreibt: 'manual' oder 'ki:<Anfrage-ID>' (siehe mitQuelle).
let aktuelleQuelle = 'manual';

/**
 * Führt `fn` aus und schreibt jeden Changelog-Eintrag darin unter
 * `quelle`. So lassen sich alle Änderungen einer KI-Antwort gemeinsam
 * zurücknehmen. Nur für synchrone Arbeit: über ein await hinweg würde die
 * Quelle an fremden Schreibvorgängen kleben.
 */
export function mitQuelle(quelle, fn) {
  const vorher = aktuelleQuelle;
  aktuelleQuelle = quelle;
  try {
    return fn();
  } finally {
    aktuelleQuelle = vorher;
  }
}

export function writeChangelog(entityType, entityId, action, oldValue, newValue) {
  if (!entityType) return;
  const database = getDb();
  database
    .prepare(
      `INSERT INTO changelog (entity_type, entity_id, action, old_value, new_value, source)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      entityType,
      entityId,
      action,
      oldValue != null ? JSON.stringify(oldValue) : null,
      newValue != null ? JSON.stringify(newValue) : null,
      aktuelleQuelle,
    );
}

