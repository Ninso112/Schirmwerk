//! Kampagnen-Datenbank (`kampagne.db`): Verbindung, CRUD mit Änderungsprotokoll
//! sowie alle Domänen-Abfragen.

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use rusqlite::{params, Connection, OptionalExtension, Row, ToSql};
use serde_json::{Map, Value};

use crate::ansehen::klemme_ansehen;
use crate::begegnungen::lese_begegnungen_json;
use crate::bestiary::{parse_attacks_json, parse_skills_json};
use crate::beziehungsnetz::lese_beziehungen_json;
use crate::bilder::{bild_ref, ist_dateipfad};
use crate::kampagnen_vorlagen::finde_vorlage;
use crate::kalender::{lese_kalender, schreibe_kalender, KALENDER_META_KEY};
use crate::portraits::{ist_bild_data_url, ist_portrait_typ, MAX_QUELLE_BYTES};
use crate::regelwerk::{BegabungWerte, VorNachteil};
use crate::tags::{normalisiere_tags, schreibe_item_filter, ITEM_FILTER_META_KEY};
use crate::zeit::heute_lokal;
use crate::ziele::lese_ziele_json;

use super::bestiary_db::{json_to_sqlite_val, sqlite_val_to_json};
use super::changelog::{
    changelog_fuer_eintrag, list_changelog, redo_changelog_entry, undo_changelog_entry,
    undo_quelle, write_changelog_entry, zaehle_quelle,
};
use super::models::*;
use super::schema::{
    is_allowed_table, is_valid_column_ident, is_valid_meta_key, setup_fts, SCHEMA_SQL, SORTIERBAR,
};
use super::{DbError, DbResult};

const CHAT_THREADS: &[&str] = &["spiel", "vorbereitung"];
const PERSISTIERTE_ROLLEN: &[&str] = &["user", "assistant"];
pub const MAX_CHAT_MESSAGES: usize = 500;

pub struct KampagneDb {
    pub(crate) conn: Connection,
    pub(crate) name: String,
    pub(crate) quelle: String,
}

impl KampagneDb {
    pub fn open(path: &Path, name: impl Into<String>) -> DbResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        Self::init_conn(conn, name.into())
    }

    pub fn open_in_memory(name: impl Into<String>) -> DbResult<Self> {
        let conn = Connection::open_in_memory()?;
        conn.pragma_update(None, "foreign_keys", "ON")?;
        Self::init_conn(conn, name.into())
    }

    fn init_conn(conn: Connection, name: String) -> DbResult<Self> {
        conn.execute_batch(SCHEMA_SQL)?;
        setup_fts(&conn)?;
        Ok(Self {
            conn,
            name,
            quelle: "manual".to_string(),
        })
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn conn_mut(&mut self) -> &mut Connection {
        &mut self.conn
    }

    /// Führt `f` mit einer bestimmten Changelog-Quelle aus (z.B. `"ki:anfrage-1"`).
    pub fn mit_quelle<R>(&mut self, quelle: &str, f: impl FnOnce(&mut Self) -> DbResult<R>) -> DbResult<R> {
        let vorher = std::mem::replace(&mut self.quelle, quelle.to_string());
        let res = f(self);
        self.quelle = vorher;
        res
    }

    pub fn aktuelle_quelle(&self) -> &str {
        &self.quelle
    }

    // --- Generische DB-Operationen mit Changelog ---

    pub fn insert_row(
        &mut self,
        table: &str,
        data: &Map<String, Value>,
        json_fields: &[&str],
        entity_type: Option<&str>,
    ) -> DbResult<i64> {
        if !is_allowed_table(table) {
            return Err(DbError::Validierung(format!("Unbekannte Tabelle: {table}")));
        }
        let prepared = stringify_json_fields(data, json_fields);
        let mut cols: Vec<String> = prepared.keys().cloned().collect();
        cols.sort();
        for c in &cols {
            if !is_valid_column_ident(c) {
                return Err(DbError::Validierung(format!("Ungültiger Spaltenname: {c}")));
            }
        }
        let placeholders = (1..=cols.len())
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let vals: Vec<rusqlite::types::Value> =
            cols.iter().map(|c| json_to_sqlite_val(&prepared[c])).collect();
        let sql = format!(
            "INSERT INTO {table} ({}) VALUES ({placeholders})",
            cols.join(", ")
        );
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();

        let quelle = self.quelle.clone();
        let tx = self.conn.transaction()?;
        tx.execute(&sql, refs.as_slice())?;
        let id = tx.last_insert_rowid();
        if let Some(et) = entity_type {
            let new_val = Value::Object(data.clone());
            write_changelog_entry(&tx, et, id, "create", None, Some(&new_val), &quelle)?;
        }
        tx.commit()?;
        Ok(id)
    }

    pub fn update_row(
        &mut self,
        table: &str,
        id: i64,
        data: &Map<String, Value>,
        json_fields: &[&str],
        entity_type: Option<&str>,
        with_timestamp: bool,
    ) -> DbResult<usize> {
        if !is_allowed_table(table) {
            return Err(DbError::Validierung(format!("Unbekannte Tabelle: {table}")));
        }
        let prepared = stringify_json_fields(data, json_fields);
        let mut cols: Vec<String> = prepared.keys().cloned().collect();
        cols.sort();
        for c in &cols {
            if !is_valid_column_ident(c) {
                return Err(DbError::Validierung(format!("Ungültiger Spaltenname: {c}")));
            }
        }
        if cols.is_empty() {
            return Ok(0);
        }

        let mut set_clauses: Vec<String> = cols
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{c} = ?{}", i + 1))
            .collect();
        if with_timestamp {
            set_clauses.push("updated_at = datetime('now')".to_string());
        }
        let mut vals: Vec<rusqlite::types::Value> =
            cols.iter().map(|c| json_to_sqlite_val(&prepared[c])).collect();
        vals.push(rusqlite::types::Value::Integer(id));
        let sql = format!(
            "UPDATE {table} SET {} WHERE id = ?{}",
            set_clauses.join(", "),
            vals.len()
        );
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();

        let quelle = self.quelle.clone();
        let tx = self.conn.transaction()?;
        let old_val = if entity_type.is_some() {
            vorher_zustand(&tx, table, id)?
        } else {
            None
        };
        let changes = tx.execute(&sql, refs.as_slice())?;
        if changes > 0
            && let Some(et) = entity_type {
                let new_val = Value::Object(data.clone());
                write_changelog_entry(
                    &tx,
                    et,
                    id,
                    "update",
                    old_val.as_ref(),
                    Some(&new_val),
                    &quelle,
                )?;
            }
        tx.commit()?;
        Ok(changes)
    }

    pub fn delete_row(
        &mut self,
        table: &str,
        id: i64,
        entity_type: Option<&str>,
    ) -> DbResult<usize> {
        if !is_allowed_table(table) {
            return Err(DbError::Validierung(format!("Unbekannte Tabelle: {table}")));
        }
        let quelle = self.quelle.clone();
        let tx = self.conn.transaction()?;
        let old_val = if entity_type.is_some() {
            vorher_zustand(&tx, table, id)?
        } else {
            None
        };
        let changes = tx.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [id])?;
        if let Some(et) = entity_type {
            write_changelog_entry(&tx, et, id, "delete", old_val.as_ref(), None, &quelle)?;
        }
        tx.commit()?;
        Ok(changes)
    }

    pub fn nur_spalten_von(&self, table: &str, data: &Map<String, Value>) -> DbResult<Map<String, Value>> {
        if !is_allowed_table(table) {
            return Err(DbError::Validierung(format!("Unbekannte Tabelle: {table}")));
        }
        let mut stmt = self.conn.prepare(&format!("PRAGMA table_info({table})"))?;
        let spalten: HashSet<String> = stmt
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<Result<_, _>>()?;
        Ok(data
            .iter()
            .filter(|(k, _)| spalten.contains(k.as_str()))
            .map(|(k, v)| (k.clone(), v.clone()))
            .collect())
    }

    pub fn naechste_sortierung(&self, table: &str) -> DbResult<i64> {
        if !SORTIERBAR.contains(&table) {
            return Err(DbError::Validierung(format!("Nicht sortierbar: {table}")));
        }
        let n: i64 = self.conn.query_row(
            &format!("SELECT COALESCE(MAX(sort_order), 0) + 1 FROM {table}"),
            [],
            |row| row.get(0),
        )?;
        Ok(n)
    }

    pub fn db_reorder(&mut self, table: &str, ids: &[i64]) -> DbResult<()> {
        if !SORTIERBAR.contains(&table) {
            return Err(DbError::Validierung(format!("Nicht sortierbar: {table}")));
        }
        let tx = self.conn.transaction()?;
        let mut stmt = tx.prepare(&format!("UPDATE {table} SET sort_order = ?1 WHERE id = ?2"))?;
        for (i, id) in ids.iter().enumerate() {
            stmt.execute(params![(i + 1) as i64, id])?;
        }
        drop(stmt);
        tx.commit()?;
        Ok(())
    }

    // --- Charaktere ---

    pub fn get_all_characters(&self) -> DbResult<Vec<Character>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, age, COALESCE(profession, ''), COALESCE(background, ''),
                    COALESCE(hp_current, 100), COALESCE(hp_max, 100),
                    COALESCE(skills, '{}'), COALESCE(inventory, '[]'), COALESCE(relationships, '[]'),
                    COALESCE(notes, ''), COALESCE(is_player_character, 1),
                    COALESCE(begabungen, '{}'), COALESCE(geistesblitz_verbraucht, '{}'),
                    COALESCE(vor_nachteile, '[]'), COALESCE(ziele, '[]'),
                    created_at, updated_at
             FROM characters",
        )?;
        let rows = stmt.query_map([], row_to_character)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_character(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        self.insert_row(
            "characters",
            data,
            &[
                "skills",
                "inventory",
                "relationships",
                "begabungen",
                "geistesblitz_verbraucht",
                "vor_nachteile",
                "ziele",
            ],
            Some("character"),
        )
    }

    pub fn update_character(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row(
            "characters",
            id,
            data,
            &[
                "skills",
                "inventory",
                "relationships",
                "begabungen",
                "geistesblitz_verbraucht",
                "vor_nachteile",
                "ziele",
            ],
            Some("character"),
            true,
        )
    }

    pub fn delete_character(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("characters", id, Some("character"))
    }

    // --- NPCs ---

    pub fn get_all_npcs(&self) -> DbResult<Vec<Npc>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(role, ''), COALESCE(description, ''), COALESCE(motivation, ''),
                    COALESCE(disposition, 'Neutral'), COALESCE(faction, ''), COALESCE(category, 'Story-NPC'),
                    COALESCE(hp_current, 10), COALESCE(hp_max, 10),
                    COALESCE(skills, '{}'), COALESCE(attacks, '[]'), COALESCE(specials, ''),
                    location_id, COALESCE(notes, ''), COALESCE(relationships, '[]'),
                    COALESCE(bekannt, 0), created_at, updated_at
             FROM npcs",
        )?;
        let rows = stmt.query_map([], row_to_npc)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_npc(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        self.insert_row("npcs", data, &["skills", "attacks", "relationships"], Some("npc"))
    }

    pub fn update_npc(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("npcs", id, data, &["skills", "attacks", "relationships"], Some("npc"), true)
    }

    pub fn delete_npc(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("npcs", id, Some("npc"))
    }

    // --- Story-Szenen & Plot-Hooks ---

    pub fn get_all_story_scenes(&self) -> DbResult<Vec<StoryScene>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, COALESCE(description, ''), COALESCE(act, 1), COALESCE(chapter, 1),
                    COALESCE(sort_order, 0), COALESCE(status, 'Geplant'), COALESCE(dm_notes, ''),
                    COALESCE(linked_npc_ids, '[]'), linked_location_id,
                    COALESCE(reminder, ''), COALESCE(mood, ''), created_at, updated_at
             FROM story_scenes
             ORDER BY act ASC, chapter ASC, sort_order ASC",
        )?;
        let rows = stmt.query_map([], row_to_scene)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_scene(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let mut mit_sort = data.clone();
        let has_nonzero = data
            .get("sort_order")
            .and_then(Value::as_i64)
            .is_some_and(|v| v != 0);
        if !has_nonzero {
            let next = self.naechste_sortierung("story_scenes")?;
            mit_sort.insert("sort_order".into(), Value::from(next));
        }
        self.insert_row("story_scenes", &mit_sort, &["linked_npc_ids"], Some("scene"))
    }

    pub fn update_scene(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("story_scenes", id, data, &["linked_npc_ids"], Some("scene"), true)
    }

    pub fn delete_scene(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("story_scenes", id, Some("scene"))
    }

    pub fn reorder_scenes(&mut self, ids: &[i64]) -> DbResult<()> {
        self.db_reorder("story_scenes", ids)
    }

    pub fn get_all_plot_hooks(&self, resolved_filter: Option<bool>) -> DbResult<Vec<PlotHook>> {
        let (sql, param): (&str, Option<i64>) = match resolved_filter {
            Some(r) => (
                "SELECT id, description, COALESCE(resolved, 0), COALESCE(linked_scene_ids, '[]'),
                        COALESCE(sort_order, 0), created_at
                 FROM plot_hooks WHERE resolved = ?1 ORDER BY sort_order ASC, created_at DESC",
                Some(if r { 1 } else { 0 }),
            ),
            None => (
                "SELECT id, description, COALESCE(resolved, 0), COALESCE(linked_scene_ids, '[]'),
                        COALESCE(sort_order, 0), created_at
                 FROM plot_hooks ORDER BY sort_order ASC, created_at DESC",
                None,
            ),
        };
        let mut stmt = self.conn.prepare(sql)?;
        let rows = match param {
            Some(p) => stmt.query_map([p], row_to_plot_hook)?,
            None => stmt.query_map([], row_to_plot_hook)?,
        };
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_plot_hook(&mut self, description: &str) -> DbResult<i64> {
        let mut data = Map::new();
        data.insert("description".into(), Value::String(description.to_string()));
        data.insert("resolved".into(), Value::from(0));
        data.insert("linked_scene_ids".into(), Value::String("[]".into()));
        data.insert("sort_order".into(), Value::from(self.naechste_sortierung("plot_hooks")?));
        self.insert_row("plot_hooks", &data, &[], Some("plot_hook"))
    }

    pub fn resolve_plot_hook(&mut self, id: i64) -> DbResult<usize> {
        let mut data = Map::new();
        data.insert("resolved".into(), Value::from(1));
        self.update_row("plot_hooks", id, &data, &[], Some("plot_hook"), false)
    }

    pub fn delete_plot_hook(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("plot_hooks", id, Some("plot_hook"))
    }

    pub fn reorder_plot_hooks(&mut self, ids: &[i64]) -> DbResult<()> {
        self.db_reorder("plot_hooks", ids)
    }

    // --- Orte ---

    pub fn get_all_locations(&self) -> DbResult<Vec<Location>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(description, ''), COALESCE(atmosphere, ''), COALESCE(type, 'Ort'),
                    marker_x, marker_y, COALESCE(secrets, ''), COALESCE(linked_npc_ids, '[]'),
                    map_id, COALESCE(encounters, '[]'), COALESCE(bekannt, 0), created_at, updated_at
             FROM locations",
        )?;
        let rows = stmt.query_map([], row_to_location)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_location(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        self.insert_row("locations", data, &["linked_npc_ids", "encounters"], Some("location"))
    }

    pub fn update_location(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("locations", id, data, &["linked_npc_ids", "encounters"], Some("location"), true)
    }

    pub fn delete_location(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("locations", id, Some("location"))
    }

    // --- Sessions ---

    pub fn get_all_sessions(&self) -> DbResult<Vec<Session>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, session_number, date, COALESCE(players_present, '[]'),
                    COALESCE(summary, ''), COALESCE(decisions, ''), COALESCE(cliffhanger, ''),
                    COALESCE(linked_scene_ids, '[]'), created_at, updated_at
             FROM sessions
             ORDER BY session_number DESC, created_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_session)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_session(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let gefiltert = filter_session_fields(data);
        self.insert_row(
            "sessions",
            &gefiltert,
            &["players_present", "linked_scene_ids"],
            Some("session"),
        )
    }

    pub fn update_session(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        let gefiltert = filter_session_fields(data);
        self.update_row(
            "sessions",
            id,
            &gefiltert,
            &["players_present", "linked_scene_ids"],
            Some("session"),
            true,
        )
    }

    pub fn delete_session(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("sessions", id, Some("session"))
    }

    // --- Notizen ---

    pub fn get_all_notes(&self) -> DbResult<Vec<Note>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, COALESCE(folder, 'Allgemein'), title, COALESCE(content, ''),
                    COALESCE(tags, '[]'), created_at, updated_at
             FROM notes ORDER BY updated_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_note)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_note(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        self.insert_row("notes", data, &["tags"], Some("note"))
    }

    pub fn update_note(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("notes", id, data, &["tags"], Some("note"), true)
    }

    pub fn delete_note(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("notes", id, Some("note"))
    }

    // --- Quests ---

    pub fn get_all_quests(&self) -> DbResult<Vec<Quest>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, COALESCE(description, ''), COALESCE(status, 'Aktiv'),
                    COALESCE(reward, ''), COALESCE(priority, 'Normal'),
                    COALESCE(sort_order, 0), deadline_minutes, created_at, updated_at
             FROM quests
             ORDER BY sort_order ASC,
               CASE priority WHEN 'Kritisch' THEN 3 WHEN 'Normal' THEN 2 WHEN 'Niedrig' THEN 1 ELSE 0 END DESC,
               created_at DESC",
        )?;
        let rows = stmt.query_map([], row_to_quest)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_quest(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let mut mit_sort = data.clone();
        if !mit_sort.contains_key("sort_order") {
            mit_sort.insert("sort_order".into(), Value::from(self.naechste_sortierung("quests")?));
        }
        self.insert_row("quests", &mit_sort, &[], Some("quest"))
    }

    pub fn update_quest(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("quests", id, data, &[], Some("quest"), true)
    }

    pub fn delete_quest(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("quests", id, Some("quest"))
    }

    pub fn reorder_quests(&mut self, ids: &[i64]) -> DbResult<()> {
        self.db_reorder("quests", ids)
    }

    // --- Fraktionen ---

    pub fn get_all_factions(&self) -> DbResult<Vec<Faction>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(description, ''), COALESCE(alignment, 'Unbekannt'),
                    COALESCE(goals, ''), COALESCE(secrets, ''), COALESCE(related_npc_ids, '[]'),
                    COALESCE(sort_order, 0), COALESCE(reputation, 0), COALESCE(bekannt, 0),
                    created_at, updated_at
             FROM factions ORDER BY sort_order ASC, name ASC",
        )?;
        let rows = stmt.query_map([], row_to_faction)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_faction(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let mut mit_sort = data.clone();
        if !mit_sort.contains_key("sort_order") {
            mit_sort.insert("sort_order".into(), Value::from(self.naechste_sortierung("factions")?));
        }
        self.insert_row("factions", &mit_sort, &["related_npc_ids"], Some("faction"))
    }

    pub fn update_faction(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        let mut bereinigt = data.clone();
        if let Some(rep) = bereinigt.get("reputation").and_then(Value::as_f64) {
            bereinigt.insert("reputation".into(), Value::from(klemme_ansehen(rep.round() as i64)));
        }
        self.update_row("factions", id, &bereinigt, &["related_npc_ids"], Some("faction"), true)
    }

    pub fn delete_faction(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("factions", id, Some("faction"))
    }

    pub fn reorder_factions(&mut self, ids: &[i64]) -> DbResult<()> {
        self.db_reorder("factions", ids)
    }

    // --- Gegenstände ---

    pub fn get_all_items(&self) -> DbResult<Vec<Item>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(category, 'Ausrüstung'), COALESCE(rarity, 'Gewöhnlich'),
                    COALESCE(description, ''), COALESCE(effect, ''), COALESCE(value, ''),
                    COALESCE(quantity, 1), location_id, COALESCE(notes, ''), COALESCE(tags, ''),
                    created_at, updated_at
             FROM items
             ORDER BY CASE rarity WHEN 'Einzigartig' THEN 3 WHEN 'Selten' THEN 2 WHEN 'Ungewöhnlich' THEN 1 ELSE 0 END DESC,
               name ASC",
        )?;
        let rows = stmt.query_map([], row_to_item)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_item(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let bereinigt = item_mit_normalisierten_tags(data);
        self.insert_row("items", &bereinigt, &[], Some("item"))
    }

    pub fn update_item(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        let bereinigt = item_mit_normalisierten_tags(data);
        self.update_row("items", id, &bereinigt, &[], Some("item"), true)
    }

    pub fn delete_item(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("items", id, Some("item"))
    }

    // --- Hinweise (Clues) ---

    pub fn get_all_clues(&self) -> DbResult<Vec<Clue>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, COALESCE(text, ''), COALESCE(revealed, 0), revealed_at,
                    linked_scene_id, linked_location_id, COALESCE(notes, ''), created_at, updated_at
             FROM clues ORDER BY revealed ASC, title ASC",
        )?;
        let rows = stmt.query_map([], row_to_clue)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_clue(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let mut werte = bereinige_clue_felder(data);
        let title = werte.get("title").and_then(Value::as_str).unwrap_or("").trim();
        if title.is_empty() {
            return Err(DbError::Validierung("Der Hinweis braucht einen Titel.".into()));
        }
        if werte.get("revealed").and_then(Value::as_i64) == Some(1) {
            werte.insert("revealed_at".into(), Value::String(heute_lokal()));
        }
        self.insert_row("clues", &werte, &[], Some("clue"))
    }

    pub fn update_clue(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        let mut werte = bereinige_clue_felder(data);
        if let Some(neu_rev) = werte.get("revealed").and_then(Value::as_i64) {
            let vorher: Option<i64> = self
                .conn
                .query_row("SELECT revealed FROM clues WHERE id = ?1", [id], |row| row.get(0))
                .optional()?;
            if vorher != Some(neu_rev) {
                if neu_rev == 1 {
                    werte.insert("revealed_at".into(), Value::String(heute_lokal()));
                } else {
                    werte.insert("revealed_at".into(), Value::Null);
                }
            }
        }
        self.update_row("clues", id, &werte, &[], Some("clue"), true)
    }

    pub fn delete_clue(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("clues", id, Some("clue"))
    }

    // --- Handouts ---

    pub fn get_all_handouts(&self) -> DbResult<Vec<Handout>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, title, COALESCE(text, ''), COALESCE(image_path, ''), created_at, updated_at
             FROM handouts ORDER BY title ASC",
        )?;
        let rows = stmt.query_map([], row_to_handout)?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_handout(&mut self, data: &Map<String, Value>) -> DbResult<i64> {
        let werte = filter_handout_fields(data);
        if werte.get("title").and_then(Value::as_str).unwrap_or("").trim().is_empty() {
            return Err(DbError::Validierung("Das Handout braucht einen Titel.".into()));
        }
        self.insert_row("handouts", &werte, &[], Some("handout"))
    }

    pub fn update_handout(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        let werte = filter_handout_fields(data);
        self.update_row("handouts", id, &werte, &[], Some("handout"), true)
    }

    pub fn delete_handout(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("handouts", id, Some("handout"))
    }

    // --- Chronik ---

    pub fn get_all_chronicle(&self) -> DbResult<Vec<ChronicleEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, text, world_minutes, created_at, updated_at
             FROM chronicle ORDER BY world_minutes IS NULL, world_minutes ASC, id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(ChronicleEntry {
                id: row.get(0)?,
                text: row.get(1)?,
                world_minutes: row.get(2)?,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_chronicle_entry(&mut self, text: &str, world_minutes: Option<i64>) -> DbResult<i64> {
        let inhalt = text.trim();
        if inhalt.is_empty() {
            return Err(DbError::Validierung("Der Chronik-Eintrag braucht einen Text.".into()));
        }
        let mut data = Map::new();
        data.insert("text".into(), Value::String(inhalt.to_string()));
        data.insert("world_minutes".into(), world_minutes.map(Value::from).unwrap_or(Value::Null));
        self.insert_row("chronicle", &data, &[], Some("chronicle_entry"))
    }

    pub fn update_chronicle_entry(&mut self, id: i64, text: &str) -> DbResult<usize> {
        let inhalt = text.trim();
        if inhalt.is_empty() {
            return Err(DbError::Validierung("Der Chronik-Eintrag braucht einen Text.".into()));
        }
        let mut data = Map::new();
        data.insert("text".into(), Value::String(inhalt.to_string()));
        self.update_row("chronicle", id, &data, &[], Some("chronicle_entry"), true)
    }

    pub fn delete_chronicle_entry(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("chronicle", id, Some("chronicle_entry"))
    }

    // --- Zufallstabellen ---

    pub fn get_all_random_tables(&self) -> DbResult<Vec<RandomTable>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(entries, '[]'), created_at, updated_at
             FROM random_tables ORDER BY name ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            let entries_raw: String = row.get(2)?;
            let entries: Vec<String> = serde_json::from_str(&entries_raw).unwrap_or_default();
            Ok(RandomTable {
                id: row.get(0)?,
                name: row.get(1)?,
                entries,
                created_at: row.get(3)?,
                updated_at: row.get(4)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_random_table(&mut self, name: &str, entries: &[String]) -> DbResult<i64> {
        let mut data = Map::new();
        data.insert("name".into(), Value::String(name.to_string()));
        data.insert(
            "entries".into(),
            Value::Array(entries.iter().map(|e| Value::String(e.clone())).collect()),
        );
        self.insert_row("random_tables", &data, &["entries"], Some("random_table"))
    }

    pub fn update_random_table(&mut self, id: i64, data: &Map<String, Value>) -> DbResult<usize> {
        self.update_row("random_tables", id, data, &["entries"], Some("random_table"), true)
    }

    pub fn delete_random_table(&mut self, id: i64) -> DbResult<usize> {
        self.delete_row("random_tables", id, Some("random_table"))
    }

    // --- Kampf-Zustand ---

    pub fn get_combat_state(&self) -> DbResult<Option<Value>> {
        let raw: Option<String> = self
            .conn
            .query_row("SELECT state FROM combat_state WHERE id = 1", [], |row| row.get(0))
            .optional()?;
        Ok(raw.and_then(|s| serde_json::from_str(&s).ok()))
    }

    pub fn save_combat_state(&self, state: Option<&Value>) -> DbResult<()> {
        let Some(state) = state else {
            return self.delete_combat_state();
        };
        let serialized = serde_json::to_string(state)?;
        self.conn.execute(
            "INSERT INTO combat_state (id, state, updated_at)
             VALUES (1, ?1, datetime('now'))
             ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')",
            [serialized],
        )?;
        Ok(())
    }

    pub fn delete_combat_state(&self) -> DbResult<()> {
        self.conn.execute("DELETE FROM combat_state WHERE id = 1", [])?;
        Ok(())
    }

    // --- Kampagnen-Meta ---

    pub fn get_meta(&self, key: &str) -> DbResult<Option<String>> {
        if !is_valid_meta_key(key) {
            return Ok(None);
        }
        let val: Option<String> = self
            .conn
            .query_row("SELECT value FROM campaign_meta WHERE key = ?1", [key], |row| row.get(0))
            .optional()?;
        Ok(val)
    }

    pub fn set_meta(&self, key: &str, value: &str) -> DbResult<()> {
        if !is_valid_meta_key(key) {
            return Err(DbError::Validierung(format!("Unbekannter Meta-Schlüssel: {key}")));
        }
        self.conn.execute(
            "INSERT INTO campaign_meta (key, value, updated_at)
             VALUES (?1, ?2, datetime('now'))
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
            params![key, value],
        )?;
        Ok(())
    }

    // --- Würfel-Log ---

    #[allow(clippy::too_many_arguments)]
    pub fn append_dice_log(
        &self,
        character_name: &str,
        skill_name: &str,
        skill_value: Option<i64>,
        roll_result: i64,
        formula: &str,
        outcome: &str,
        hidden: bool,
    ) -> DbResult<i64> {
        self.conn.execute(
            "INSERT INTO dice_log (character_name, skill_name, skill_value, roll_result, formula, outcome, hidden)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                character_name,
                skill_name,
                skill_value,
                roll_result,
                formula,
                outcome,
                if hidden { 1 } else { 0 }
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn list_dice_log(&self, character: Option<&str>, limit: usize) -> DbResult<Vec<DiceLogEntry>> {
        let lim = limit.clamp(1, 1000) as i64;
        if let Some(ch) = character {
            let mut stmt = self.conn.prepare(
                "SELECT id, session_id, timestamp, COALESCE(character_name, ''), COALESCE(skill_name, ''),
                        skill_value, roll_result, COALESCE(formula, ''), COALESCE(outcome, ''), COALESCE(hidden, 0)
                 FROM dice_log WHERE character_name = ?1 ORDER BY id DESC LIMIT ?2",
            )?;
            let rows = stmt.query_map(params![ch, lim], row_to_dice_log)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
        } else {
            let mut stmt = self.conn.prepare(
                "SELECT id, session_id, timestamp, COALESCE(character_name, ''), COALESCE(skill_name, ''),
                        skill_value, roll_result, COALESCE(formula, ''), COALESCE(outcome, ''), COALESCE(hidden, 0)
                 FROM dice_log ORDER BY id DESC LIMIT ?1",
            )?;
            let rows = stmt.query_map([lim], row_to_dice_log)?;
            rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
        }
    }

    pub fn clear_dice_log(&self) -> DbResult<()> {
        self.conn.execute("DELETE FROM dice_log", [])?;
        Ok(())
    }

    // --- Chat-Nachrichten ---

    pub fn list_chat_messages(&self, verlauf: &str, limit: usize) -> DbResult<Vec<ChatMessage>> {
        let t = if CHAT_THREADS.contains(&verlauf) { verlauf } else { "spiel" };
        let anzahl = limit.clamp(1, MAX_CHAT_MESSAGES) as i64;
        let mut stmt = self.conn.prepare(
            "SELECT id, role, content, COALESCE(thread, 'spiel'), request_id, created_at
             FROM chat_messages WHERE thread = ?1 ORDER BY id DESC LIMIT ?2",
        )?;
        let mut rows: Vec<ChatMessage> = stmt
            .query_map(params![t, anzahl], |row| {
                Ok(ChatMessage {
                    id: row.get(0)?,
                    role: row.get(1)?,
                    content: row.get(2)?,
                    thread: row.get(3)?,
                    request_id: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })?
            .collect::<Result<_, _>>()?;
        rows.reverse();
        Ok(rows)
    }

    pub fn append_chat_message(
        &self,
        role: &str,
        content: &str,
        verlauf: &str,
        request_id: Option<&str>,
    ) -> DbResult<Option<i64>> {
        if !PERSISTIERTE_ROLLEN.contains(&role) || content.trim().is_empty() {
            return Ok(None);
        }
        let t = if CHAT_THREADS.contains(&verlauf) { verlauf } else { "spiel" };
        self.conn.execute(
            "INSERT INTO chat_messages (role, content, thread, request_id) VALUES (?1, ?2, ?3, ?4)",
            params![role, content, t, request_id],
        )?;
        let id = self.conn.last_insert_rowid();
        self.conn.execute(
            "DELETE FROM chat_messages WHERE thread = ?1 AND id NOT IN (
               SELECT id FROM chat_messages WHERE thread = ?1 ORDER BY id DESC LIMIT ?2
             )",
            params![t, MAX_CHAT_MESSAGES as i64],
        )?;
        Ok(Some(id))
    }

    pub fn clear_chat_messages(&self, verlauf: &str) -> DbResult<()> {
        let t = if CHAT_THREADS.contains(&verlauf) { verlauf } else { "spiel" };
        self.conn
            .execute("DELETE FROM chat_messages WHERE thread = ?1", [t])?;
        Ok(())
    }

    // --- Karten ---

    pub fn list_maps(&self) -> DbResult<Vec<MapEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, COALESCE(image_path, ''), COALESCE(fog, ''), created_at FROM maps ORDER BY id ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(MapEntry {
                id: row.get(0)?,
                name: row.get(1)?,
                image_path: row.get(2)?,
                fog: row.get(3)?,
                created_at: row.get(4)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_map(&mut self, name: &str, image_path: &str) -> DbResult<i64> {
        let titel = name.trim();
        if titel.is_empty() {
            return Err(DbError::Validierung("Die Karte braucht einen Namen.".into()));
        }
        let tx = self.conn.transaction()?;
        let count: i64 = tx.query_row("SELECT COUNT(*) FROM maps", [], |row| row.get(0))?;
        let erste = count == 0;
        tx.execute(
            "INSERT INTO maps (name, image_path) VALUES (?1, ?2)",
            params![titel, image_path],
        )?;
        let id = tx.last_insert_rowid();
        if erste {
            tx.execute(
                "UPDATE locations SET map_id = ?1 WHERE map_id IS NULL AND marker_x IS NOT NULL",
                [id],
            )?;
        }
        tx.commit()?;
        if erste || self.get_meta("activeMapId")?.unwrap_or_default().is_empty() {
            self.set_meta("activeMapId", &id.to_string())?;
        }
        Ok(id)
    }

    pub fn update_map(
        &self,
        id: i64,
        name: Option<&str>,
        image_path: Option<&str>,
        fog: Option<&str>,
    ) -> DbResult<usize> {
        let mut cols = Vec::new();
        let mut vals: Vec<rusqlite::types::Value> = Vec::new();
        if let Some(n) = name {
            let trimmed = n.trim();
            if trimmed.is_empty() {
                return Err(DbError::Validierung("Die Karte braucht einen Namen.".into()));
            }
            cols.push("name");
            vals.push(rusqlite::types::Value::Text(trimmed.to_string()));
        }
        if let Some(ip) = image_path {
            cols.push("image_path");
            vals.push(rusqlite::types::Value::Text(ip.to_string()));
        }
        if let Some(f) = fog {
            cols.push("fog");
            vals.push(rusqlite::types::Value::Text(f.to_string()));
        }
        if cols.is_empty() {
            return Ok(0);
        }
        let set_clause = cols
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{c} = ?{}", i + 1))
            .collect::<Vec<_>>()
            .join(", ");
        vals.push(rusqlite::types::Value::Integer(id));
        let sql = format!("UPDATE maps SET {set_clause} WHERE id = ?{}", vals.len());
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        let changed = self.conn.execute(&sql, refs.as_slice())?;
        Ok(changed)
    }

    pub fn delete_map(&mut self, id: i64) -> DbResult<()> {
        let active_is_this = self
            .get_meta("activeMapId")?
            .and_then(|s| s.parse::<i64>().ok())
            == Some(id);
        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE locations SET marker_x = NULL, marker_y = NULL, map_id = NULL WHERE map_id = ?1",
            [id],
        )?;
        tx.execute("DELETE FROM maps WHERE id = ?1", [id])?;
        let next_id: Option<i64> = tx
            .query_row("SELECT id FROM maps ORDER BY id LIMIT 1", [], |row| row.get(0))
            .optional()?;
        tx.commit()?;
        if active_is_this {
            let val = next_id.map_or_else(String::new, |v| v.to_string());
            self.set_meta("activeMapId", &val)?;
        }
        Ok(())
    }

    // --- Eingebettete Bilder ---

    pub fn speichere_bild(&self, data_url: &str) -> DbResult<i64> {
        if data_url.len() > MAX_QUELLE_BYTES || !ist_bild_data_url(data_url) {
            return Err(DbError::Validierung("Kein gültiges Bild.".into()));
        }
        self.conn
            .execute("INSERT INTO images (data_url) VALUES (?1)", [data_url])?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn hole_bild(&self, id: i64) -> DbResult<Option<String>> {
        let wert: Option<String> = self
            .conn
            .query_row("SELECT data_url FROM images WHERE id = ?1", [id], |row| row.get(0))
            .optional()?;
        Ok(wert.filter(|u| ist_bild_data_url(u)))
    }

    pub fn bilder_mit_dateipfad(&self) -> DbResult<Vec<BildDateipfadEintrag>> {
        let mut out = Vec::new();
        for tabelle in ["maps", "handouts"] {
            let mut stmt = self
                .conn
                .prepare(&format!("SELECT id, COALESCE(image_path, '') FROM {tabelle}"))?;
            let rows = stmt.query_map([], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
            })?;
            for r in rows {
                let (id, image_path) = r?;
                if ist_dateipfad(&image_path) {
                    out.push(BildDateipfadEintrag {
                        tabelle: tabelle.to_string(),
                        id,
                        image_path,
                    });
                }
            }
        }
        Ok(out)
    }

    pub fn bette_pfad_ein(&self, tabelle: &str, id: i64, bild_id: i64) -> DbResult<()> {
        if tabelle != "maps" && tabelle != "handouts" {
            return Err(DbError::Validierung(format!("Unbekannte Tabelle: {tabelle}")));
        }
        self.conn.execute(
            &format!("UPDATE {tabelle} SET image_path = ?1 WHERE id = ?2"),
            params![bild_ref(bild_id), id],
        )?;
        Ok(())
    }

    fn verwendete_bild_ids(&self) -> DbResult<HashSet<i64>> {
        let mut ids = HashSet::new();
        let mut stmt = self.conn.prepare(
            "SELECT image_path AS t FROM maps
             UNION ALL SELECT image_path FROM handouts
             UNION ALL SELECT value FROM campaign_meta
             UNION ALL SELECT old_value FROM changelog WHERE old_value LIKE '%bild:%'
             UNION ALL SELECT new_value FROM changelog WHERE new_value LIKE '%bild:%'",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let val: Option<String> = row.get(0)?;
            if let Some(t) = val {
                extract_bild_refs(&t, &mut ids);
            }
        }
        Ok(ids)
    }

    pub fn bild_statistik(&self) -> DbResult<BildStatistik> {
        let verwendet = self.verwendete_bild_ids()?;
        let mut stmt = self.conn.prepare("SELECT id, length(data_url) FROM images")?;
        let mut rows = stmt.query([])?;
        let mut bilder = 0usize;
        let mut bilder_bytes = 0usize;
        let mut verwaist = 0usize;
        let mut verwaist_bytes = 0usize;
        while let Some(row) = rows.next()? {
            let id: i64 = row.get(0)?;
            let bytes = row.get::<_, i64>(1)?.max(0) as usize;
            bilder += 1;
            bilder_bytes += bytes;
            if !verwendet.contains(&id) {
                verwaist += 1;
                verwaist_bytes += bytes;
            }
        }
        Ok(BildStatistik {
            bilder,
            bilder_bytes,
            verwaist,
            verwaist_bytes,
        })
    }

    pub fn entferne_verwaiste_bilder(&mut self) -> DbResult<usize> {
        let verwendet = self.verwendete_bild_ids()?;
        let waisen: Vec<i64> = {
            let mut stmt = self.conn.prepare("SELECT id FROM images")?;
            stmt.query_map([], |row| row.get::<_, i64>(0))?
                .collect::<Result<Vec<_>, _>>()?
                .into_iter()
                .filter(|id| !verwendet.contains(id))
                .collect()
        };
        let anzahl = waisen.len();
        let tx = self.conn.transaction()?;
        for id in waisen {
            tx.execute("DELETE FROM images WHERE id = ?1", [id])?;
        }
        tx.commit()?;
        self.conn.execute_batch("VACUUM")?;
        Ok(anzahl)
    }

    // --- Porträts (Kampagne: character, npc, hall) ---

    pub fn get_portrait(&self, typ: &str, id: i64) -> DbResult<Option<String>> {
        if !ist_portrait_typ(typ) || typ == "template" {
            return Ok(None);
        }
        let val: Option<String> = self
            .conn
            .query_row(
                "SELECT data_url FROM portraits WHERE entity_type = ?1 AND entity_id = ?2",
                params![typ, id],
                |row| row.get(0),
            )
            .optional()?;
        Ok(val.filter(|u| ist_bild_data_url(u)))
    }

    pub fn set_portrait(&self, typ: &str, id: i64, data_url: &str) -> DbResult<()> {
        if !ist_portrait_typ(typ) || typ == "template" {
            return Err(DbError::Validierung(format!("Unbekannter Porträt-Typ: {typ}")));
        }
        if data_url.len() > MAX_QUELLE_BYTES || !ist_bild_data_url(data_url) {
            return Err(DbError::Validierung("Kein gültiges Bild.".into()));
        }
        self.conn.execute(
            "INSERT INTO portraits (entity_type, entity_id, data_url, updated_at)
             VALUES (?1, ?2, ?3, datetime('now'))
             ON CONFLICT(entity_type, entity_id)
             DO UPDATE SET data_url = excluded.data_url, updated_at = datetime('now')",
            params![typ, id, data_url],
        )?;
        Ok(())
    }

    pub fn delete_portrait(&self, typ: &str, id: i64) -> DbResult<bool> {
        if !ist_portrait_typ(typ) || typ == "template" {
            return Ok(false);
        }
        self.conn.execute(
            "DELETE FROM portraits WHERE entity_type = ?1 AND entity_id = ?2",
            params![typ, id],
        )?;
        Ok(true)
    }

    pub fn copy_portrait(&self, von_typ: &str, von_id: i64, nach_typ: &str, nach_id: i64) -> DbResult<bool> {
        let Some(bild) = self.get_portrait(von_typ, von_id)? else {
            return Ok(false);
        };
        self.set_portrait(nach_typ, nach_id, &bild)?;
        Ok(true)
    }

    // --- Changelog / Undo / Redo Delegation ---

    pub fn list_changelog(&self, limit: usize) -> DbResult<Vec<ChangelogEntry>> {
        list_changelog(&self.conn, limit)
    }

    pub fn undo_changelog_entry(&self, id: i64) -> DbResult<UndoResult> {
        undo_changelog_entry(&self.conn, id)
    }

    pub fn redo_changelog_entry(&self, id: i64) -> DbResult<UndoResult> {
        redo_changelog_entry(&self.conn, id)
    }

    pub fn zaehle_quelle(&self, quelle: &str) -> DbResult<usize> {
        zaehle_quelle(&self.conn, quelle)
    }

    pub fn undo_quelle(&mut self, quelle: &str) -> DbResult<QuelleUndoResult> {
        undo_quelle(&mut self.conn, quelle)
    }

    pub fn changelog_fuer_eintrag(
        &self,
        table: &str,
        id: i64,
        limit: usize,
    ) -> DbResult<Vec<ChangelogEntry>> {
        changelog_fuer_eintrag(&self.conn, table, id, limit)
    }

    // --- Kampagnenvorlage ---

    pub fn spiele_vorlage_ein(&mut self, name: &str) -> DbResult<bool> {
        let Some(v) = finde_vorlage(name) else {
            return Ok(false);
        };
        for tabelle in v.tabellen {
            let eintraege: Vec<String> = tabelle.entries.iter().map(|s| (*s).to_string()).collect();
            self.create_random_table(tabelle.name, &eintraege)?;
        }
        let ausgeschlossen: Vec<String> = v.ausgeschlossen.iter().map(|s| (*s).to_string()).collect();
        self.set_meta(
            ITEM_FILTER_META_KEY,
            &schreibe_item_filter(&crate::tags::ItemFilter { ausgeschlossen }),
        )?;
        if v.kalender {
            let mut kal = lese_kalender(None);
            kal.enabled = true;
            self.set_meta(KALENDER_META_KEY, &schreibe_kalender(&kal))?;
        }
        Ok(true)
    }
}

// --- Helfer ---

fn extract_bild_refs(text: &str, ids: &mut HashSet<i64>) {
    let mut rest = text;
    while let Some(idx) = rest.find("bild:") {
        let after = &rest[idx + 5..];
        let digits_len = after.bytes().take_while(|b| b.is_ascii_digit()).count();
        if digits_len > 0 {
            if let Ok(id) = after[..digits_len].parse::<i64>() {
                ids.insert(id);
            }
            rest = &after[digits_len..];
        } else {
            rest = after;
        }
    }
}

fn stringify_json_fields(data: &Map<String, Value>, json_fields: &[&str]) -> Map<String, Value> {
    let mut result = data.clone();
    for &field in json_fields {
        if let Some(val) = result.get(field)
            && !val.is_null() && !val.is_string() {
                result.insert(field.to_string(), Value::String(val.to_string()));
            }
    }
    result
}

pub(crate) fn vorher_zustand(conn: &Connection, table: &str, id: i64) -> DbResult<Option<Value>> {
    let mut stmt = conn.prepare(&format!("SELECT * FROM {table} WHERE id = ?1"))?;
    let col_names: Vec<String> = stmt.column_names().map(str::to_string).collect();
    let mut rows = stmt.query([id])?;
    let Some(row) = rows.next()? else {
        return Ok(None);
    };
    let mut map = Map::new();
    for (idx, col) in col_names.iter().enumerate() {
        let val = sqlite_val_to_json(row.get_ref(idx)?);
        map.insert(col.clone(), val);
    }
    Ok(Some(Value::Object(map)))
}

fn filter_session_fields(data: &Map<String, Value>) -> Map<String, Value> {
    const FELDER: &[&str] = &[
        "session_number",
        "date",
        "players_present",
        "summary",
        "decisions",
        "cliffhanger",
        "linked_scene_ids",
    ];
    FELDER
        .iter()
        .filter_map(|&f| data.get(f).filter(|v| !v.is_null()).map(|v| (f.to_string(), v.clone())))
        .collect()
}

fn item_mit_normalisierten_tags(data: &Map<String, Value>) -> Map<String, Value> {
    let mut out = data.clone();
    if let Some(tags_val) = out.get("tags") {
        let norm = match tags_val {
            Value::String(s) => normalisiere_tags(s),
            Value::Array(arr) => {
                let joined = arr
                    .iter()
                    .filter_map(Value::as_str)
                    .collect::<Vec<_>>()
                    .join(",");
                normalisiere_tags(&joined)
            }
            _ => String::new(),
        };
        out.insert("tags".into(), Value::String(norm));
    }
    out
}

fn bereinige_clue_felder(data: &Map<String, Value>) -> Map<String, Value> {
    const FELDER: &[&str] = &[
        "title",
        "text",
        "revealed",
        "linked_scene_id",
        "linked_location_id",
        "notes",
    ];
    let mut werte = Map::new();
    for &f in FELDER {
        let Some(val) = data.get(f) else {
            continue;
        };
        if f == "revealed" {
            let b = match val {
                Value::Bool(b) => *b,
                Value::Number(n) => n.as_i64().unwrap_or(0) != 0,
                Value::String(s) => !s.is_empty() && s != "0" && s != "false",
                _ => false,
            };
            werte.insert(f.into(), Value::from(if b { 1 } else { 0 }));
        } else if f.starts_with("linked_") {
            let int_val = val.as_i64().map(Value::from).unwrap_or(Value::Null);
            werte.insert(f.into(), int_val);
        } else {
            let s = match val {
                Value::String(s) => s.clone(),
                Value::Null => String::new(),
                other => other.to_string(),
            };
            werte.insert(f.into(), Value::String(s));
        }
    }
    werte
}

fn filter_handout_fields(data: &Map<String, Value>) -> Map<String, Value> {
    const FELDER: &[&str] = &["title", "text", "image_path"];
    let mut out = Map::new();
    for &f in FELDER {
        if let Some(val) = data.get(f) {
            let s = match val {
                Value::String(s) => s.clone(),
                Value::Null => String::new(),
                other => other.to_string(),
            };
            out.insert(f.into(), Value::String(s));
        }
    }
    out
}

fn parse_begabung_werte(raw: &str) -> BegabungWerte {
    serde_json::from_str(raw).unwrap_or_default()
}

fn parse_vor_nachteile(raw: &str) -> Vec<VorNachteil> {
    serde_json::from_str(raw).unwrap_or_default()
}

fn parse_string_vec(raw: &str) -> Vec<String> {
    serde_json::from_str(raw).unwrap_or_default()
}

fn parse_i64_vec(raw: &str) -> Vec<i64> {
    serde_json::from_str(raw).unwrap_or_default()
}

fn row_to_character(row: &Row<'_>) -> rusqlite::Result<Character> {
    let skills_raw: String = row.get(7)?;
    let inv_raw: String = row.get(8)?;
    let rel_raw: String = row.get(9)?;
    let beg_raw: String = row.get(12)?;
    let gb_raw: String = row.get(13)?;
    let vn_raw: String = row.get(14)?;
    let ziele_raw: String = row.get(15)?;
    Ok(Character {
        id: row.get(0)?,
        name: row.get(1)?,
        age: row.get(2)?,
        profession: row.get(3)?,
        background: row.get(4)?,
        hp_current: row.get(5)?,
        hp_max: row.get(6)?,
        skills: parse_skills_json(&skills_raw),
        inventory: parse_string_vec(&inv_raw),
        relationships: lese_beziehungen_json(&rel_raw),
        notes: row.get(10)?,
        is_player_character: row.get::<_, i64>(11)? != 0,
        begabungen: parse_begabung_werte(&beg_raw),
        geistesblitz_verbraucht: parse_begabung_werte(&gb_raw),
        vor_nachteile: parse_vor_nachteile(&vn_raw),
        ziele: lese_ziele_json(&ziele_raw),
        created_at: row.get(16)?,
        updated_at: row.get(17)?,
    })
}

fn row_to_npc(row: &Row<'_>) -> rusqlite::Result<Npc> {
    let skills_raw: String = row.get(10)?;
    let attacks_raw: String = row.get(11)?;
    let rel_raw: String = row.get(15)?;
    let skills: BTreeMap<String, Value> = serde_json::from_str(&skills_raw).unwrap_or_default();
    Ok(Npc {
        id: row.get(0)?,
        name: row.get(1)?,
        role: row.get(2)?,
        description: row.get(3)?,
        motivation: row.get(4)?,
        disposition: row.get(5)?,
        faction: row.get(6)?,
        category: row.get(7)?,
        hp_current: row.get(8)?,
        hp_max: row.get(9)?,
        skills,
        attacks: parse_attacks_json(&attacks_raw),
        specials: row.get(12)?,
        location_id: row.get(13)?,
        notes: row.get(14)?,
        relationships: lese_beziehungen_json(&rel_raw),
        bekannt: row.get::<_, i64>(16)? != 0,
        created_at: row.get(17)?,
        updated_at: row.get(18)?,
    })
}

fn row_to_scene(row: &Row<'_>) -> rusqlite::Result<StoryScene> {
    let npc_raw: String = row.get(8)?;
    Ok(StoryScene {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        act: row.get(3)?,
        chapter: row.get(4)?,
        sort_order: row.get(5)?,
        status: row.get(6)?,
        dm_notes: row.get(7)?,
        linked_npc_ids: parse_i64_vec(&npc_raw),
        linked_location_id: row.get(9)?,
        reminder: row.get(10)?,
        mood: row.get(11)?,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
    })
}

fn row_to_plot_hook(row: &Row<'_>) -> rusqlite::Result<PlotHook> {
    let scenes_raw: String = row.get(3)?;
    Ok(PlotHook {
        id: row.get(0)?,
        description: row.get(1)?,
        resolved: row.get::<_, i64>(2)? != 0,
        linked_scene_ids: parse_i64_vec(&scenes_raw),
        sort_order: row.get(4)?,
        created_at: row.get(5)?,
    })
}

fn row_to_location(row: &Row<'_>) -> rusqlite::Result<Location> {
    let npc_raw: String = row.get(8)?;
    let enc_raw: String = row.get(10)?;
    Ok(Location {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        atmosphere: row.get(3)?,
        loc_type: row.get(4)?,
        marker_x: row.get(5)?,
        marker_y: row.get(6)?,
        secrets: row.get(7)?,
        linked_npc_ids: parse_i64_vec(&npc_raw),
        map_id: row.get(9)?,
        encounters: lese_begegnungen_json(&enc_raw),
        bekannt: row.get::<_, i64>(11)? != 0,
        created_at: row.get(12)?,
        updated_at: row.get(13)?,
    })
}

fn row_to_session(row: &Row<'_>) -> rusqlite::Result<Session> {
    let pl_raw: String = row.get(3)?;
    let sc_raw: String = row.get(7)?;
    Ok(Session {
        id: row.get(0)?,
        session_number: row.get(1)?,
        date: row.get(2)?,
        players_present: parse_string_vec(&pl_raw),
        summary: row.get(4)?,
        decisions: row.get(5)?,
        cliffhanger: row.get(6)?,
        linked_scene_ids: parse_i64_vec(&sc_raw),
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn row_to_note(row: &Row<'_>) -> rusqlite::Result<Note> {
    let tags_raw: String = row.get(4)?;
    Ok(Note {
        id: row.get(0)?,
        folder: row.get(1)?,
        title: row.get(2)?,
        content: row.get(3)?,
        tags: parse_string_vec(&tags_raw),
        created_at: row.get(5)?,
        updated_at: row.get(6)?,
    })
}

fn row_to_quest(row: &Row<'_>) -> rusqlite::Result<Quest> {
    Ok(Quest {
        id: row.get(0)?,
        title: row.get(1)?,
        description: row.get(2)?,
        status: row.get(3)?,
        reward: row.get(4)?,
        priority: row.get(5)?,
        sort_order: row.get(6)?,
        deadline_minutes: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn row_to_faction(row: &Row<'_>) -> rusqlite::Result<Faction> {
    let npcs_raw: String = row.get(6)?;
    Ok(Faction {
        id: row.get(0)?,
        name: row.get(1)?,
        description: row.get(2)?,
        alignment: row.get(3)?,
        goals: row.get(4)?,
        secrets: row.get(5)?,
        related_npc_ids: parse_i64_vec(&npcs_raw),
        sort_order: row.get(7)?,
        reputation: row.get(8)?,
        bekannt: row.get::<_, i64>(9)? != 0,
        created_at: row.get(10)?,
        updated_at: row.get(11)?,
    })
}

fn row_to_item(row: &Row<'_>) -> rusqlite::Result<Item> {
    Ok(Item {
        id: row.get(0)?,
        name: row.get(1)?,
        category: row.get(2)?,
        rarity: row.get(3)?,
        description: row.get(4)?,
        effect: row.get(5)?,
        value: row.get(6)?,
        quantity: row.get(7)?,
        location_id: row.get(8)?,
        notes: row.get(9)?,
        tags: row.get(10)?,
        created_at: row.get(11)?,
        updated_at: row.get(12)?,
    })
}

fn row_to_clue(row: &Row<'_>) -> rusqlite::Result<Clue> {
    Ok(Clue {
        id: row.get(0)?,
        title: row.get(1)?,
        text: row.get(2)?,
        revealed: row.get::<_, i64>(3)? != 0,
        revealed_at: row.get(4)?,
        linked_scene_id: row.get(5)?,
        linked_location_id: row.get(6)?,
        notes: row.get(7)?,
        created_at: row.get(8)?,
        updated_at: row.get(9)?,
    })
}

fn row_to_handout(row: &Row<'_>) -> rusqlite::Result<Handout> {
    Ok(Handout {
        id: row.get(0)?,
        title: row.get(1)?,
        text: row.get(2)?,
        image_path: row.get(3)?,
        created_at: row.get(4)?,
        updated_at: row.get(5)?,
    })
}

fn row_to_dice_log(row: &Row<'_>) -> rusqlite::Result<DiceLogEntry> {
    Ok(DiceLogEntry {
        id: row.get(0)?,
        session_id: row.get(1)?,
        timestamp: row.get(2)?,
        character_name: row.get(3)?,
        skill_name: row.get(4)?,
        skill_value: row.get(5)?,
        roll_result: row.get(6)?,
        formula: row.get(7)?,
        outcome: row.get(8)?,
        hidden: row.get::<_, i64>(9)? != 0,
    })
}
