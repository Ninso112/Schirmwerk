//! Persönliche Ziele eines Spielercharakters (`characters.ziele`, JSON):
//! ein Text und ein Fortschritt in Schritten. `geaendert` hält fest, wann
//! sich zuletzt etwas bewegt hat — daraus zählt die App, seit wie vielen
//! Abenden für ein Ziel nichts passiert ist.

use serde::{Deserialize, Serialize};

use crate::zeit::{jetzt_iso_utc, parse_zeit_ms};

const MAX_SCHRITTE: i64 = 10;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersoenlichesZiel {
    pub id: String,
    pub text: String,
    pub schritte: i64,
    pub erreicht: i64,
    pub geaendert: Option<String>,
}

/// Liest persönliche Ziele robust aus JSON (`characters.ziele`).
pub fn lese_ziele_json(roh: &str) -> Vec<PersoenlichesZiel> {
    let Ok(serde_json::Value::Array(arr)) = serde_json::from_str(roh) else {
        return Vec::new();
    };
    arr.into_iter()
        .enumerate()
        .filter_map(|(i, v)| {
            let obj = v.as_object()?;
            let text = obj.get("text")?.as_str()?.trim();
            if text.is_empty() {
                return None;
            }
            let id = obj
                .get("id")
                .and_then(|v| v.as_str())
                .filter(|s| !s.is_empty())
                .map(str::to_string)
                .unwrap_or_else(|| format!("z{i}"));
            let schritte_raw = obj
                .get("schritte")
                .and_then(|v| v.as_f64())
                .filter(|n| n.is_finite())
                .map(|n| n.round() as i64)
                .unwrap_or(3);
            let schritte = if schritte_raw == 0 {
                3
            } else {
                schritte_raw.clamp(1, MAX_SCHRITTE)
            };
            let erreicht_raw = obj
                .get("erreicht")
                .and_then(|v| v.as_f64())
                .filter(|n| n.is_finite())
                .map(|n| n.round() as i64)
                .unwrap_or(0);
            let erreicht = erreicht_raw.clamp(0, schritte);
            let geaendert = obj
                .get("geaendert")
                .and_then(|v| v.as_str())
                .map(str::to_string);
            Some(PersoenlichesZiel {
                id,
                text: text.to_string(),
                schritte,
                erreicht,
                geaendert,
            })
        })
        .collect()
}

pub fn neues_ziel(text: &str, jetzt: Option<&str>) -> PersoenlichesZiel {
    let ts = jetzt.map(str::to_string).unwrap_or_else(jetzt_iso_utc);
    let ms = parse_zeit_ms(&ts).unwrap_or(0);
    let suffix: u32 = rand::random_range(1000..9999);
    PersoenlichesZiel {
        id: format!("z{ms}{suffix}"),
        text: text.trim().to_string(),
        schritte: 3,
        erreicht: 0,
        geaendert: Some(ts),
    }
}

/// Fortschritt um `delta` Schritte, geklemmt; zählt als Bewegung.
pub fn schritt(ziel: &PersoenlichesZiel, delta: i64, jetzt: Option<&str>) -> PersoenlichesZiel {
    let ts = jetzt.map(str::to_string).unwrap_or_else(jetzt_iso_utc);
    PersoenlichesZiel {
        id: ziel.id.clone(),
        text: ziel.text.clone(),
        schritte: ziel.schritte,
        erreicht: (ziel.erreicht + delta).clamp(0, ziel.schritte),
        geaendert: Some(ts),
    }
}

pub fn ist_erreicht(ziel: &PersoenlichesZiel) -> bool {
    ziel.erreicht >= ziel.schritte
}

/// Sitzungen, die nach der letzten Bewegung des Ziels angelegt wurden.
pub fn abende_seit(ziel: &PersoenlichesZiel, session_created_ats: &[&str]) -> usize {
    let seit = ziel.geaendert.as_deref().and_then(parse_zeit_ms);
    session_created_ats
        .iter()
        .filter(|&&created_at| match seit {
            None => true,
            Some(s) => parse_zeit_ms(created_at).is_some_and(|t| t > s),
        })
        .count()
}

#[derive(Debug, Clone)]
pub struct ZielCharakter<'a> {
    pub name: &'a str,
    pub is_player_character: bool,
    pub ziele: &'a [PersoenlichesZiel],
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct StagnierendesZiel {
    pub name: String,
    pub ziel: PersoenlichesZiel,
    pub abende: usize,
}

/// Offene Ziele, für die seit mindestens `ab` Abenden nichts passiert ist.
pub fn stagnierende_ziele(
    charaktere: &[ZielCharakter<'_>],
    session_created_ats: &[&str],
    ab: usize,
) -> Vec<StagnierendesZiel> {
    let mut treffer = Vec::new();
    for c in charaktere {
        if !c.is_player_character {
            continue;
        }
        for ziel in c.ziele {
            if ist_erreicht(ziel) {
                continue;
            }
            let abende = abende_seit(ziel, session_created_ats);
            if abende >= ab {
                treffer.push(StagnierendesZiel {
                    name: c.name.to_string(),
                    ziel: ziel.clone(),
                    abende,
                });
            }
        }
    }
    treffer.sort_by_key(|a| std::cmp::Reverse(a.abende));
    treffer
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liest_robust_und_klemmt_fortschritt() {
        assert!(lese_ziele_json("kaputt").is_empty());
        let ziele =
            lese_ziele_json(r#"[{"text":" Rache ","schritte":99,"erreicht":-2},{"text":""}]"#);
        assert_eq!(ziele.len(), 1);
        assert_eq!(ziele[0].text, "Rache");
        assert_eq!(ziele[0].schritte, 10);
        assert_eq!(ziele[0].erreicht, 0);
    }

    #[test]
    fn zaehlt_schritte_und_erkennt_erreichen() {
        let mut z = neues_ziel("Den Vater finden", Some("2026-09-01T00:00:00.000Z"));
        for _ in 0..4 {
            z = schritt(&z, 1, Some("2026-09-02T00:00:00.000Z"));
        }
        assert_eq!(z.erreicht, 3);
        assert!(ist_erreicht(&z));
    }

    #[test]
    fn findet_stagnierende_ziele() {
        let sitzungen = [
            "2026-09-15 20:00:00",
            "2026-09-08 20:00:00",
            "2026-09-01 20:00:00",
        ];
        let alt = neues_ziel("Rache", Some("2026-08-30T00:00:00.000Z"));
        let frisch = neues_ziel("Schwimmen lernen", Some("2026-09-10T00:00:00.000Z"));
        assert_eq!(abende_seit(&alt, &sitzungen), 3);
        assert_eq!(abende_seit(&frisch, &sitzungen), 1);

        let chars = [
            ZielCharakter {
                name: "Alrik",
                is_player_character: true,
                ziele: &[alt.clone(), frisch],
            },
            ZielCharakter {
                name: "NSC",
                is_player_character: false,
                ziele: &[alt],
            },
        ];
        let stag = stagnierende_ziele(&chars, &sitzungen, 3);
        let texte: Vec<&str> = stag.iter().map(|s| s.ziel.text.as_str()).collect();
        assert_eq!(texte, vec!["Rache"]);
    }
}
