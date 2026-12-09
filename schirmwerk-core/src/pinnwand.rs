//! Pinnwand: angeheftete Einträge der Kampagne, gespeichert in `campaign_meta.pinboard`.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

pub const PINNWAND_META_KEY: &str = "pinboard";
pub const MAX_PINS: usize = 30;

pub const PIN_TYPEN: &[&str] = &[
    "characters",
    "npcs",
    "locations",
    "story_scenes",
    "quests",
    "factions",
    "items",
    "notes",
    "random_tables",
    "handouts",
    "clues",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Pin {
    #[serde(rename = "type")]
    pub typ: String,
    pub id: i64,
}

pub fn lese_pins(roh: Option<&str>) -> Vec<Pin> {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return Vec::new();
    };
    let Ok(serde_json::Value::Array(arr)) = serde_json::from_str(text) else {
        return Vec::new();
    };
    let mut gesehen = HashSet::new();
    arr.into_iter()
        .filter_map(|v| {
            let obj = v.as_object()?;
            let typ = obj.get("type")?.as_str()?;
            if !PIN_TYPEN.contains(&typ) {
                return None;
            }
            let id = obj.get("id")?.as_i64()?;
            if !gesehen.insert((typ.to_string(), id)) {
                return None;
            }
            Some(Pin {
                typ: typ.to_string(),
                id,
            })
        })
        .take(MAX_PINS)
        .collect()
}

pub fn schreibe_pins(pins: &[Pin]) -> String {
    serde_json::to_string(pins).unwrap_or_else(|_| "[]".to_string())
}

pub fn ist_angeheftet(pins: &[Pin], typ: &str, id: i64) -> bool {
    pins.iter().any(|p| p.typ == typ && p.id == id)
}

/// Heftet an oder ab; Neues kommt nach oben.
pub fn umschalten(pins: &[Pin], typ: &str, id: i64) -> Vec<Pin> {
    if ist_angeheftet(pins, typ, id) {
        pins.iter()
            .filter(|p| !(p.typ == typ && p.id == id))
            .cloned()
            .collect()
    } else {
        let mut neu = vec![Pin {
            typ: typ.to_string(),
            id,
        }];
        neu.extend(pins.iter().cloned());
        neu.truncate(MAX_PINS);
        neu
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn schaltet_pins_um_und_filtert_unbekanntes() {
        let pins = lese_pins(Some(
            r#"[{"type":"npcs","id":1},{"type":"npcs","id":1},{"type":"bogus","id":2}]"#,
        ));
        assert_eq!(pins.len(), 1);
        let neu = umschalten(&pins, "locations", 5);
        assert_eq!(neu[0].typ, "locations");
        let ab = umschalten(&neu, "npcs", 1);
        assert_eq!(ab.len(), 1);
    }
}
