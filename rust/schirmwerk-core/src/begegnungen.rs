//! Begegnungstabellen je Ort: welche Gegner-Vorlagen (Bestiarium) hier wie
//! häufig auftauchen, wahlweise nur bei Tag oder Nacht.

use serde::{Deserialize, Serialize};

use crate::dice::roll_formula;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BegegnungZeit {
    #[default]
    Immer,
    Tag,
    Nacht,
}

impl BegegnungZeit {
    pub fn from_str_lossy(s: &str) -> Self {
        match s {
            "tag" => BegegnungZeit::Tag,
            "nacht" => BegegnungZeit::Nacht,
            _ => BegegnungZeit::Immer,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tageszeit {
    Tag,
    Nacht,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Begegnung {
    pub template_id: i64,
    pub anzahl: String,
    pub gewicht: i64,
    pub zeit: BegegnungZeit,
}

// Tag im Sinne der Begegnungen: 06:00 bis vor 20:00 Spielwelt-Zeit.
const TAG_VON: i64 = 6 * 60;
const TAG_BIS: i64 = 20 * 60;

/// Liest Begegnungen robust aus JSON (`location.encounters`). Ungültige Zeilen
/// (fehlende ganzzahlige `template_id`) werden verworfen, Gewicht mindestens 1.
pub fn lese_begegnungen_json(roh: &str) -> Vec<Begegnung> {
    let Ok(serde_json::Value::Array(arr)) = serde_json::from_str(roh) else {
        return Vec::new();
    };
    arr.into_iter()
        .filter_map(|item| {
            let obj = item.as_object()?;
            let template_id = obj.get("template_id")?.as_i64()?;
            let anzahl = match obj.get("anzahl") {
                Some(serde_json::Value::String(s)) => {
                    let t = s.trim();
                    if t.is_empty() {
                        "1".to_string()
                    } else {
                        t.to_string()
                    }
                }
                Some(serde_json::Value::Number(n)) => n.to_string(),
                _ => "1".to_string(),
            };
            let gewicht_raw = obj
                .get("gewicht")
                .and_then(|v| v.as_f64())
                .filter(|g| g.is_finite())
                .map(|g| g.round() as i64)
                .unwrap_or(1);
            let gewicht = gewicht_raw.max(1);
            let zeit = obj
                .get("zeit")
                .and_then(|v| v.as_str())
                .map(BegegnungZeit::from_str_lossy)
                .unwrap_or(BegegnungZeit::Immer);
            Some(Begegnung {
                template_id,
                anzahl,
                gewicht,
                zeit,
            })
        })
        .collect()
}

/// Tag oder Nacht zur Spielwelt-Zeit; ohne Kalender `None` (dann gilt alles).
pub fn tageszeit_von(minuten: Option<i64>) -> Option<Tageszeit> {
    let m = minuten?;
    let im_tag = m.rem_euclid(24 * 60);
    if (TAG_VON..TAG_BIS).contains(&im_tag) {
        Some(Tageszeit::Tag)
    } else {
        Some(Tageszeit::Nacht)
    }
}

/// Zieht gewichtet eine Begegnung, die zur Tageszeit passt.
/// `zufall` liefert eine Zahl in `[0.0, 1.0)`.
pub fn waehle_begegnung_mit(
    begegnungen: &[Begegnung],
    minuten: Option<i64>,
    zufall: impl FnOnce() -> f64,
) -> Option<&Begegnung> {
    let zeit = tageszeit_von(minuten);
    let passend: Vec<&Begegnung> = begegnungen
        .iter()
        .filter(|b| {
            matches!(
                (b.zeit, zeit),
                (BegegnungZeit::Immer, _)
                    | (_, None)
                    | (BegegnungZeit::Tag, Some(Tageszeit::Tag))
                    | (BegegnungZeit::Nacht, Some(Tageszeit::Nacht))
            )
        })
        .collect();
    let summe: i64 = passend.iter().map(|b| b.gewicht).sum();
    if summe <= 0 {
        return None;
    }
    let mut rest = zufall().clamp(0.0, 0.999_999_999) * (summe as f64);
    for b in &passend {
        rest -= b.gewicht as f64;
        if rest < 0.0 {
            return Some(b);
        }
    }
    passend.last().copied()
}

pub fn waehle_begegnung(begegnungen: &[Begegnung], minuten: Option<i64>) -> Option<&Begegnung> {
    waehle_begegnung_mit(begegnungen, minuten, rand::random::<f64>)
}

/// `"1W4+1"` wird gewürfelt, `"3"` genommen; höchstens 20, mindestens 1.
pub fn wuerfle_anzahl(anzahl: &str) -> i64 {
    let text = anzahl.trim();
    let n = if let Ok(zahl) = text.parse::<f64>()
        && zahl.is_finite()
    {
        zahl.round() as i64
    } else {
        roll_formula(text).map(|r| r.total).unwrap_or(1)
    };
    n.clamp(1, 20)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_liste() -> Vec<Begegnung> {
        lese_begegnungen_json(
            r#"[
                {"template_id": 1, "anzahl": "1W4", "gewicht": 3, "zeit": "immer"},
                {"template_id": 2, "anzahl": 2, "gewicht": 1, "zeit": "nacht"},
                {"template_id": "x"},
                {"template_id": 3, "gewicht": -5, "zeit": "quatsch"}
            ]"#,
        )
    }

    #[test]
    fn liest_nur_brauchbare_zeilen() {
        assert_eq!(
            test_liste(),
            vec![
                Begegnung {
                    template_id: 1,
                    anzahl: "1W4".to_string(),
                    gewicht: 3,
                    zeit: BegegnungZeit::Immer,
                },
                Begegnung {
                    template_id: 2,
                    anzahl: "2".to_string(),
                    gewicht: 1,
                    zeit: BegegnungZeit::Nacht,
                },
                Begegnung {
                    template_id: 3,
                    anzahl: "1".to_string(),
                    gewicht: 1,
                    zeit: BegegnungZeit::Immer,
                },
            ]
        );
    }

    #[test]
    fn kennt_tag_und_nacht() {
        assert_eq!(tageszeit_von(Some(8 * 60)), Some(Tageszeit::Tag));
        assert_eq!(tageszeit_von(Some(1440 + 22 * 60)), Some(Tageszeit::Nacht));
        assert_eq!(tageszeit_von(None), None);
    }

    #[test]
    fn zieht_gewichtet_und_laesst_nachtbegegnungen_am_tag_weg() {
        let liste = test_liste();
        assert_eq!(
            waehle_begegnung_mit(&liste, Some(600), || 0.0)
                .unwrap()
                .template_id,
            1
        );
        assert_eq!(
            waehle_begegnung_mit(&liste, Some(600), || 0.99)
                .unwrap()
                .template_id,
            3
        );
        assert_eq!(
            waehle_begegnung_mit(&liste, Some(23 * 60), || 0.7)
                .unwrap()
                .template_id,
            2
        );
        assert_eq!(waehle_begegnung(&[], Some(600)), None);
    }

    #[test]
    fn wuerfelt_anzahl_und_begrenzt_sie() {
        for _ in 0..50 {
            assert!(wuerfle_anzahl("1W4") >= 1);
        }
        assert_eq!(wuerfle_anzahl("3"), 3);
        assert_eq!(wuerfle_anzahl("99"), 20);
        assert_eq!(wuerfle_anzahl("Unsinn"), 1);
    }
}
