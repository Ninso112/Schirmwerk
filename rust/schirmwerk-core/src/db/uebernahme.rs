//! Inhalte aus einer anderen Kampagne übernehmen (Zufallstabellen, Handouts, NSCs, Hinweise).

use std::collections::HashSet;

use rusqlite::{Connection, OptionalExtension};
use serde_json::{Map, Value};

use crate::bilder::{bild_id, bild_ref};
use crate::portraits::ist_bild_data_url;

use super::bestiary_db::sqlite_val_to_json;
use super::kampagne::KampagneDb;
use super::models::UebernahmeEintrag;
use super::{DbError, DbResult};

fn titel_spalte(typ: &str) -> DbResult<&'static str> {
    match typ {
        "random_tables" => Ok("name"),
        "handouts" => Ok("title"),
        "npcs" => Ok("name"),
        "clues" => Ok("title"),
        _ => Err(DbError::Validierung(format!("Unbekannter Typ: {typ}"))),
    }
}

fn hat_tabelle(quelle: &Connection, name: &str) -> DbResult<bool> {
    let found: Option<i64> = quelle
        .query_row(
            "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
            [name],
            |row| row.get(0),
        )
        .optional()?;
    Ok(found.is_some())
}

pub fn liste_aus_kampagne(quelle: &Connection, typ: &str) -> DbResult<Vec<UebernahmeEintrag>> {
    let titel = titel_spalte(typ)?;
    if !hat_tabelle(quelle, typ)? {
        return Ok(Vec::new());
    }
    let sql = format!("SELECT id, {titel} AS titel FROM {typ} ORDER BY {titel} COLLATE NOCASE");
    let mut stmt = quelle.prepare(&sql)?;
    let rows = stmt.query_map([], |row| {
        Ok(UebernahmeEintrag {
            id: row.get(0)?,
            titel: row.get(1)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn kopiere_aus_kampagne(
    quelle: &Connection,
    ziel: &mut KampagneDb,
    typ: &str,
    ids: &[i64],
) -> DbResult<usize> {
    let _ = titel_spalte(typ)?;
    if !hat_tabelle(quelle, typ)? {
        return Ok(0);
    }

    let mut stmt = quelle.prepare(&format!("SELECT * FROM {typ} WHERE id = ?1"))?;
    let col_names: Vec<String> = stmt.column_names().into_iter().map(str::to_string).collect();

    let mut gesehen = HashSet::new();
    let mut kopiert = 0usize;

    for &id in ids {
        if !gesehen.insert(id) {
            continue;
        }
        let mut rows = stmt.query([id])?;
        let Some(row) = rows.next()? else {
            continue;
        };
        let mut zeile = Map::new();
        for (i, col) in col_names.iter().enumerate() {
            zeile.insert(col.clone(), sqlite_val_to_json(row.get_ref(i)?));
        }

        match typ {
            "random_tables" => {
                let name = zeile.get("name").and_then(Value::as_str).unwrap_or("");
                let entries: Vec<String> = zeile
                    .get("entries")
                    .and_then(Value::as_str)
                    .and_then(|s| serde_json::from_str(s).ok())
                    .unwrap_or_default();
                ziel.create_random_table(name, &entries)?;
            }
            "handouts" => {
                let title = zeile.get("title").and_then(Value::as_str).unwrap_or("");
                let text = zeile.get("text").and_then(Value::as_str).unwrap_or("");
                let mut bild = zeile
                    .get("image_path")
                    .and_then(Value::as_str)
                    .unwrap_or("")
                    .to_string();
                if let Some(bid) = bild_id(&bild) {
                    let daten: Option<String> = quelle
                        .query_row("SELECT data_url FROM images WHERE id = ?1", [bid], |r| r.get(0))
                        .optional()?;
                    bild = match daten {
                        Some(ref d) if ist_bild_data_url(d) => bild_ref(ziel.speichere_bild(d)?),
                        _ => String::new(),
                    };
                }
                let mut data = Map::new();
                data.insert("title".into(), Value::String(title.to_string()));
                data.insert("text".into(), Value::String(text.to_string()));
                data.insert("image_path".into(), Value::String(bild));
                ziel.create_handout(&data)?;
            }
            "npcs" => {
                let mut felder = zeile.clone();
                for weg in ["id", "location_id", "created_at", "updated_at", "relationships"] {
                    felder.remove(weg);
                }
                let mut bereinigt = ziel.nur_spalten_von("npcs", &felder)?;
                bereinigt.insert("bekannt".into(), Value::from(0));
                if let Some(Value::String(s)) = bereinigt.get("skills").cloned() {
                    let parsed: Value = serde_json::from_str(&s).unwrap_or_else(|_| Value::Object(Map::new()));
                    bereinigt.insert("skills".into(), parsed);
                }
                if let Some(Value::String(s)) = bereinigt.get("attacks").cloned() {
                    let parsed: Value = serde_json::from_str(&s).unwrap_or_else(|_| Value::Array(Vec::new()));
                    bereinigt.insert("attacks".into(), parsed);
                }
                let neu_id = ziel.create_npc(&bereinigt)?;
                let portrait: Option<String> = quelle
                    .query_row(
                        "SELECT data_url FROM portraits WHERE entity_type = 'npc' AND entity_id = ?1",
                        [id],
                        |r| r.get(0),
                    )
                    .optional()?;
                if let Some(p) = portrait {
                    if ist_bild_data_url(&p) {
                        ziel.set_portrait("npc", neu_id, &p)?;
                    }
                }
            }
            "clues" => {
                let title = zeile.get("title").and_then(Value::as_str).unwrap_or("");
                let text = zeile.get("text").and_then(Value::as_str).unwrap_or("");
                let notes = zeile.get("notes").and_then(Value::as_str).unwrap_or("");
                let mut data = Map::new();
                data.insert("title".into(), Value::String(title.to_string()));
                data.insert("text".into(), Value::String(text.to_string()));
                data.insert("notes".into(), Value::String(notes.to_string()));
                ziel.create_clue(&data)?;
            }
            _ => unreachable!(),
        }

        kopiert += 1;
    }

    Ok(kopiert)
}
