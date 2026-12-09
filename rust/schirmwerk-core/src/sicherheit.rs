//! Sicherheitswerkzeuge am Tisch: Lines (kommt nie vor), Veils (passiert
//! nur ausgeblendet) und die X-Karte. Gespeichert in `campaign_meta.safety`.

use serde::{Deserialize, Serialize};

pub const SICHERHEIT_META_KEY: &str = "safety";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sicherheit {
    pub lines: String,
    pub veils: String,
    #[serde(rename = "xKarte")]
    pub x_karte: bool,
}

pub fn lese_sicherheit(roh: Option<&str>) -> Sicherheit {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return Sicherheit::default();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(text) else {
        return Sicherheit::default();
    };
    Sicherheit {
        lines: val
            .get("lines")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        veils: val
            .get("veils")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string(),
        x_karte: val.get("xKarte").and_then(|v| v.as_bool()).unwrap_or(false),
    }
}

pub fn schreibe_sicherheit(s: &Sicherheit) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "{}".to_string())
}

/// Nicht-leere Zeilen eines Freitextfelds.
pub fn zeilen(text: &str) -> Vec<String> {
    text.lines()
        .map(str::trim)
        .filter(|z| !z.is_empty())
        .map(str::to_string)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liest_unlesbares_als_leer_und_x_karte_aus() {
        assert_eq!(lese_sicherheit(Some("kaputt")), Sicherheit::default());
        assert_eq!(
            lese_sicherheit(Some(r#"{"lines":"Spinnen","xKarte":true}"#)),
            Sicherheit {
                lines: "Spinnen".to_string(),
                veils: String::new(),
                x_karte: true,
            }
        );
    }

    #[test]
    fn zerlegt_freitext_in_zeilen() {
        assert_eq!(zeilen(" Folter \n\n Spinnen "), vec!["Folter", "Spinnen"]);
    }
}
