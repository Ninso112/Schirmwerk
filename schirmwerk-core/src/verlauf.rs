//! Verlauf eines Eintrags aus dem Changelog: welche Felder sich wann wie
//! geändert haben.

use std::collections::BTreeMap;

fn ist_uninteressant(feld: &str) -> bool {
    matches!(feld, "id" | "created_at" | "updated_at" | "sort_order")
}

/// Macht einen JSON-Wert für die Verlaufsanzeige lesbar und kürzt auf `max` Zeichen.
pub fn anzeige_wert(wert: Option<&serde_json::Value>, max: usize) -> String {
    let Some(w) = wert else {
        return "—".to_string();
    };
    let text = match w {
        serde_json::Value::Null => return "—".to_string(),
        serde_json::Value::String(s) => {
            if s.is_empty() {
                return "—".to_string();
            }
            let trimmed = s.trim();
            if (trimmed.starts_with('[') || trimmed.starts_with('{'))
                && let Ok(parsed) = serde_json::from_str::<serde_json::Value>(trimmed)
            {
                serde_json::to_string(&parsed).unwrap_or_else(|_| s.clone())
            } else {
                s.clone()
            }
        }
        other => other.to_string(),
    };
    let count = text.chars().count();
    if count > max {
        let kurz: String = text.chars().take(max.saturating_sub(1)).collect();
        format!("{kurz}…")
    } else {
        text
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct FeldAenderung {
    pub feld: String,
    pub alt: String,
    pub neu: String,
}

/// Liefert alle geänderten Felder eines `update`-Eintrags.
pub fn feld_aenderungen(
    action: &str,
    old_value: Option<&str>,
    new_value: Option<&str>,
) -> Vec<FeldAenderung> {
    if action != "update" {
        return Vec::new();
    }
    let parse = |roh: Option<&str>| -> BTreeMap<String, serde_json::Value> {
        roh.and_then(|s| serde_json::from_str::<serde_json::Value>(s).ok())
            .and_then(|v| v.as_object().cloned())
            .map(|m| m.into_iter().collect())
            .unwrap_or_default()
    };
    let alt = parse(old_value);
    let neu = parse(new_value);

    neu.iter()
        .filter(|(feld, _)| !ist_uninteressant(feld))
        .filter_map(|(feld, neu_val)| {
            let alt_s = anzeige_wert(alt.get(feld), 140);
            let neu_s = anzeige_wert(Some(neu_val), 140);
            if alt_s == neu_s {
                None
            } else {
                Some(FeldAenderung {
                    feld: feld.clone(),
                    alt: alt_s,
                    neu: neu_s,
                })
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn berechnet_nur_echte_feldaenderungen_bei_update() {
        assert!(feld_aenderungen("create", None, Some(r#"{"name":"A"}"#)).is_empty());
        let diff = feld_aenderungen(
            "update",
            Some(r#"{"name":"Alrik","hp_current":20,"updated_at":"1"}"#),
            Some(r#"{"name":"Alrik","hp_current":12,"updated_at":"2"}"#),
        );
        assert_eq!(
            diff,
            vec![FeldAenderung {
                feld: "hp_current".to_string(),
                alt: "20".to_string(),
                neu: "12".to_string(),
            }]
        );
    }
}
