//! SQLite-Schemata, FTS5-Konfiguration und Tabellen-Whitelists.
//!
//! Das Schema ist für den Rust-Neubau sauber aus einem Guss formuliert:
//! alle finalen Spalten sind direkt enthalten, entfernte Altlast-Spalten
//! (`npcs.portrait_path`, `locations.parent_location_id`) fehlen von Anfang an.

use rusqlite::Connection;

use super::DbResult;

pub const SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS characters (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  age INTEGER,
  profession TEXT DEFAULT '',
  background TEXT DEFAULT '',
  hp_current INTEGER DEFAULT 100,
  hp_max INTEGER DEFAULT 100,
  skills TEXT DEFAULT '{}',
  inventory TEXT DEFAULT '[]',
  relationships TEXT DEFAULT '[]',
  notes TEXT DEFAULT '',
  is_player_character INTEGER DEFAULT 1,
  begabungen TEXT DEFAULT '{}',
  geistesblitz_verbraucht TEXT DEFAULT '{}',
  vor_nachteile TEXT DEFAULT '[]',
  ziele TEXT DEFAULT '[]',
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
  relationships TEXT DEFAULT '[]',
  bekannt INTEGER DEFAULT 0,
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
  reminder TEXT DEFAULT '',
  mood TEXT DEFAULT '',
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
  marker_x REAL,
  marker_y REAL,
  secrets TEXT DEFAULT '',
  linked_npc_ids TEXT DEFAULT '[]',
  map_id INTEGER,
  encounters TEXT DEFAULT '[]',
  bekannt INTEGER DEFAULT 0,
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
  deadline_minutes INTEGER,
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
  reputation INTEGER DEFAULT 0,
  bekannt INTEGER DEFAULT 0,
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
  tags TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS maps (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  image_path TEXT DEFAULT '',
  fog TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now'))
);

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

CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  data_url TEXT NOT NULL,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS handouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  text TEXT DEFAULT '',
  image_path TEXT DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chronicle (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  world_minutes INTEGER,
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS random_tables (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  entries TEXT DEFAULT '[]',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  thread TEXT DEFAULT 'spiel',
  request_id TEXT,
  created_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS campaign_meta (
  key TEXT PRIMARY KEY,
  value TEXT DEFAULT '',
  updated_at TEXT DEFAULT (datetime('now'))
);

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

CREATE INDEX IF NOT EXISTS idx_changelog_source ON changelog(source);
CREATE INDEX IF NOT EXISTS idx_changelog_eintrag ON changelog(entity_type, entity_id);
CREATE INDEX IF NOT EXISTS idx_chat_thread ON chat_messages(thread, id);
"#;

pub const BESTIARY_SCHEMA_SQL: &str = r#"
CREATE TABLE IF NOT EXISTS enemy_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  setting TEXT NOT NULL DEFAULT 'Allgemein',
  species TEXT NOT NULL DEFAULT 'Unbekannt',
  combat_role TEXT NOT NULL DEFAULT 'Unbestimmt',
  environment TEXT NOT NULL DEFAULT 'Überall',
  occurrence TEXT NOT NULL DEFAULT 'Einzelgänger',
  tags TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  hp INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  attacks TEXT DEFAULT '[]',
  specials TEXT DEFAULT '',
  difficulty TEXT DEFAULT 'Mittel',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS item_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT DEFAULT 'Ausrüstung',
  rarity TEXT DEFAULT 'Gewöhnlich',
  value TEXT DEFAULT '',
  description TEXT DEFAULT '',
  effect TEXT DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS portraits (
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (entity_type, entity_id)
);

CREATE INDEX IF NOT EXISTS idx_templates_setting ON enemy_templates(setting);
CREATE INDEX IF NOT EXISTS idx_templates_species ON enemy_templates(species);
CREATE INDEX IF NOT EXISTS idx_templates_role ON enemy_templates(combat_role);
CREATE INDEX IF NOT EXISTS idx_templates_environment ON enemy_templates(environment);
"#;

pub const FTS_SPALTEN: &[(&str, &[&str])] = &[
    (
        "characters",
        &["name", "profession", "background", "notes", "skills", "inventory"],
    ),
    (
        "npcs",
        &[
            "name",
            "role",
            "description",
            "motivation",
            "faction",
            "specials",
            "notes",
            "skills",
            "attacks",
        ],
    ),
    ("story_scenes", &["title", "description", "dm_notes"]),
    ("locations", &["name", "description", "atmosphere", "secrets"]),
    ("notes", &["title", "content", "folder", "tags"]),
    ("items", &["name", "description", "effect", "notes", "tags"]),
    ("quests", &["title", "description", "reward"]),
];

pub const ENTITY_TABLE_MAP: &[(&str, &str)] = &[
    ("character", "characters"),
    ("npc", "npcs"),
    ("scene", "story_scenes"),
    ("plot_hook", "plot_hooks"),
    ("location", "locations"),
    ("session", "sessions"),
    ("note", "notes"),
    ("quest", "quests"),
    ("faction", "factions"),
    ("item", "items"),
    ("random_table", "random_tables"),
    ("chronicle_entry", "chronicle"),
    ("handout", "handouts"),
    ("clue", "clues"),
];

pub const ALLOWED_TABLES: &[&str] = &[
    "characters",
    "npcs",
    "story_scenes",
    "plot_hooks",
    "locations",
    "sessions",
    "notes",
    "quests",
    "factions",
    "items",
    "random_tables",
    "chronicle",
    "handouts",
    "clues",
];

pub const SORTIERBAR: &[&str] = &["story_scenes", "quests", "factions", "plot_hooks"];

pub const META_KEYS: &[&str] = &[
    "playerHandout",
    "activeMapId",
    "worldCalendar",
    "pinboard",
    "spotlight",
    "safety",
    "itemFilter",
];

pub fn get_table_for_entity(entity_type: &str) -> Option<&'static str> {
    ENTITY_TABLE_MAP
        .iter()
        .find(|(et, _)| *et == entity_type)
        .map(|(_, t)| *t)
}

pub fn entity_types_for_table(table: &str) -> Vec<&'static str> {
    ENTITY_TABLE_MAP
        .iter()
        .filter(|(_, t)| *t == table)
        .map(|(et, _)| *et)
        .collect()
}

pub fn is_allowed_table(table: &str) -> bool {
    ALLOWED_TABLES.contains(&table)
}

pub fn is_valid_meta_key(key: &str) -> bool {
    META_KEYS.contains(&key)
}

pub fn is_valid_column_ident(col: &str) -> bool {
    let mut chars = col.chars();
    let Some(first) = chars.next() else {
        return false;
    };
    (first.is_ascii_alphabetic() || first == '_')
        && chars.all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn fts_spalten_lesen(conn: &Connection, table_name: &str) -> Vec<String> {
    let Ok(mut stmt) = conn.prepare(&format!("PRAGMA table_info({table_name})")) else {
        return Vec::new();
    };
    let Ok(rows) = stmt.query_map([], |r| r.get::<_, String>(1)) else {
        return Vec::new();
    };
    rows.flatten().collect()
}

pub fn setup_fts(conn: &Connection) -> DbResult<()> {
    for &(table, cols) in FTS_SPALTEN {
        let name = format!("{table}_fts");
        let existing_cols = fts_spalten_lesen(conn, &name);
        let expected_cols: Vec<String> = cols.iter().map(|c| (*c).to_string()).collect();

        if !existing_cols.is_empty() && existing_cols != expected_cols {
            for suffix in ["ai", "ad", "au"] {
                conn.execute(&format!("DROP TRIGGER IF EXISTS {table}_{suffix}"), [])?;
            }
            conn.execute(&format!("DROP TABLE IF EXISTS {name}"), [])?;
        }

        let col_list = cols.join(", ");
        conn.execute(
            &format!(
                "CREATE VIRTUAL TABLE IF NOT EXISTS {name} USING fts5({col_list}, content='{table}', content_rowid='id')"
            ),
            [],
        )?;

        let new_cols = cols.iter().map(|c| format!("new.{c}")).collect::<Vec<_>>().join(", ");
        let old_cols = cols.iter().map(|c| format!("old.{c}")).collect::<Vec<_>>().join(", ");

        let triggers = [
            format!(
                "CREATE TRIGGER IF NOT EXISTS {table}_ai AFTER INSERT ON {table} BEGIN INSERT INTO {name}(rowid, {col_list}) VALUES (new.id, {new_cols}); END;"
            ),
            format!(
                "CREATE TRIGGER IF NOT EXISTS {table}_ad AFTER DELETE ON {table} BEGIN INSERT INTO {name}({name}, rowid, {col_list}) VALUES ('delete', old.id, {old_cols}); END;"
            ),
            format!(
                "CREATE TRIGGER IF NOT EXISTS {table}_au AFTER UPDATE ON {table} BEGIN INSERT INTO {name}({name}, rowid, {col_list}) VALUES ('delete', old.id, {old_cols}); INSERT INTO {name}(rowid, {col_list}) VALUES (new.id, {new_cols}); END;"
            ),
        ];
        for sql in triggers {
            conn.execute(&sql, [])?;
        }
        conn.execute(&format!("INSERT INTO {name}({name}) VALUES ('rebuild')"), [])?;
    }
    Ok(())
}
