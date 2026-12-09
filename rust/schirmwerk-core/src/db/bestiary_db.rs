//! Globales Bestiarium und globale Gegenstands-Bibliothek (`bestiarium.db`).

use std::collections::{BTreeMap, HashSet};
use std::path::Path;

use rusqlite::{params, types::ValueRef, Connection, OptionalExtension, ToSql};
use serde_json::Value;

use crate::bestiary::{parse_attacks_json, parse_skills_json, Angriff, BestiaryTemplate};
use crate::constants::TEMPLATE_DIFFICULTIES;
use crate::portraits::{ist_bild_data_url, MAX_QUELLE_BYTES};
use crate::tags::{ausgeschlossene_tags, normalisiere_tags, tags_als_liste, ItemFilter};

use super::models::{BestiaryFacets, FacetCount, ItemTemplate};
use super::schema::BESTIARY_SCHEMA_SQL;
use super::{DbError, DbResult};

#[derive(Debug, Default, Clone)]
pub struct BestiaryFilter {
    pub setting: Option<String>,
    pub species: Option<String>,
    pub combat_role: Option<String>,
    pub environment: Option<String>,
    pub occurrence: Option<String>,
    pub tag: Option<String>,
    pub difficulty: Option<String>,
    pub suche: Option<String>,
}

#[derive(Debug, Default, Clone)]
pub struct ItemVorlageInput {
    pub name: Option<String>,
    pub category: Option<String>,
    pub rarity: Option<String>,
    pub value: Option<String>,
    pub description: Option<String>,
    pub effect: Option<String>,
    pub tags: Option<String>,
}

pub struct BestiaryDb {
    conn: Connection,
}

impl BestiaryDb {
    pub fn open(path: &Path) -> DbResult<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)?;
        conn.pragma_update(None, "journal_mode", "WAL")?;
        Self::init_conn(conn)
    }

    pub fn open_in_memory() -> DbResult<Self> {
        let conn = Connection::open_in_memory()?;
        Self::init_conn(conn)
    }

    fn init_conn(conn: Connection) -> DbResult<Self> {
        conn.execute_batch(BESTIARY_SCHEMA_SQL)?;
        // Falls eine ältere bestiarium.db ohne die später ergänzten Spalten geöffnet wird:
        spalten_nachruesten(&conn)?;
        Ok(Self { conn })
    }

    pub fn conn(&self) -> &Connection {
        &self.conn
    }

    pub fn conn_mut(&mut self) -> &mut Connection {
        &mut self.conn
    }

    pub fn list_templates(&self, filter: &BestiaryFilter) -> DbResult<Vec<BestiaryTemplate>> {
        let mut bedingungen: Vec<String> = Vec::new();
        let mut werte: Vec<rusqlite::types::Value> = Vec::new();

        let add_eq = |val: &Option<String>, col: &str, bed: &mut Vec<String>, w: &mut Vec<rusqlite::types::Value>| {
            if let Some(v) = val {
                if !v.is_empty() && v != "Alle" {
                    bed.push(format!("{col} = ?"));
                    w.push(rusqlite::types::Value::Text(v.clone()));
                }
            }
        };

        add_eq(&filter.setting, "setting", &mut bedingungen, &mut werte);
        add_eq(&filter.species, "species", &mut bedingungen, &mut werte);
        add_eq(&filter.combat_role, "combat_role", &mut bedingungen, &mut werte);
        add_eq(&filter.environment, "environment", &mut bedingungen, &mut werte);
        add_eq(&filter.occurrence, "occurrence", &mut bedingungen, &mut werte);

        if let Some(tag) = &filter.tag {
            let t = tag.trim().to_ascii_lowercase();
            if !t.is_empty() && t != "alle" {
                bedingungen.push("tags LIKE ?".to_string());
                werte.push(rusqlite::types::Value::Text(format!("%,{t},%")));
            }
        }
        add_eq(&filter.difficulty, "difficulty", &mut bedingungen, &mut werte);

        if let Some(suche) = &filter.suche {
            let s = suche.trim();
            if !s.is_empty() {
                bedingungen.push(
                    "(name LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR specials LIKE ? ESCAPE '\\' OR tags LIKE ? ESCAPE '\\')".to_string(),
                );
                let muster = format!("%{}%", escape_like(s));
                for _ in 0..4 {
                    werte.push(rusqlite::types::Value::Text(muster.clone()));
                }
            }
        }

        let wo = if bedingungen.is_empty() {
            String::new()
        } else {
            format!("WHERE {}", bedingungen.join(" AND "))
        };
        let sql = format!(
            "SELECT id, name, setting, species, combat_role, environment, occurrence, tags,
                    description, hp, skills, attacks, specials, difficulty
             FROM enemy_templates {wo}
             ORDER BY setting ASC, species ASC, name ASC"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let params_refs: Vec<&dyn ToSql> = werte.iter().map(|v| v as &dyn ToSql).collect();
        let rows = stmt.query_map(params_refs.as_slice(), |row| {
            let skills_raw: String = row.get(10)?;
            let attacks_raw: String = row.get(11)?;
            Ok(BestiaryTemplate {
                id: Some(row.get(0)?),
                name: row.get(1)?,
                setting: row.get(2)?,
                species: row.get(3)?,
                combat_role: row.get(4)?,
                environment: row.get(5)?,
                occurrence: row.get(6)?,
                tags: row.get(7)?,
                description: row.get(8)?,
                hp: row.get(9)?,
                skills: parse_skills_json(&skills_raw),
                attacks: parse_attacks_json(&attacks_raw),
                specials: row.get(12)?,
                difficulty: row.get(13)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn list_facets(&self) -> DbResult<BestiaryFacets> {
        let mut zaehler: BTreeMap<String, i64> = BTreeMap::new();
        let mut stmt = self.conn.prepare("SELECT tags FROM enemy_templates")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let raw: String = row.get(0)?;
            for tag in tags_als_liste(&raw) {
                *zaehler.entry(tag).or_insert(0) += 1;
            }
        }
        let tags = zaehler
            .into_iter()
            .map(|(wert, anzahl)| FacetCount { wert, anzahl })
            .collect();

        Ok(BestiaryFacets {
            settings: self.facette("setting")?,
            species: self.facette("species")?,
            combat_roles: self.facette("combat_role")?,
            environments: self.facette("environment")?,
            occurrences: self.facette("occurrence")?,
            tags,
        })
    }

    fn facette(&self, spalte: &str) -> DbResult<Vec<FacetCount>> {
        if !matches!(
            spalte,
            "setting" | "species" | "combat_role" | "environment" | "occurrence"
        ) {
            return Err(DbError::Validierung(format!(
                "Keine Facetten-Spalte: {spalte}"
            )));
        }
        let sql = format!(
            "SELECT {spalte} AS wert, COUNT(*) AS anzahl FROM enemy_templates GROUP BY {spalte} ORDER BY {spalte} ASC"
        );
        let mut stmt = self.conn.prepare(&sql)?;
        let rows = stmt.query_map([], |row| {
            Ok(FacetCount {
                wert: row.get(0)?,
                anzahl: row.get(1)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }

    pub fn create_template(&self, daten: &BestiaryTemplate) -> DbResult<i64> {
        let sauber = bereinige_template(daten)?;
        self.conn.execute(
            "INSERT INTO enemy_templates
               (name, setting, species, combat_role, environment, occurrence, tags,
                description, hp, skills, attacks, specials, difficulty)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                sauber.name,
                sauber.setting,
                sauber.species,
                sauber.combat_role,
                sauber.environment,
                sauber.occurrence,
                sauber.tags,
                sauber.description,
                sauber.hp,
                sauber.skills_json,
                sauber.attacks_json,
                sauber.specials,
                sauber.difficulty,
            ],
        )?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn update_template(&self, id: i64, daten: &BestiaryTemplate) -> DbResult<i64> {
        let sauber = bereinige_template(daten)?;
        self.conn.execute(
            "UPDATE enemy_templates SET
               name = ?1, setting = ?2, species = ?3, combat_role = ?4,
               environment = ?5, occurrence = ?6, tags = ?7, description = ?8,
               hp = ?9, skills = ?10, attacks = ?11, specials = ?12,
               difficulty = ?13, updated_at = datetime('now')
             WHERE id = ?14",
            params![
                sauber.name,
                sauber.setting,
                sauber.species,
                sauber.combat_role,
                sauber.environment,
                sauber.occurrence,
                sauber.tags,
                sauber.description,
                sauber.hp,
                sauber.skills_json,
                sauber.attacks_json,
                sauber.specials,
                sauber.difficulty,
                id,
            ],
        )?;
        Ok(id)
    }

    pub fn delete_template(&mut self, id: i64) -> DbResult<()> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM enemy_templates WHERE id = ?1", [id])?;
        tx.execute(
            "DELETE FROM portraits WHERE entity_type = 'template' AND entity_id = ?1",
            [id],
        )?;
        tx.commit()?;
        Ok(())
    }

    pub fn get_template_portrait(&self, id: i64) -> DbResult<Option<String>> {
        let val: Option<String> = self
            .conn
            .query_row(
                "SELECT data_url FROM portraits WHERE entity_type = 'template' AND entity_id = ?1",
                [id],
                |row| row.get(0),
            )
            .optional()?;
        Ok(val.filter(|u| ist_bild_data_url(u)))
    }

    pub fn set_template_portrait(&self, id: i64, data_url: &str) -> DbResult<()> {
        if data_url.len() > MAX_QUELLE_BYTES || !ist_bild_data_url(data_url) {
            return Err(DbError::Validierung("Kein gültiges Bild.".into()));
        }
        self.conn.execute(
            "INSERT INTO portraits (entity_type, entity_id, data_url, updated_at)
             VALUES ('template', ?1, ?2, datetime('now'))
             ON CONFLICT(entity_type, entity_id)
             DO UPDATE SET data_url = excluded.data_url, updated_at = datetime('now')",
            params![id, data_url],
        )?;
        Ok(())
    }

    pub fn delete_template_portrait(&self, id: i64) -> DbResult<()> {
        self.conn.execute(
            "DELETE FROM portraits WHERE entity_type = 'template' AND entity_id = ?1",
            [id],
        )?;
        Ok(())
    }

    // --- Gegenstands-Bibliothek ---

    pub fn list_item_vorlagen(
        &self,
        suche: &str,
        filter: Option<&ItemFilter>,
    ) -> DbResult<Vec<ItemTemplate>> {
        let q = format!("%{}%", escape_like(&suche.trim().to_lowercase()));
        let mut stmt = self.conn.prepare(
            "SELECT id, name, category, rarity, value, description, effect, tags, created_at, updated_at
             FROM item_templates
             WHERE lower(name) LIKE ?1 ESCAPE '\\'
                OR lower(description) LIKE ?1 ESCAPE '\\'
                OR tags LIKE ?1 ESCAPE '\\'
             ORDER BY name COLLATE NOCASE",
        )?;
        let rows = stmt.query_map([&q], |row| {
            Ok(ItemTemplate {
                id: row.get(0)?,
                name: row.get(1)?,
                category: row.get(2)?,
                rarity: row.get(3)?,
                value: row.get(4)?,
                description: row.get(5)?,
                effect: row.get(6)?,
                tags: row.get(7)?,
                created_at: row.get(8)?,
                updated_at: row.get(9)?,
            })
        })?;
        let mut out = Vec::new();
        for row in rows {
            let item = row?;
            if let Some(f) = filter {
                if !ausgeschlossene_tags(&item.tags, f).is_empty() {
                    continue;
                }
            }
            out.push(item);
        }
        Ok(out)
    }

    pub fn create_item_vorlage(&self, input: &ItemVorlageInput) -> DbResult<i64> {
        let name = input.name.as_deref().unwrap_or("").trim();
        if name.is_empty() {
            return Err(DbError::Validierung(
                "Die Vorlage braucht einen Namen.".into(),
            ));
        }
        let (cols, vals) = item_vorlage_felder(input, true);
        let placeholders = (1..=cols.len())
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let sql = format!(
            "INSERT INTO item_templates ({}) VALUES ({placeholders})",
            cols.join(", ")
        );
        let params_refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        self.conn.execute(&sql, params_refs.as_slice())?;
        Ok(self.conn.last_insert_rowid())
    }

    pub fn update_item_vorlage(&self, id: i64, input: &ItemVorlageInput) -> DbResult<usize> {
        if let Some(ref name) = input.name {
            if name.trim().is_empty() {
                return Err(DbError::Validierung(
                    "Die Vorlage braucht einen Namen.".into(),
                ));
            }
        }
        let (cols, mut vals) = item_vorlage_felder(input, false);
        if cols.is_empty() {
            return Ok(0);
        }
        let set_clauses = cols
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{c} = ?{}", i + 1))
            .collect::<Vec<_>>()
            .join(", ");
        vals.push(rusqlite::types::Value::Integer(id));
        let sql = format!(
            "UPDATE item_templates SET {set_clauses}, updated_at = datetime('now') WHERE id = ?{}",
            vals.len()
        );
        let params_refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        let changed = self.conn.execute(&sql, params_refs.as_slice())?;
        Ok(changed)
    }

    pub fn delete_item_vorlage(&self, id: i64) -> DbResult<usize> {
        let changed = self
            .conn
            .execute("DELETE FROM item_templates WHERE id = ?1", [id])?;
        Ok(changed)
    }
}

struct SaubereVorlage {
    name: String,
    setting: String,
    species: String,
    combat_role: String,
    environment: String,
    occurrence: String,
    tags: String,
    description: String,
    hp: i64,
    skills_json: String,
    attacks_json: String,
    specials: String,
    difficulty: String,
}

fn bereinige_template(daten: &BestiaryTemplate) -> DbResult<SaubereVorlage> {
    let name = daten.name.trim().to_string();
    if name.is_empty() {
        return Err(DbError::Validierung(
            "Die Vorlage braucht einen Namen.".into(),
        ));
    }
    let str_or = |s: &str, default: &str| {
        let t = s.trim();
        if t.is_empty() {
            default.to_string()
        } else {
            t.to_string()
        }
    };
    let difficulty = if TEMPLATE_DIFFICULTIES.contains(&daten.difficulty.as_str()) {
        daten.difficulty.clone()
    } else {
        "Mittel".to_string()
    };
    let hp = if daten.hp > 0 { daten.hp } else { 10 };
    let skills_json = serde_json::to_string(&daten.skills)?;
    let attacks_json = serde_json::to_string(&daten.attacks)?;

    Ok(SaubereVorlage {
        name,
        setting: str_or(&daten.setting, "Allgemein"),
        species: str_or(&daten.species, "Unbekannt"),
        combat_role: str_or(&daten.combat_role, "Unbestimmt"),
        environment: str_or(&daten.environment, "Überall"),
        occurrence: str_or(&daten.occurrence, "Einzelgänger"),
        tags: normalisiere_tags(&daten.tags),
        description: daten.description.clone(),
        hp,
        skills_json,
        attacks_json,
        specials: daten.specials.clone(),
        difficulty,
    })
}

fn item_vorlage_felder(
    input: &ItemVorlageInput,
    _is_insert: bool,
) -> (Vec<&'static str>, Vec<rusqlite::types::Value>) {
    let mut cols = Vec::new();
    let mut vals = Vec::new();
    let clip = |s: &str| -> String { s.chars().take(20_000).collect() };

    if let Some(ref v) = input.name {
        cols.push("name");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.category {
        cols.push("category");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.rarity {
        cols.push("rarity");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.value {
        cols.push("value");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.description {
        cols.push("description");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.effect {
        cols.push("effect");
        vals.push(rusqlite::types::Value::Text(clip(v)));
    }
    if let Some(ref v) = input.tags {
        cols.push("tags");
        vals.push(rusqlite::types::Value::Text(normalisiere_tags(v)));
    }
    (cols, vals)
}

fn spalten_nachruesten(conn: &Connection) -> DbResult<()> {
    let mut stmt = conn.prepare("PRAGMA table_info(enemy_templates)")?;
    let vorhanden: HashSet<String> = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<_, _>>()?;
    let nachruesten = [
        ("combat_role", "TEXT NOT NULL DEFAULT 'Unbestimmt'"),
        ("environment", "TEXT NOT NULL DEFAULT 'Überall'"),
        ("occurrence", "TEXT NOT NULL DEFAULT 'Einzelgänger'"),
        ("tags", "TEXT NOT NULL DEFAULT ''"),
    ];
    for (name, typ) in nachruesten {
        if !vorhanden.contains(name) {
            conn.execute(&format!("ALTER TABLE enemy_templates ADD COLUMN {name} {typ}"), [])?;
        }
    }
    Ok(())
}

pub(crate) fn escape_like(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars() {
        if matches!(c, '\\' | '%' | '_') {
            out.push('\\');
        }
        out.push(c);
    }
    out
}

pub(crate) fn sqlite_val_to_json(val: ValueRef<'_>) -> Value {
    match val {
        ValueRef::Null => Value::Null,
        ValueRef::Integer(i) => Value::from(i),
        ValueRef::Real(f) => serde_json::Number::from_f64(f).map_or(Value::Null, Value::Number),
        ValueRef::Text(b) => Value::String(String::from_utf8_lossy(b).into_owned()),
        ValueRef::Blob(b) => Value::String(format!("blob:{}", b.len())),
    }
}

pub(crate) fn json_to_sqlite_val(val: &Value) -> rusqlite::types::Value {
    match val {
        Value::Null => rusqlite::types::Value::Null,
        Value::Bool(b) => rusqlite::types::Value::Integer(if *b { 1 } else { 0 }),
        Value::Number(n) => {
            if let Some(i) = n.as_i64() {
                rusqlite::types::Value::Integer(i)
            } else if let Some(f) = n.as_f64() {
                rusqlite::types::Value::Real(f)
            } else {
                rusqlite::types::Value::Null
            }
        }
        Value::String(s) => rusqlite::types::Value::Text(s.clone()),
        Value::Array(_) | Value::Object(_) => rusqlite::types::Value::Text(val.to_string()),
    }
}

#[allow(dead_code)]
fn _keep_angriff_imported(_a: Angriff) {}
