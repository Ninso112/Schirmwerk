//! Globale Volltextsuche über Kampagne (FTS5 + BM25 + LIKE-Fallback) und Bestiarium.

use std::collections::HashMap;

use rusqlite::{Connection, ToSql};
use serde_json::Value;

use super::bestiary_db::BestiaryDb;
use super::models::SearchResult;
use super::schema::FTS_SPALTEN;

const BESTIARIUM_SPALTEN: &[&str] = &[
    "name",
    "description",
    "specials",
    "species",
    "tags",
    "skills",
    "attacks",
];

const JSON_SPALTEN: &[&str] = &["skills", "inventory", "attacks", "tags"];

const LIKE_TABELLEN: &[(&str, &[&str])] = &[
    ("plot_hooks", &["description"]),
    ("sessions", &["summary", "decisions", "cliffhanger"]),
    ("factions", &["name", "description", "goals", "secrets"]),
];

fn search_label(table: &str) -> &str {
    match table {
        "characters" => "Charakter",
        "npcs" => "NPC",
        "story_scenes" => "Szene",
        "plot_hooks" => "Plot-Hook",
        "locations" => "Ort",
        "sessions" => "Session",
        "notes" => "Notiz",
        "quests" => "Quest",
        "factions" => "Fraktion",
        "items" => "Gegenstand",
        "enemy_templates" => "Bestiarium",
        other => other,
    }
}

fn escape_fts_query(q: &str) -> String {
    format!("\"{}\"*", q.replace('"', "\"\""))
}

pub fn global_search(
    kampagne: Option<&Connection>,
    bestiary: Option<&BestiaryDb>,
    query: &str,
) -> Vec<SearchResult> {
    let q = query.trim();
    if q.chars().count() < 2 {
        return Vec::new();
    }
    let mut results = Vec::new();
    if let Some(conn) = kampagne {
        durchsuche_kampagne(conn, q, &mut results);
    }
    if let Some(b) = bestiary {
        durchsuche_bestiarium(b.conn(), q, &mut results);
    }
    results.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
    });
    results.truncate(50);
    results
}

fn durchsuche_bestiarium(conn: &Connection, q: &str, results: &mut Vec<SearchResult>) {
    let like = format!("%{q}%");
    let where_clause = BESTIARIUM_SPALTEN
        .iter()
        .map(|c| format!("{c} LIKE ?"))
        .collect::<Vec<_>>()
        .join(" OR ");
    let sql = format!(
        "SELECT id, {} FROM enemy_templates WHERE {where_clause} LIMIT 20",
        BESTIARIUM_SPALTEN.join(", ")
    );
    let Ok(mut stmt) = conn.prepare(&sql) else {
        return;
    };
    let params_vec: Vec<&dyn ToSql> = BESTIARIUM_SPALTEN.iter().map(|_| &like as &dyn ToSql).collect();
    let Ok(mut rows) = stmt.query(params_vec.as_slice()) else {
        return;
    };
    while let Ok(Some(row)) = rows.next() {
        let Ok(id) = row.get::<_, i64>(0) else { continue };
        let vals = lese_spalten(row, BESTIARIUM_SPALTEN, 1);
        let title = first_non_empty(&vals, &["name"]).chars().take(80).collect();
        results.push(SearchResult {
            entity_type: "enemy_templates".to_string(),
            type_label: search_label("enemy_templates").to_string(),
            id,
            title,
            snippet: find_snippet(&vals, BESTIARIUM_SPALTEN, q),
            score: compute_occurrences(&vals, BESTIARIUM_SPALTEN, q),
        });
    }
}

fn durchsuche_kampagne(conn: &Connection, q: &str, results: &mut Vec<SearchResult>) {
    let fts_q = escape_fts_query(q);
    for &(table, cols) in FTS_SPALTEN {
        let fts_table = format!("{table}_fts");
        let sql = format!(
            "SELECT rowid, rank FROM {fts_table} WHERE {fts_table} MATCH ?1 ORDER BY rank LIMIT 20"
        );
        let Ok(mut stmt) = conn.prepare(&sql) else {
            continue;
        };
        let Ok(fts_rows) = stmt.query_map([&fts_q], |row| {
            Ok((row.get::<_, i64>(0)?, row.get::<_, f64>(1)?))
        }) else {
            continue;
        };
        let mut rank_by_id: HashMap<i64, f64> = HashMap::new();
        let mut ids: Vec<i64> = Vec::new();
        for item in fts_rows.flatten() {
            rank_by_id.insert(item.0, item.1);
            ids.push(item.0);
        }
        if ids.is_empty() {
            continue;
        }
        let placeholders = (1..=ids.len())
            .map(|i| format!("?{i}"))
            .collect::<Vec<_>>()
            .join(", ");
        let data_sql = format!(
            "SELECT id, {} FROM {table} WHERE id IN ({placeholders})",
            cols.join(", ")
        );
        let Ok(mut data_stmt) = conn.prepare(&data_sql) else {
            continue;
        };
        let id_vals: Vec<rusqlite::types::Value> =
            ids.iter().map(|&id| rusqlite::types::Value::Integer(id)).collect();
        let refs: Vec<&dyn ToSql> = id_vals.iter().map(|v| v as &dyn ToSql).collect();
        let Ok(mut rows) = data_stmt.query(refs.as_slice()) else {
            continue;
        };
        while let Ok(Some(row)) = rows.next() {
            let Ok(id) = row.get::<_, i64>(0) else { continue };
            let vals = lese_spalten(row, cols, 1);
            let title = first_non_empty(&vals, &["name", "title", "description"])
                .chars()
                .take(80)
                .collect();
            let rank = rank_by_id.get(&id).copied().unwrap_or(-1.0);
            let base_score = -rank;
            results.push(SearchResult {
                entity_type: table.to_string(),
                type_label: search_label(table).to_string(),
                id,
                title,
                snippet: find_snippet(&vals, cols, q),
                score: base_score + compute_occurrences(&vals, cols, q),
            });
        }
    }

    let like = format!("%{q}%");
    for &(table, cols) in LIKE_TABELLEN {
        let where_clause = cols.iter().map(|c| format!("{c} LIKE ?")).collect::<Vec<_>>().join(" OR ");
        let sql = format!(
            "SELECT id, {} FROM {table} WHERE {where_clause} LIMIT 20",
            cols.join(", ")
        );
        let Ok(mut stmt) = conn.prepare(&sql) else {
            continue;
        };
        let params_vec: Vec<&dyn ToSql> = cols.iter().map(|_| &like as &dyn ToSql).collect();
        let Ok(mut rows) = stmt.query(params_vec.as_slice()) else {
            continue;
        };
        while let Ok(Some(row)) = rows.next() {
            let Ok(id) = row.get::<_, i64>(0) else { continue };
            let vals = lese_spalten(row, cols, 1);
            let title = first_non_empty(&vals, &["name", "title", "description"])
                .chars()
                .take(80)
                .collect();
            results.push(SearchResult {
                entity_type: table.to_string(),
                type_label: search_label(table).to_string(),
                id,
                title,
                snippet: find_snippet(&vals, cols, q),
                score: compute_occurrences(&vals, cols, q),
            });
        }
    }
}

fn lese_spalten(row: &rusqlite::Row<'_>, cols: &[&str], offset: usize) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for (i, &col) in cols.iter().enumerate() {
        let raw = row
            .get::<_, Option<String>>(offset + i)
            .ok()
            .flatten()
            .unwrap_or_default();
        let val = if JSON_SPALTEN.contains(&col) {
            lesbarer_json_text(col, &raw)
        } else {
            raw
        };
        map.insert(col.to_string(), val);
    }
    map
}

fn lesbarer_json_text(col: &str, raw: &str) -> String {
    let trimmed = raw.trim();
    if !trimmed.starts_with('{') && !trimmed.starts_with('[') {
        return raw.to_string();
    }
    let Ok(val) = serde_json::from_str::<Value>(trimmed) else {
        return raw.to_string();
    };
    let mut teile = Vec::new();
    match (col, &val) {
        ("skills", Value::Object(map)) => {
            for (k, v) in map {
                match v {
                    Value::Object(inner) => {
                        for (skill, wert) in inner {
                            if let Some(n) = wert.as_i64() {
                                teile.push(format!("{skill} ({n})"));
                            } else {
                                teile.push(skill.clone());
                            }
                        }
                    }
                    Value::Number(n) => teile.push(format!("{k} ({n})")),
                    Value::String(s) if !s.trim().is_empty() => teile.push(format!("{k} ({s})")),
                    _ => teile.push(k.clone()),
                }
            }
        }
        ("attacks", Value::Array(arr)) => {
            for eintrag in arr {
                if let Some(obj) = eintrag.as_object() {
                    let name = obj
                        .get("name")
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim();
                    let schaden = obj
                        .get("damage")
                        .or_else(|| obj.get("formula"))
                        .and_then(Value::as_str)
                        .unwrap_or("")
                        .trim();
                    if !name.is_empty() && !schaden.is_empty() {
                        teile.push(format!("{name} ({schaden})"));
                    } else if !name.is_empty() {
                        teile.push(name.to_string());
                    } else if !schaden.is_empty() {
                        teile.push(schaden.to_string());
                    }
                } else if let Some(s) = eintrag.as_str()
                    && !s.trim().is_empty()
                {
                    teile.push(s.trim().to_string());
                }
            }
        }
        (_, Value::Array(arr)) => {
            for eintrag in arr {
                if let Some(s) = eintrag.as_str()
                    && !s.trim().is_empty()
                {
                    teile.push(s.trim().to_string());
                }
            }
        }
        _ => return raw.to_string(),
    }
    teile.join(", ")
}

fn first_non_empty(vals: &HashMap<String, String>, keys: &[&str]) -> String {
    for &k in keys {
        if let Some(v) = vals.get(k)
            && !v.is_empty() {
                return v.clone();
            }
    }
    String::new()
}

fn compute_occurrences(vals: &HashMap<String, String>, cols: &[&str], q: &str) -> f64 {
    let lower_q = q.to_lowercase();
    if lower_q.is_empty() {
        return 0.0;
    }
    let mut score = 0.0;
    for &col in cols {
        let val = vals.get(col).map(String::as_str).unwrap_or("");
        if val.is_empty() {
            continue;
        }
        let occ = val.to_lowercase().matches(&lower_q).count();
        if occ > 0 {
            let weight = if col == "name" || col == "title" { 3.0 } else { 1.0 };
            score += (occ as f64) * weight;
        }
    }
    score
}

fn find_snippet(vals: &HashMap<String, String>, cols: &[&str], q: &str) -> String {
    let lower_q = q.to_lowercase();
    for &col in cols {
        let val = vals.get(col).map(String::as_str).unwrap_or("");
        if val.is_empty() {
            continue;
        }
        let lower_val = val.to_lowercase();
        if let Some(byte_idx) = lower_val.find(&lower_q) {
            let char_idx = lower_val[..byte_idx].chars().count();
            let q_chars = q.chars().count();
            let chars: Vec<char> = val.chars().collect();
            let start = char_idx.saturating_sub(30);
            let end = (char_idx + q_chars + 50).min(chars.len());
            let prefix = if start > 0 { "…" } else { "" };
            let suffix = if end < chars.len() { "…" } else { "" };
            let body: String = chars[start..end].iter().collect();
            return format!("{prefix}{body}{suffix}");
        }
    }
    String::new()
}
