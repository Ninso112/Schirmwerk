//! Ruhmeshalle: verabschiedete Spielercharaktere (gestorben oder im Ruhestand).

use rusqlite::{params, OptionalExtension, ToSql};
use serde_json::{Map, Value};

use super::kampagne::{vorher_zustand, KampagneDb};
use super::models::HallOfFameEntry;
use super::{DbError, DbResult};

#[derive(Debug, Default, Clone)]
pub struct RuhmeshalleInput {
    pub art: Option<String>,
    pub datum: Option<String>,
    pub letzte_worte: Option<String>,
    pub taten: Option<String>,
}

fn clip(s: &str) -> String {
    s.chars().take(20_000).collect()
}

pub fn get_all_ruhmeshalle(db: &KampagneDb) -> DbResult<Vec<HallOfFameEntry>> {
    let mut stmt = db.conn().prepare(
        "SELECT id, name, COALESCE(art, 'tot'), COALESCE(datum, ''),
                COALESCE(letzte_worte, ''), COALESCE(taten, ''),
                COALESCE(charakter, '{}'), created_at, updated_at
         FROM hall_of_fame ORDER BY created_at DESC, id DESC",
    )?;
    let rows = stmt.query_map([], |row| {
        let char_raw: String = row.get(6)?;
        let charakter: Value = serde_json::from_str(&char_raw).unwrap_or_else(|_| Value::Object(Map::new()));
        Ok(HallOfFameEntry {
            id: row.get(0)?,
            name: row.get(1)?,
            art: row.get(2)?,
            datum: row.get(3)?,
            letzte_worte: row.get(4)?,
            taten: row.get(5)?,
            charakter,
            created_at: row.get(7)?,
            updated_at: row.get(8)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn verabschiede(
    db: &mut KampagneDb,
    charakter_id: i64,
    daten: &RuhmeshalleInput,
) -> DbResult<i64> {
    let Some(figur_val) = vorher_zustand(db.conn(), "characters", charakter_id)? else {
        return Err(DbError::NichtGefunden("Charakter nicht gefunden.".into()));
    };
    let name = figur_val
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let art = match daten.art.as_deref() {
        Some("ruhestand") => "ruhestand",
        _ => "tot",
    };
    let datum = clip(daten.datum.as_deref().unwrap_or(""));
    let letzte_worte = clip(daten.letzte_worte.as_deref().unwrap_or(""));
    let taten = clip(daten.taten.as_deref().unwrap_or(""));
    let snapshot = serde_json::to_string(&figur_val)?;

    db.conn().execute(
        "INSERT INTO hall_of_fame (name, art, datum, letzte_worte, taten, charakter)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![name, art, datum, letzte_worte, taten, snapshot],
    )?;
    let id = db.conn().last_insert_rowid();
    db.copy_portrait("character", charakter_id, "hall", id)?;
    db.delete_portrait("character", charakter_id)?;
    // Bewusst ohne Changelog: Verabschiedung & Rückkehr haben eigene Knöpfe.
    db.delete_row("characters", charakter_id, None)?;
    Ok(id)
}

pub fn update_ruhmeshalle(db: &KampagneDb, id: i64, daten: &RuhmeshalleInput) -> DbResult<usize> {
    let mut cols = Vec::new();
    let mut vals: Vec<rusqlite::types::Value> = Vec::new();
    if let Some(ref a) = daten.art {
        let art = if a == "ruhestand" { "ruhestand" } else { "tot" };
        cols.push("art");
        vals.push(rusqlite::types::Value::Text(art.to_string()));
    }
    if let Some(ref d) = daten.datum {
        cols.push("datum");
        vals.push(rusqlite::types::Value::Text(clip(d)));
    }
    if let Some(ref lw) = daten.letzte_worte {
        cols.push("letzte_worte");
        vals.push(rusqlite::types::Value::Text(clip(lw)));
    }
    if let Some(ref t) = daten.taten {
        cols.push("taten");
        vals.push(rusqlite::types::Value::Text(clip(t)));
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
    let sql = format!(
        "UPDATE hall_of_fame SET {set_clause}, updated_at = datetime('now') WHERE id = ?{}",
        vals.len()
    );
    let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
    let changed = db.conn().execute(&sql, refs.as_slice())?;
    Ok(changed)
}

pub fn delete_ruhmeshalle(db: &KampagneDb, id: i64) -> DbResult<usize> {
    db.delete_portrait("hall", id)?;
    let changed = db
        .conn()
        .execute("DELETE FROM hall_of_fame WHERE id = ?1", [id])?;
    Ok(changed)
}

pub fn hole_zurueck(db: &mut KampagneDb, id: i64) -> DbResult<i64> {
    let row: Option<(String, String)> = db
        .conn()
        .query_row(
            "SELECT name, COALESCE(charakter, '{}') FROM hall_of_fame WHERE id = ?1",
            [id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()?;
    let Some((hall_name, char_raw)) = row else {
        return Err(DbError::NichtGefunden("Eintrag nicht gefunden.".into()));
    };

    let mut figur_map = match serde_json::from_str::<Value>(&char_raw) {
        Ok(Value::Object(m)) => m,
        _ => Map::new(),
    };
    figur_map.remove("created_at");
    figur_map.remove("updated_at");

    if let Some(alt_id) = figur_map.get("id").and_then(Value::as_i64) {
        let belegt: Option<i64> = db
            .conn()
            .query_row("SELECT 1 FROM characters WHERE id = ?1", [alt_id], |r| r.get(0))
            .optional()?;
        if belegt.is_some() {
            figur_map.remove("id");
        }
    } else {
        figur_map.remove("id");
    }

    let mut gefiltert = db.nur_spalten_von("characters", &figur_map)?;
    if gefiltert
        .get("name")
        .and_then(Value::as_str)
        .unwrap_or("")
        .is_empty()
    {
        gefiltert.insert("name".into(), Value::String(hall_name));
    }

    let neu_id = db.insert_row("characters", &gefiltert, &[], None)?;
    db.copy_portrait("hall", id, "character", neu_id)?;
    delete_ruhmeshalle(db, id)?;
    Ok(neu_id)
}
