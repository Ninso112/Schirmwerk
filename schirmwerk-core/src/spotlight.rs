//! Spotlight-Zähler: wie oft stand welcher Spielercharakter heute Abend im
//! Mittelpunkt? Gespeichert in `campaign_meta.spotlight`.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

pub const SPOTLIGHT_META_KEY: &str = "spotlight";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Spotlight {
    pub seit: Option<String>,
    pub zaehler: BTreeMap<i64, u64>,
}

/// Parst gespeichertes Spotlight-JSON robust; ungültige oder negative Zähler werden verworfen.
pub fn lese_spotlight(roh: Option<&str>) -> Spotlight {
    let Some(text) = roh.filter(|s| !s.is_empty()) else {
        return Spotlight::default();
    };
    let Ok(val) = serde_json::from_str::<serde_json::Value>(text) else {
        return Spotlight::default();
    };
    let seit = val.get("seit").and_then(|v| v.as_str()).map(str::to_string);
    let mut zaehler = BTreeMap::new();
    if let Some(obj) = val.get("zaehler").and_then(|v| v.as_object()) {
        for (id_str, n_val) in obj {
            if let Ok(id) = id_str.parse::<i64>()
                && let Some(n) = n_val.as_u64()
                && n > 0
            {
                zaehler.insert(id, n);
            }
        }
    }
    Spotlight { seit, zaehler }
}

pub fn schreibe_spotlight(s: &Spotlight) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "{}".to_string())
}

pub fn zaehle(s: &Spotlight, char_id: i64, jetzt: &str) -> Spotlight {
    let mut zaehler = s.zaehler.clone();
    *zaehler.entry(char_id).or_insert(0) += 1;
    Spotlight {
        seit: s.seit.clone().or_else(|| Some(jetzt.to_string())),
        zaehler,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SpotlightCharakter<'a> {
    pub id: i64,
    pub name: &'a str,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SpotlightZeile {
    pub id: i64,
    pub name: String,
    pub n: u64,
    pub anteil: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub struct SpotlightAuswertung {
    pub zeilen: Vec<SpotlightZeile>,
    pub zu_kurz: Vec<String>,
}

/// Anteile je Charakter, dazu wer zuletzt am wenigsten dran war.
/// Ohne einen einzigen Zähler ist niemand "zu kurz gekommen".
pub fn auswertung(s: &Spotlight, charaktere: &[SpotlightCharakter<'_>]) -> SpotlightAuswertung {
    let counts: Vec<(i64, &str, u64)> = charaktere
        .iter()
        .map(|c| (c.id, c.name, s.zaehler.get(&c.id).copied().unwrap_or(0)))
        .collect();
    let summe: u64 = counts.iter().map(|(_, _, n)| *n).sum();
    let zeilen: Vec<SpotlightZeile> = counts
        .into_iter()
        .map(|(id, name, n)| SpotlightZeile {
            id,
            name: name.to_string(),
            n,
            anteil: if summe > 0 {
                n as f64 / summe as f64
            } else {
                0.0
            },
        })
        .collect();
    if summe == 0 || zeilen.len() < 2 {
        return SpotlightAuswertung {
            zeilen,
            zu_kurz: Vec::new(),
        };
    }
    let min = zeilen.iter().map(|z| z.n).min().unwrap_or(0);
    let zu_kurz = zeilen
        .iter()
        .filter(|z| z.n == min)
        .map(|z| z.name.clone())
        .collect();
    SpotlightAuswertung { zeilen, zu_kurz }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn gruppe() -> [SpotlightCharakter<'static>; 3] {
        [
            SpotlightCharakter {
                id: 1,
                name: "Alrik",
            },
            SpotlightCharakter {
                id: 2,
                name: "Bela",
            },
            SpotlightCharakter {
                id: 3,
                name: "Cato",
            },
        ]
    }

    #[test]
    fn zaehlt_je_charakter_und_merkt_beginn() {
        let mut s = lese_spotlight(None);
        s = zaehle(&s, 1, "2026-09-24T19:00:00Z");
        s = zaehle(&s, 1, "2026-09-24T20:00:00Z");
        s = zaehle(&s, 2, "2026-09-24T21:00:00Z");
        assert_eq!(s.seit.as_deref(), Some("2026-09-24T19:00:00Z"));
        assert_eq!(s.zaehler, BTreeMap::from([(1, 2), (2, 1)]));
        assert_eq!(lese_spotlight(Some(&schreibe_spotlight(&s))), s);
    }

    #[test]
    fn nennt_anteile_und_wer_zu_kurz_kommt() {
        let s = Spotlight {
            seit: None,
            zaehler: BTreeMap::from([(1, 3), (2, 1)]),
        };
        let aw = auswertung(&s, &gruppe());
        let anteile: Vec<f64> = aw.zeilen.iter().map(|z| z.anteil).collect();
        assert_eq!(anteile, vec![0.75, 0.25, 0.0]);
        assert_eq!(aw.zu_kurz, vec!["Cato"]);
    }

    #[test]
    fn beschuldigt_niemanden_ohne_zaehler() {
        let aw = auswertung(&Spotlight::default(), &gruppe());
        assert!(aw.zu_kurz.is_empty());
        assert!(
            lese_spotlight(Some(r#"{"zaehler":{"1":-2,"2":"x"}}"#))
                .zaehler
                .is_empty()
        );
    }
}
