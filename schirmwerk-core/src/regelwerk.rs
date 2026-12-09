//! Regeln aus dem HTBAH-Grundregelwerk (Charaktererschaffung,
//! Geistesblitzpunkte, Lebenspunkte).

use std::collections::{BTreeMap, HashSet};

use serde::{Deserialize, Serialize};

use crate::constants::Begabung;

pub const START_PUNKTE: i64 = 400;
pub const MAX_FAEHIGKEIT: i64 = 100;
pub const START_LP: i64 = 100;
/// Unter diesem Wert wird ein Charakter bewusstlos.
pub const BEWUSSTLOS_UNTER: i64 = 10;
/// Wer auf einen Schlag MEHR als so viele LP verliert, wird bewusstlos.
pub const SCHWER_VERWUNDET_UEBER: i64 = 60;

pub type SkillKategorien = BTreeMap<String, BTreeMap<String, i64>>;
pub type BegabungWerte = BTreeMap<String, i64>;

/// "Kaufmännisch runden": `.5` immer aufrunden.
pub fn kaufmaennisch(x: f64) -> i64 {
    (x + 0.5).floor() as i64
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum VorNachteilArt {
    Vorteil,
    Nachteil,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VorNachteil {
    pub art: VorNachteilArt,
    pub text: String,
    pub punkte: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FaehigkeitEntwurf {
    pub name: String,
    pub punkte: i64,
    #[serde(default)]
    pub ohne_bonus: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CharakterEntwurf {
    #[serde(default)]
    pub faehigkeiten: BTreeMap<Begabung, Vec<FaehigkeitEntwurf>>,
    #[serde(default)]
    pub vor_nachteile: Vec<VorNachteil>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CharakterBerechnung {
    pub begabungen: BegabungWerte,
    pub geistesblitz: BegabungWerte,
    pub skills: SkillKategorien,
    pub budget: i64,
    pub ausgegeben: i64,
    pub rest: i64,
    /// Schlüssel für die Oberfläche: `"budget"`, `"ueber100:<Name>"`, `"doppelt:<Name>"`.
    pub fehler: Vec<String>,
}

/// Charaktererschaffung nach HTBAH-Regelwerk.
pub fn berechne_charakter(entwurf: &CharakterEntwurf) -> CharakterBerechnung {
    let mut fehler = Vec::new();

    let vorteile: i64 = entwurf
        .vor_nachteile
        .iter()
        .filter(|v| v.art == VorNachteilArt::Vorteil)
        .map(|v| v.punkte.max(0))
        .sum();
    let nachteile: i64 = entwurf
        .vor_nachteile
        .iter()
        .filter(|v| v.art == VorNachteilArt::Nachteil)
        .map(|v| v.punkte.max(0))
        .sum();
    let budget = START_PUNKTE - vorteile + nachteile;

    let mut begabungen = BTreeMap::new();
    let mut geistesblitz = BTreeMap::new();
    let mut skills = BTreeMap::new();
    let mut gesehen = HashSet::new();
    let mut ausgegeben = 0;

    for begabung in Begabung::ALLE {
        let liste: Vec<&FaehigkeitEntwurf> = entwurf
            .faehigkeiten
            .get(&begabung)
            .map(Vec::as_slice)
            .unwrap_or(&[])
            .iter()
            .filter(|f| !f.name.trim().is_empty())
            .collect();

        let summe: i64 = liste.iter().map(|f| f.punkte.max(0)).sum();
        ausgegeben += summe;

        let begabung_wert = kaufmaennisch(summe as f64 / 10.0);
        let gb_wert = kaufmaennisch(begabung_wert as f64 / 10.0);
        begabungen.insert(begabung.as_str().to_string(), begabung_wert);
        geistesblitz.insert(begabung.as_str().to_string(), gb_wert);

        let mut kat_skills = BTreeMap::new();
        for f in liste {
            let name = f.name.trim().to_string();
            let lower = name.to_lowercase();
            if !gesehen.insert(lower) {
                fehler.push(format!("doppelt:{name}"));
            }
            let bonus = if f.ohne_bonus { 0 } else { begabung_wert };
            let wert = f.punkte.max(0) + bonus;
            if wert > MAX_FAEHIGKEIT {
                fehler.push(format!("ueber100:{name}"));
            }
            kat_skills.insert(name, wert);
        }
        skills.insert(begabung.as_str().to_string(), kat_skills);
    }

    if ausgegeben > budget {
        fehler.push("budget".to_string());
    }

    CharakterBerechnung {
        begabungen,
        geistesblitz,
        skills,
        budget,
        ausgegeben,
        rest: budget - ausgegeben,
        fehler,
    }
}

/// Geistesblitzpunkte je Begabung aus den Begabungswerten.
pub fn geistesblitz_max(begabungen: &BegabungWerte) -> BegabungWerte {
    Begabung::ALLE
        .into_iter()
        .map(|b| {
            let wert = begabungen.get(b.as_str()).copied().unwrap_or(0);
            (b.as_str().to_string(), kaufmaennisch(wert as f64 / 10.0))
        })
        .collect()
}

/// Noch verfügbare Geistesblitzpunkte je Begabung.
pub fn geistesblitz_rest(begabungen: &BegabungWerte, verbraucht: &BegabungWerte) -> BegabungWerte {
    let max = geistesblitz_max(begabungen);
    Begabung::ALLE
        .into_iter()
        .map(|b| {
            let key = b.as_str();
            let max_wert = max.get(key).copied().unwrap_or(0);
            let genutzt = verbraucht.get(key).copied().unwrap_or(0);
            (key.to_string(), (max_wert - genutzt).max(0))
        })
        .collect()
}

/// In welcher Begabung ein Skill steht (Schreibweise egal), sonst `None`.
pub fn begabung_von(skills: &SkillKategorien, name: &str) -> Option<Begabung> {
    let gesucht = name.trim().to_lowercase();
    if gesucht.is_empty() {
        return None;
    }
    for begabung in Begabung::ALLE {
        if let Some(kat) = skills.get(begabung.as_str())
            && kat.keys().any(|k| k.trim().to_lowercase() == gesucht)
        {
            return Some(begabung);
        }
    }
    None
}

/// Begabung einer Probe: die des Skills, oder die Begabung selbst, wenn auf
/// sie gewürfelt wird (`"Handeln"`). Für Geistesblitzpunkte und Patzerfolgen.
pub fn begabung_der_probe(skills: &SkillKategorien, name: &str) -> Option<Begabung> {
    begabung_von(skills, name).or_else(|| Begabung::parse(name))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BewusstlosGrund {
    Schwer,
    Unter10,
}

/// Folgen eines Treffers für einen Spielercharakter: bewusstlos, wenn er
/// mehr als 60 LP auf einmal verliert oder unter 10 fällt (bei <= 0 ist er
/// tot — das zeigt der Tracker ohnehin).
pub fn bewusstlos_durch(vorher: i64, nachher: i64) -> Option<BewusstlosGrund> {
    if nachher <= 0 {
        return None;
    }
    if vorher - nachher > SCHWER_VERWUNDET_UEBER {
        return Some(BewusstlosGrund::Schwer);
    }
    if nachher < BEWUSSTLOS_UNTER && vorher >= BEWUSSTLOS_UNTER {
        return Some(BewusstlosGrund::Unter10);
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn f(name: &str, punkte: i64) -> FaehigkeitEntwurf {
        FaehigkeitEntwurf {
            name: name.to_string(),
            punkte,
            ohne_bonus: false,
        }
    }

    fn howky() -> CharakterEntwurf {
        let mut faehigkeiten = BTreeMap::new();
        faehigkeiten.insert(
            Begabung::Handeln,
            vec![f("Fußball spielen", 40), f("Beweglichkeit", 30)],
        );
        faehigkeiten.insert(
            Begabung::Wissen,
            vec![
                f("Pen-and-Paper-Konzeption", 75),
                f("Verrückte Hintergrundgeschichten", 40),
                f("Medienmarketing", 55),
            ],
        );
        faehigkeiten.insert(
            Begabung::Soziales,
            vec![
                f("Schauspielern", 68),
                f("Wikis illustrieren", 40),
                f("Interaktion mit Bohnen", 52),
            ],
        );
        CharakterEntwurf {
            faehigkeiten,
            vor_nachteile: Vec::new(),
        }
    }

    #[test]
    fn rechnet_howky_genau_wie_das_regelwerk() {
        let c = berechne_charakter(&howky());
        assert_eq!(c.begabungen["Wissen"], 17);
        assert_eq!(c.begabungen["Soziales"], 16);
        assert_eq!(c.begabungen["Handeln"], 7);

        assert_eq!(c.geistesblitz["Wissen"], 2);
        assert_eq!(c.geistesblitz["Soziales"], 2);
        assert_eq!(c.geistesblitz["Handeln"], 1);

        assert_eq!(c.skills["Handeln"]["Fußball spielen"], 47);
        assert_eq!(c.skills["Handeln"]["Beweglichkeit"], 37);
        // Das Regelwerk druckt "Medienmarketing: 55 + 17 = 67" — ein Rechenfehler
        // im Beispiel; richtig ist 72. Alle übrigen Werte stimmen mit dem Buch.
        assert_eq!(c.skills["Wissen"]["Pen-and-Paper-Konzeption"], 92);
        assert_eq!(c.skills["Wissen"]["Verrückte Hintergrundgeschichten"], 57);
        assert_eq!(c.skills["Wissen"]["Medienmarketing"], 72);
        assert_eq!(c.skills["Soziales"]["Schauspielern"], 84);
        assert_eq!(c.skills["Soziales"]["Wikis illustrieren"], 56);
        assert_eq!(c.skills["Soziales"]["Interaktion mit Bohnen"], 68);

        assert_eq!(c.budget, 400);
        assert_eq!(c.ausgegeben, 400);
        assert_eq!(c.rest, 0);
        assert!(c.fehler.is_empty());
    }

    #[test]
    fn rundet_kaufmaennisch() {
        assert_eq!(kaufmaennisch(1.5), 2);
        assert_eq!(kaufmaennisch(1.2), 1);
        // Begabungswert 15 → 2 Geistesblitzpunkte, 12 → 1 (Beispiel aus dem Regelwerk).
        let beg = BTreeMap::from([
            ("Wissen".to_string(), 15),
            ("Soziales".to_string(), 12),
            ("Handeln".to_string(), 0),
        ]);
        let gb = geistesblitz_max(&beg);
        assert_eq!(gb["Wissen"], 2);
        assert_eq!(gb["Soziales"], 1);
        assert_eq!(gb["Handeln"], 0);
    }

    #[test]
    fn verrechnet_vor_und_nachteile_und_meldet_verstoesse() {
        let mut faehigkeiten = BTreeMap::new();
        faehigkeiten.insert(
            Begabung::Handeln,
            vec![f("Klettern", 95), f("klettern", 10)],
        );
        let c = berechne_charakter(&CharakterEntwurf {
            faehigkeiten,
            vor_nachteile: vec![
                VorNachteil {
                    art: VorNachteilArt::Vorteil,
                    text: "Adelig".to_string(),
                    punkte: 30,
                },
                VorNachteil {
                    art: VorNachteilArt::Nachteil,
                    text: "Spinnenphobie".to_string(),
                    punkte: 10,
                },
            ],
        });
        assert_eq!(c.budget, 380);
        // 105 Punkte → Begabung 11 (10,5 aufgerundet) → Klettern 95 + 11 = 106.
        assert_eq!(c.fehler, vec!["ueber100:Klettern", "doppelt:klettern"]);

        let mut zu_teuer = BTreeMap::new();
        zu_teuer.insert(Begabung::Handeln, vec![f("A", 401)]);
        let c2 = berechne_charakter(&CharakterEntwurf {
            faehigkeiten: zu_teuer,
            vor_nachteile: Vec::new(),
        });
        assert!(c2.fehler.contains(&"budget".to_string()));
    }

    #[test]
    fn laesst_bonus_weg_wenn_ohne_bonus_gesetzt() {
        let mut faehigkeiten = BTreeMap::new();
        faehigkeiten.insert(
            Begabung::Handeln,
            vec![
                FaehigkeitEntwurf {
                    name: "A".to_string(),
                    punkte: 50,
                    ohne_bonus: true,
                },
                f("B", 50),
            ],
        );
        let c = berechne_charakter(&CharakterEntwurf {
            faehigkeiten,
            vor_nachteile: Vec::new(),
        });
        assert_eq!(c.skills["Handeln"]["A"], 50);
        assert_eq!(c.skills["Handeln"]["B"], 60);
    }

    #[test]
    fn zieht_verbrauchte_geistesblitze_ab() {
        let beg = BTreeMap::from([
            ("Wissen".to_string(), 17),
            ("Soziales".to_string(), 16),
            ("Handeln".to_string(), 7),
        ]);
        let verbraucht = BTreeMap::from([("Wissen".to_string(), 1), ("Handeln".to_string(), 3)]);
        let rest = geistesblitz_rest(&beg, &verbraucht);
        assert_eq!(rest["Wissen"], 1);
        assert_eq!(rest["Soziales"], 2);
        assert_eq!(rest["Handeln"], 0);
    }

    #[test]
    fn findet_begabung_eines_skills() {
        let skills = BTreeMap::from([(
            "Wissen".to_string(),
            BTreeMap::from([("Recherche".to_string(), 75)]),
        )]);
        assert_eq!(begabung_von(&skills, "recherche"), Some(Begabung::Wissen));
        assert_eq!(begabung_von(&BTreeMap::new(), "x"), None);
        assert_eq!(
            begabung_der_probe(&skills, "Handeln"),
            Some(Begabung::Handeln)
        );
    }

    #[test]
    fn erkennt_bewusstlosigkeit_nach_regelwerk() {
        assert_eq!(bewusstlos_durch(100, 39), Some(BewusstlosGrund::Schwer));
        assert_eq!(bewusstlos_durch(100, 40), None);
        assert_eq!(bewusstlos_durch(15, 8), Some(BewusstlosGrund::Unter10));
        assert_eq!(bewusstlos_durch(8, 5), None);
        assert_eq!(bewusstlos_durch(50, 0), None);
    }
}
