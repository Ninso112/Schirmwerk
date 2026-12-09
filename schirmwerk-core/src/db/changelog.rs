//! Änderungsprotokoll (Changelog), Undo, Redo und KI-Rücknahme (`undo_quelle`).

use std::collections::HashSet;

use rusqlite::{params, Connection, OptionalExtension, ToSql};
use serde_json::{Map, Value};

use super::bestiary_db::json_to_sqlite_val;
use super::models::{ChangelogEntry, QuelleUndoResult, UndoResult};
use super::schema::{entity_types_for_table, get_table_for_entity};
use super::DbResult;

fn get_columns(conn: &Connection, table: &str) -> DbResult<HashSet<String>> {
    let mut stmt = conn.prepare(&format!("PRAGMA table_info({table})"))?;
    let cols = stmt
        .query_map([], |row| row.get::<_, String>(1))?
        .collect::<Result<HashSet<_>, _>>()?;
    Ok(cols)
}

fn lese_zustand(json: Option<&str>) -> Option<Map<String, Value>> {
    let s = json?;
    match serde_json::from_str::<Value>(s).ok()? {
        Value::Object(map) => Some(map),
        _ => None,
    }
}

/// Bindbarer Vergleichswert wie in SQLite (`toBindable` in JS): verschachtelte
/// JSON-Objekte/-Arrays als String, Booleans als 0/1.
fn bindbar_gleich(a: Option<&Value>, b: Option<&Value>) -> bool {
    match (a, b) {
        (None, None) => true,
        (Some(va), Some(vb)) => json_to_sqlite_val(va) == json_to_sqlite_val(vb),
        _ => false,
    }
}

pub fn list_changelog(conn: &Connection, limit: usize) -> DbResult<Vec<ChangelogEntry>> {
    let n = limit.clamp(1, 1000) as i64;
    let mut stmt = conn.prepare(
        "SELECT id, timestamp, entity_type, entity_id, action, old_value, new_value, COALESCE(source, 'manual')
         FROM changelog ORDER BY id DESC LIMIT ?1",
    )?;
    let rows = stmt.query_map([n], |row| {
        Ok(ChangelogEntry {
            id: row.get(0)?,
            timestamp: row.get(1)?,
            entity_type: row.get(2)?,
            entity_id: row.get(3)?,
            action: row.get(4)?,
            old_value: row.get(5)?,
            new_value: row.get(6)?,
            source: row.get(7)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub fn undo_changelog_entry(conn: &Connection, id: i64) -> DbResult<UndoResult> {
    let entry: Option<ChangelogEntry> = conn
        .query_row(
            "SELECT id, timestamp, entity_type, entity_id, action, old_value, new_value, COALESCE(source, 'manual')
             FROM changelog WHERE id = ?1",
            [id],
            |row| {
                Ok(ChangelogEntry {
                    id: row.get(0)?,
                    timestamp: row.get(1)?,
                    entity_type: row.get(2)?,
                    entity_id: row.get(3)?,
                    action: row.get(4)?,
                    old_value: row.get(5)?,
                    new_value: row.get(6)?,
                    source: row.get(7)?,
                })
            },
        )
        .optional()?;

    let Some(entry) = entry else {
        return Ok(UndoResult::err("Changelog-Eintrag nicht gefunden."));
    };

    let entity_type = entry.entity_type.as_deref().unwrap_or("");
    let Some(table) = get_table_for_entity(entity_type) else {
        return Ok(UndoResult::err(format!(
            "Undo für Typ \"{entity_type}\" wird nicht unterstützt."
        )));
    };

    let action = entry.action.as_deref().unwrap_or("");

    if action == "create" {
        let Some(entity_id) = entry.entity_id else {
            return Ok(UndoResult::err("Eintrag hat keine Datensatz-ID."));
        };
        conn.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [entity_id])?;
        return Ok(UndoResult::success());
    }

    let Some(old_val) = lese_zustand(entry.old_value.as_deref()) else {
        return Ok(UndoResult::err(
            "Kein verwertbarer Vorher-Zustand gespeichert.",
        ));
    };

    let columns = get_columns(conn, table)?;
    let mut cols: Vec<String> = old_val
        .keys()
        .filter(|c| columns.contains(c.as_str()))
        .cloned()
        .collect();
    cols.sort();
    if cols.is_empty() {
        return Ok(UndoResult::err(
            "Vorher-Zustand enthält keine bekannten Spalten.",
        ));
    }

    if action == "update" {
        let Some(entity_id) = entry.entity_id else {
            return Ok(UndoResult::err("Eintrag hat keine Datensatz-ID."));
        };
        let neu = lese_zustand(entry.new_value.as_deref());
        let set_cols: Vec<&String> = cols
            .iter()
            .filter(|c| {
                if c.as_str() == "id" {
                    return false;
                }
                match &neu {
                    None => true,
                    Some(neu_map) => {
                        neu_map.contains_key(c.as_str())
                            && !bindbar_gleich(neu_map.get(c.as_str()), old_val.get(c.as_str()))
                    }
                }
            })
            .collect();

        if set_cols.is_empty() {
            return Ok(UndoResult::success());
        }

        let set_clause = set_cols
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{c} = ?{}", i + 1))
            .collect::<Vec<_>>()
            .join(", ");
        let mut vals: Vec<rusqlite::types::Value> = set_cols
            .iter()
            .map(|c| json_to_sqlite_val(&old_val[c.as_str()]))
            .collect();
        vals.push(rusqlite::types::Value::Integer(entity_id));
        let sql = format!("UPDATE {table} SET {set_clause} WHERE id = ?{}", vals.len());
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        conn.execute(&sql, refs.as_slice())?;
        return Ok(UndoResult::success());
    }

    if action == "delete" {
        let placeholders = (1..=cols.len())
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let vals: Vec<rusqlite::types::Value> = cols
            .iter()
            .map(|c| json_to_sqlite_val(&old_val[c.as_str()]))
            .collect();
        let sql = format!(
            "INSERT OR REPLACE INTO {table} ({}) VALUES ({placeholders})",
            cols.join(", ")
        );
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        conn.execute(&sql, refs.as_slice())?;
        return Ok(UndoResult::success());
    }

    Ok(UndoResult::err(format!("Unbekannte Aktion: {action}")))
}

pub fn redo_changelog_entry(conn: &Connection, id: i64) -> DbResult<UndoResult> {
    let entry: Option<ChangelogEntry> = conn
        .query_row(
            "SELECT id, timestamp, entity_type, entity_id, action, old_value, new_value, COALESCE(source, 'manual')
             FROM changelog WHERE id = ?1",
            [id],
            |row| {
                Ok(ChangelogEntry {
                    id: row.get(0)?,
                    timestamp: row.get(1)?,
                    entity_type: row.get(2)?,
                    entity_id: row.get(3)?,
                    action: row.get(4)?,
                    old_value: row.get(5)?,
                    new_value: row.get(6)?,
                    source: row.get(7)?,
                })
            },
        )
        .optional()?;

    let Some(entry) = entry else {
        return Ok(UndoResult::err("Changelog-Eintrag nicht gefunden."));
    };

    let entity_type = entry.entity_type.as_deref().unwrap_or("");
    let Some(table) = get_table_for_entity(entity_type) else {
        return Ok(UndoResult::err(format!(
            "Redo für Typ \"{entity_type}\" wird nicht unterstützt."
        )));
    };
    let Some(entity_id) = entry.entity_id else {
        return Ok(UndoResult::err(format!(
            "Redo für Typ \"{entity_type}\" wird nicht unterstützt."
        )));
    };

    let action = entry.action.as_deref().unwrap_or("");

    if action == "delete" {
        conn.execute(&format!("DELETE FROM {table} WHERE id = ?1"), [entity_id])?;
        return Ok(UndoResult::success());
    }

    let Some(new_val) = lese_zustand(entry.new_value.as_deref()) else {
        return Ok(UndoResult::err(
            "Kein verwertbarer Nachher-Zustand gespeichert.",
        ));
    };

    let columns = get_columns(conn, table)?;
    let mut cols: Vec<String> = new_val
        .keys()
        .filter(|c| columns.contains(c.as_str()) && c.as_str() != "id")
        .cloned()
        .collect();
    cols.sort();
    if cols.is_empty() {
        return Ok(UndoResult::err(
            "Nachher-Zustand enthält keine bekannten Spalten.",
        ));
    }

    if action == "update" {
        let alt = lese_zustand(entry.old_value.as_deref());
        let geaendert: Vec<&String> = cols
            .iter()
            .filter(|c| match &alt {
                None => true,
                Some(alt_map) => !bindbar_gleich(alt_map.get(c.as_str()), new_val.get(c.as_str())),
            })
            .collect();
        if geaendert.is_empty() {
            return Ok(UndoResult::success());
        }
        let set_clause = geaendert
            .iter()
            .enumerate()
            .map(|(i, c)| format!("{c} = ?{}", i + 1))
            .collect::<Vec<_>>()
            .join(", ");
        let mut vals: Vec<rusqlite::types::Value> = geaendert
            .iter()
            .map(|c| json_to_sqlite_val(&new_val[c.as_str()]))
            .collect();
        vals.push(rusqlite::types::Value::Integer(entity_id));
        let sql = format!("UPDATE {table} SET {set_clause} WHERE id = ?{}", vals.len());
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        conn.execute(&sql, refs.as_slice())?;
        return Ok(UndoResult::success());
    }

    if action == "create" {
        let placeholders = (1..=cols.len() + 1)
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let mut vals = vec![rusqlite::types::Value::Integer(entity_id)];
        vals.extend(cols.iter().map(|c| json_to_sqlite_val(&new_val[c.as_str()])));
        let sql = format!(
            "INSERT OR REPLACE INTO {table} (id, {}) VALUES ({placeholders})",
            cols.join(", ")
        );
        let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
        conn.execute(&sql, refs.as_slice())?;
        return Ok(UndoResult::success());
    }

    Ok(UndoResult::err(format!("Unbekannte Aktion: {action}")))
}

pub fn zaehle_quelle(conn: &Connection, quelle: &str) -> DbResult<usize> {
    let n: i64 = conn.query_row(
        "SELECT COUNT(*) FROM changelog WHERE source = ?1",
        [quelle],
        |row| row.get(0),
    )?;
    Ok(n.max(0) as usize)
}

pub fn undo_quelle(conn: &mut Connection, quelle: &str) -> DbResult<QuelleUndoResult> {
    if !quelle.starts_with("ki:") {
        return Ok(QuelleUndoResult {
            ok: false,
            anzahl: 0,
            fehler: vec!["Nur KI-Änderungen lassen sich so zurücknehmen.".into()],
        });
    }
    let tx = conn.transaction()?;
    let ids: Vec<i64> = {
        let mut stmt = tx.prepare("SELECT id FROM changelog WHERE source = ?1 ORDER BY id DESC")?;
        stmt.query_map([quelle], |row| row.get(0))?
            .collect::<Result<_, _>>()?
    };
    let mut fehler = Vec::new();
    for id in &ids {
        let r = undo_changelog_entry(&tx, *id)?;
        if !r.ok {
            if let Some(msg) = r.message {
                fehler.push(msg);
            }
        }
    }
    tx.execute(
        "UPDATE changelog SET source = source || ':zurueck' WHERE source = ?1",
        [quelle],
    )?;
    tx.commit()?;
    Ok(QuelleUndoResult {
        ok: fehler.is_empty(),
        anzahl: ids.len(),
        fehler,
    })
}

pub fn changelog_fuer_eintrag(
    conn: &Connection,
    table: &str,
    id: i64,
    limit: usize,
) -> DbResult<Vec<ChangelogEntry>> {
    let typen = entity_types_for_table(table);
    if typen.is_empty() {
        return Ok(Vec::new());
    }
    let n = limit.clamp(1, 500) as i64;
    let placeholders = (1..=typen.len())
        .map(|i| format!("?{i}"))
        .collect::<Vec<_>>()
        .join(", ");
    let sql = format!(
        "SELECT id, timestamp, entity_type, entity_id, action, old_value, new_value, COALESCE(source, 'manual')
         FROM changelog
         WHERE entity_type IN ({placeholders}) AND entity_id = ?{}
         ORDER BY id DESC LIMIT ?{}",
        typen.len() + 1,
        typen.len() + 2
    );
    let mut vals: Vec<rusqlite::types::Value> = typen
        .iter()
        .map(|t| rusqlite::types::Value::Text((*t).to_string()))
        .collect();
    vals.push(rusqlite::types::Value::Integer(id));
    vals.push(rusqlite::types::Value::Integer(n));
    let refs: Vec<&dyn ToSql> = vals.iter().map(|v| v as &dyn ToSql).collect();
    let mut stmt = conn.prepare(&sql)?;
    let rows = stmt.query_map(refs.as_slice(), |row| {
        Ok(ChangelogEntry {
            id: row.get(0)?,
            timestamp: row.get(1)?,
            entity_type: row.get(2)?,
            entity_id: row.get(3)?,
            action: row.get(4)?,
            old_value: row.get(5)?,
            new_value: row.get(6)?,
            source: row.get(7)?,
        })
    })?;
    rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
}

pub(crate) fn write_changelog_entry(
    conn: &Connection,
    entity_type: &str,
    entity_id: i64,
    action: &str,
    old_value: Option<&Value>,
    new_value: Option<&Value>,
    source: &str,
) -> DbResult<()> {
    let old_str = old_value.map(Value::to_string);
    let new_str = new_value.map(Value::to_string);
    conn.execute(
        "INSERT INTO changelog (entity_type, entity_id, action, old_value, new_value, source)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
        params![entity_type, entity_id, action, old_str, new_str, source],
    )?;
    Ok(())
}
