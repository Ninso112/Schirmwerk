//! Steigerung nach dem Abend: welche Skills hat jeder Charakter seit dem
//! letzten Sitzungsprotokoll geprobt? Das Grundregelwerk kennt keine
//! Steigerungsregel — hier wird aufbereitet und beim Übernehmen auf `MAX_SKILL` gedeckelt.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::dice::finde_skill_wert;
use crate::regelwerk::SkillKategorien;

pub const MAX_SKILL: i64 = 100;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WurfProtokoll<'a> {
    pub character_name: &'a str,
    pub skill_name: &'a str,
    pub outcome: &'a str,
    pub timestamp: &'a str,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SteigerungsCharakter<'a> {
    pub id: i64,
    pub name: &'a str,
    pub skills: &'a SkillKategorien,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SkillStatistik {
    pub skill: String,
    pub wert: Option<i64>,
    pub proben: usize,
    pub erfolge: usize,
    pub kritisch: usize,
    pub patzer: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CharakterSteigerung {
    pub id: i64,
    pub name: String,
    pub skills: Vec<SkillStatistik>,
}

/// Fasst geprobte Skills je Charakter seit `seit` zusammen.
pub fn steigerungs_kandidaten(
    wuerfe: &[WurfProtokoll<'_>],
    charaktere: &[SteigerungsCharakter<'_>],
    seit: Option<&str>,
) -> Vec<CharakterSteigerung> {
    let mut ergebnis = Vec::new();
    for c in charaktere {
        let mut je_skill: BTreeMap<String, SkillStatistik> = BTreeMap::new();
        for w in wuerfe {
            let trimmed_skill = w.skill_name.trim();
            if w.character_name != c.name || trimmed_skill.is_empty() {
                continue;
            }
            if let Some(grenze) = seit
                && w.timestamp <= grenze
            {
                continue;
            }
            let schluessel = trimmed_skill.to_lowercase();
            let s = je_skill
                .entry(schluessel)
                .or_insert_with(|| SkillStatistik {
                    skill: trimmed_skill.to_string(),
                    wert: None,
                    proben: 0,
                    erfolge: 0,
                    kritisch: 0,
                    patzer: 0,
                });
            s.proben += 1;
            if w.outcome.starts_with("Kritischer Erfolg") {
                s.kritisch += 1;
                s.erfolge += 1;
            } else if w.outcome.starts_with("Kritischer Misserfolg") {
                s.patzer += 1;
            } else if w.outcome.starts_with("Erfolg") {
                // `starts_with`: ein Geistesblitz-Neuwurf steht als
                // "Erfolg (Geistesblitz)" im Protokoll und zählt sonst nicht mit.
                s.erfolge += 1;
            }
        }
        if je_skill.is_empty() {
            continue;
        }
        let mut skills: Vec<SkillStatistik> = je_skill
            .into_values()
            .map(|mut s| {
                s.wert = finde_skill_wert(c.skills, &s.skill);
                s
            })
            .collect();
        skills.sort_by(|a, b| {
            b.proben
                .cmp(&a.proben)
                .then_with(|| a.skill.to_lowercase().cmp(&b.skill.to_lowercase()))
        });
        ergebnis.push(CharakterSteigerung {
            id: c.id,
            name: c.name.to_string(),
            skills,
        });
    }
    ergebnis
}

/// Erhöht einen Skill in seiner bisherigen Kategorie (Schreibweise bleibt),
/// gedeckelt auf `MAX_SKILL`. Unbekannte Skills bleiben unberührt.
pub fn steigere_skill(skills: &SkillKategorien, name: &str, punkte: i64) -> SkillKategorien {
    let gesucht = name.trim().to_lowercase();
    let mut naechste = skills.clone();
    for werte in naechste.values_mut() {
        for (skill, wert) in werte.iter_mut() {
            if skill.trim().to_lowercase() == gesucht {
                *wert = (*wert + punkte).clamp(0, MAX_SKILL);
            }
        }
    }
    naechste
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_daten() -> (SkillKategorien, SkillKategorien) {
        let s1 = BTreeMap::from([
            (
                "Wissen".to_string(),
                BTreeMap::from([("Recherche".to_string(), 75)]),
            ),
            (
                "Handeln".to_string(),
                BTreeMap::from([("Klettern".to_string(), 98)]),
            ),
        ]);
        let s2 = BTreeMap::new();
        (s1, s2)
    }

    #[test]
    fn fasst_proben_seit_protokoll_zusammen() {
        let (s1, s2) = test_daten();
        let charaktere = [
            SteigerungsCharakter {
                id: 1,
                name: "Alrik",
                skills: &s1,
            },
            SteigerungsCharakter {
                id: 2,
                name: "Bela",
                skills: &s2,
            },
        ];
        let wuerfe = [
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Recherche",
                outcome: "Erfolg",
                timestamp: "2026-09-24 20:00:00",
            },
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "recherche",
                outcome: "Kritischer Erfolg",
                timestamp: "2026-09-24 20:05:00",
            },
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Klettern",
                outcome: "Kritischer Misserfolg",
                timestamp: "2026-09-24 21:00:00",
            },
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Klettern",
                outcome: "Erfolg",
                timestamp: "2026-08-01 20:00:00",
            },
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "",
                outcome: "Summe 7",
                timestamp: "2026-09-24 21:00:00",
            },
        ];

        assert_eq!(
            steigerungs_kandidaten(&wuerfe, &charaktere, Some("2026-09-01 00:00:00")),
            vec![CharakterSteigerung {
                id: 1,
                name: "Alrik".to_string(),
                skills: vec![
                    SkillStatistik {
                        skill: "Recherche".to_string(),
                        wert: Some(75),
                        proben: 2,
                        erfolge: 2,
                        kritisch: 1,
                        patzer: 0,
                    },
                    SkillStatistik {
                        skill: "Klettern".to_string(),
                        wert: Some(98),
                        proben: 1,
                        erfolge: 0,
                        kritisch: 0,
                        patzer: 1,
                    },
                ],
            }]
        );
    }

    #[test]
    fn zaehlt_geistesblitz_neuwurf_als_erfolg_und_ohne_grenze_alle() {
        let (s1, s2) = test_daten();
        let charaktere = [
            SteigerungsCharakter {
                id: 1,
                name: "Alrik",
                skills: &s1,
            },
            SteigerungsCharakter {
                id: 2,
                name: "Bela",
                skills: &s2,
            },
        ];
        let [alrik] = &steigerungs_kandidaten(
            &[WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Recherche",
                outcome: "Erfolg (Geistesblitz)",
                timestamp: "2026-09-24 20:00:00",
            }],
            &charaktere,
            None,
        )[..] else {
            panic!("Erwartete Alrik");
        };
        assert_eq!(alrik.skills[0].proben, 1);
        assert_eq!(alrik.skills[0].erfolge, 1);

        let wuerfe = [
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Klettern",
                outcome: "Kritischer Misserfolg",
                timestamp: "2026-09-24 21:00:00",
            },
            WurfProtokoll {
                character_name: "Alrik",
                skill_name: "Klettern",
                outcome: "Erfolg",
                timestamp: "2026-08-01 20:00:00",
            },
        ];
        let alle = steigerungs_kandidaten(&wuerfe, &charaktere, None);
        assert_eq!(alle[0].skills[0].proben, 2);
    }

    #[test]
    fn steigert_in_bisheriger_kategorie_und_deckelt_auf_100() {
        let (s1, _) = test_daten();
        let neu = steigere_skill(&s1, "klettern", 5);
        assert_eq!(neu["Handeln"]["Klettern"], 100);
        assert_eq!(neu["Wissen"]["Recherche"], 75);
        assert_eq!(s1["Handeln"]["Klettern"], 98);
        assert_eq!(steigere_skill(&s1, "Fliegen", 5), s1);
    }
}
