//! Abbildung zwischen Bestiarium-Vorlage und Kampagnen-Gegner.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};

use crate::constants::NPC_CATEGORY_ENEMY;
use crate::regelwerk::SkillKategorien;

/// Kampagnenspezifische Felder, die eine Bestiarium-Vorlage NICHT trägt.
pub const NUR_KAMPAGNE: &[&str] = &[
    "disposition",
    "faction",
    "motivation",
    "location_id",
    "portrait_path",
    "notes",
];

/// Merkmale, die eine Vorlage über den reinen Gegner hinaus trägt.
pub const VORLAGEN_MERKMALE: &[&str] = &[
    "setting",
    "species",
    "combat_role",
    "environment",
    "occurrence",
    "tags",
    "difficulty",
];

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Angriff {
    pub name: String,
    pub damage: String,
    #[serde(default)]
    pub note: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BestiaryTemplate {
    #[serde(default)]
    pub id: Option<i64>,
    pub name: String,
    #[serde(default)]
    pub setting: String,
    #[serde(default)]
    pub species: String,
    #[serde(default)]
    pub combat_role: String,
    #[serde(default)]
    pub environment: String,
    #[serde(default)]
    pub occurrence: String,
    /// In der DB als `",fliegt,untot,"` abgelegt.
    #[serde(default)]
    pub tags: String,
    #[serde(default)]
    pub description: String,
    #[serde(default = "standard_hp")]
    pub hp: i64,
    #[serde(default)]
    pub skills: SkillKategorien,
    #[serde(default)]
    pub attacks: Vec<Angriff>,
    #[serde(default)]
    pub specials: String,
    #[serde(default)]
    pub difficulty: String,
}

const fn standard_hp() -> i64 {
    10
}

impl Default for BestiaryTemplate {
    fn default() -> Self {
        Self {
            id: None,
            name: String::new(),
            setting: String::new(),
            species: String::new(),
            combat_role: String::new(),
            environment: String::new(),
            occurrence: String::new(),
            tags: String::new(),
            description: String::new(),
            hp: 10,
            skills: Default::default(),
            attacks: Vec::new(),
            specials: String::new(),
            difficulty: String::new(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GegnerEntwurf {
    pub name: String,
    pub role: String,
    pub description: String,
    pub category: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: SkillKategorien,
    pub attacks: Vec<Angriff>,
    pub specials: String,
    pub notes: String,
}

fn tags_als_text(roh: &str) -> String {
    roh.split(',')
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join(", ")
}

/// Parst ein JSON-Objekt für `skills` robust (fällt bei Fehlern auf leer zurück).
pub fn parse_skills_json(roh: &str) -> SkillKategorien {
    if roh.trim().is_empty() {
        return Default::default();
    }
    serde_json::from_str(roh).unwrap_or_default()
}

/// Parst ein JSON-Array für `attacks` robust (fällt bei Fehlern auf leer zurück).
pub fn parse_attacks_json(roh: &str) -> Vec<Angriff> {
    if roh.trim().is_empty() {
        return Vec::new();
    }
    serde_json::from_str(roh).unwrap_or_default()
}

/// Vorlage -> neuer Gegner für die laufende Kampagne (unverwundet, volle LP).
pub fn template_to_npc(vorlage: &BestiaryTemplate) -> GegnerEntwurf {
    let hp = vorlage.hp.max(0);
    let rolle = if !vorlage.combat_role.is_empty() && vorlage.combat_role != "Unbestimmt" {
        vorlage.combat_role.clone()
    } else {
        String::new()
    };

    let tags_text = tags_als_text(&vorlage.tags);
    let teile: Vec<&str> = [
        vorlage.species.as_str(),
        vorlage.setting.as_str(),
        vorlage.environment.as_str(),
        vorlage.occurrence.as_str(),
        tags_text.as_str(),
    ]
    .into_iter()
    .filter(|t| !t.is_empty() && *t != "Unbestimmt")
    .collect();
    let notes = if teile.is_empty() {
        String::new()
    } else {
        format!("Bestiarium: {}", teile.join(" · "))
    };

    let name = if vorlage.name.is_empty() {
        "Unbenannt".to_string()
    } else {
        vorlage.name.clone()
    };

    GegnerEntwurf {
        name,
        role: rolle,
        description: vorlage.description.clone(),
        category: NPC_CATEGORY_ENEMY.to_string(),
        hp_current: hp,
        hp_max: hp,
        skills: vorlage.skills.clone(),
        attacks: vorlage.attacks.clone(),
        specials: vorlage.specials.clone(),
        notes,
    }
}

#[derive(Debug, Clone, Default)]
pub struct TemplateOverrides {
    pub setting: Option<String>,
    pub species: Option<String>,
    pub combat_role: Option<String>,
    pub environment: Option<String>,
    pub occurrence: Option<String>,
    pub tags: Option<String>,
    pub difficulty: Option<String>,
}

static LEERE_SKILLS: SkillKategorien = std::collections::BTreeMap::new();

#[derive(Debug, Clone)]
pub struct NpcQuelle<'a> {
    pub name: &'a str,
    pub role: &'a str,
    pub description: &'a str,
    pub hp_max: i64,
    pub skills: &'a SkillKategorien,
    pub attacks: &'a [Angriff],
    pub specials: &'a str,
}

impl Default for NpcQuelle<'_> {
    fn default() -> Self {
        Self {
            name: "",
            role: "",
            description: "",
            hp_max: 0,
            skills: &LEERE_SKILLS,
            attacks: &[],
            specials: "",
        }
    }
}

/// Gegner -> Vorlage fürs Bestiarium (ohne kampagnenspezifische Felder; nutzt `hp_max`).
pub fn npc_to_template(gegner: &NpcQuelle<'_>, overrides: &TemplateOverrides) -> BestiaryTemplate {
    let fallback_rolle = if gegner.role.is_empty() {
        "Unbestimmt"
    } else {
        gegner.role
    };
    BestiaryTemplate {
        id: None,
        name: if gegner.name.is_empty() {
            "Unbenannt".to_string()
        } else {
            gegner.name.to_string()
        },
        setting: overrides
            .setting
            .clone()
            .unwrap_or_else(|| "Allgemein".to_string()),
        species: overrides
            .species
            .clone()
            .unwrap_or_else(|| "Unbekannt".to_string()),
        combat_role: overrides
            .combat_role
            .clone()
            .unwrap_or_else(|| fallback_rolle.to_string()),
        environment: overrides
            .environment
            .clone()
            .unwrap_or_else(|| "Überall".to_string()),
        occurrence: overrides
            .occurrence
            .clone()
            .unwrap_or_else(|| "Einzelgänger".to_string()),
        tags: overrides.tags.clone().unwrap_or_default(),
        description: gegner.description.to_string(),
        hp: if gegner.hp_max > 0 { gegner.hp_max } else { 10 },
        skills: gegner.skills.clone(),
        attacks: gegner.attacks.to_vec(),
        specials: gegner.specials.to_string(),
        difficulty: overrides
            .difficulty
            .clone()
            .unwrap_or_else(|| "Mittel".to_string()),
    }
}

#[derive(Debug, Clone)]
pub struct EncounterAuswahl<'a> {
    pub template: &'a BestiaryTemplate,
    pub anzahl: i64,
}

/// Baut aus einer Auswahl von Vorlagen die Gegner eines Encounters.
/// Mehrere Exemplare derselben Vorlage oder bereits vergebene Namen werden durchnummeriert.
pub fn build_encounter<'a>(
    auswahl: &[EncounterAuswahl<'_>],
    vergeben: impl IntoIterator<Item = &'a str>,
) -> Vec<GegnerEntwurf> {
    let mut belegt: HashSet<String> = vergeben
        .into_iter()
        .map(|n| n.trim().to_lowercase())
        .collect();
    let mut gegner = Vec::new();

    for eintrag in auswahl {
        let anzahl = eintrag.anzahl.clamp(0, 50);
        let mut nummer: usize = if anzahl > 1 { 1 } else { 2 };
        for _ in 0..anzahl {
            let mut basis = template_to_npc(eintrag.template);
            let mut name = basis.name.clone();
            if anzahl > 1 || belegt.contains(&name.to_lowercase()) {
                while belegt.contains(&format!("{} {nummer}", basis.name).to_lowercase()) {
                    nummer += 1;
                }
                name = format!("{} {nummer}", basis.name);
                nummer += 1;
            }
            belegt.insert(name.to_lowercase());
            basis.name = name;
            gegner.push(basis);
        }
    }

    gegner
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeMap;

    fn beispiel_vorlage() -> BestiaryTemplate {
        BestiaryTemplate {
            id: Some(3),
            name: "Hafenschläger".to_string(),
            setting: "Endzeit".to_string(),
            species: "Mensch".to_string(),
            combat_role: "Handlanger".to_string(),
            environment: "Stadt".to_string(),
            occurrence: "Rudel".to_string(),
            tags: ",betrunken,laut,".to_string(),
            description: "Breite Schultern, kurze Zündschnur.".to_string(),
            hp: 14,
            skills: BTreeMap::from([(
                "Handeln".to_string(),
                BTreeMap::from([("Prügeln".to_string(), 55)]),
            )]),
            attacks: vec![Angriff {
                name: "Faust".to_string(),
                damage: "1W6".to_string(),
                note: String::new(),
            }],
            specials: "Wirft zuerst, fragt später.".to_string(),
            difficulty: "Leicht".to_string(),
        }
    }

    #[test]
    fn template_to_npc_werte_und_notizen() {
        let v = beispiel_vorlage();
        let npc = template_to_npc(&v);
        assert_eq!(npc.hp_current, 14);
        assert_eq!(npc.hp_max, 14);
        assert_eq!(npc.skills, v.skills);
        assert_eq!(npc.attacks, v.attacks);
        assert_eq!(npc.specials, "Wirft zuerst, fragt später.");
        assert_eq!(npc.category, NPC_CATEGORY_ENEMY);
        assert_eq!(npc.role, "Handlanger");

        for teil in ["Mensch", "Endzeit", "Stadt", "Rudel", "betrunken", "laut"] {
            assert!(npc.notes.contains(teil), "{teil} fehlt in {}", npc.notes);
        }
        assert!(!npc.notes.contains(",,"));

        let mut ohne_rolle = v.clone();
        ohne_rolle.combat_role = "Unbestimmt".to_string();
        assert_eq!(template_to_npc(&ohne_rolle).role, "");

        let minimal = BestiaryTemplate {
            name: "Etwas".to_string(),
            ..Default::default()
        };
        assert_eq!(template_to_npc(&minimal).notes, "");
    }

    #[test]
    fn json_fallback_bei_kaputtem_json() {
        assert_eq!(parse_skills_json("{kaputt"), BTreeMap::new());
        assert_eq!(parse_attacks_json("auch kaputt"), Vec::new());
        assert_eq!(
            parse_skills_json(r#"{"Wissen":{"Spuren":30}}"#)["Wissen"]["Spuren"],
            30
        );
    }

    #[test]
    fn npc_to_template_hin_und_zurueck() {
        let empty_skills = BTreeMap::new();
        let spaeher = BestiaryTemplate {
            name: "Ork-Späher".to_string(),
            setting: "Fantasy".to_string(),
            species: "Ork".to_string(),
            description: "Leise für seine Grösse.".to_string(),
            hp: 18,
            skills: BTreeMap::from([(
                "Handeln".to_string(),
                BTreeMap::from([("Schleichen".to_string(), 45)]),
            )]),
            attacks: vec![Angriff {
                name: "Kurzbogen".to_string(),
                damage: "1W6".to_string(),
                note: String::new(),
            }],
            specials: "Sieht im Dunkeln.".to_string(),
            difficulty: "Mittel".to_string(),
            ..Default::default()
        };

        let npc = template_to_npc(&spaeher);
        let quelle = NpcQuelle {
            name: &npc.name,
            role: &npc.role,
            description: &npc.description,
            hp_max: npc.hp_max,
            skills: &npc.skills,
            attacks: &npc.attacks,
            specials: &npc.specials,
        };
        let zurueck = npc_to_template(
            &quelle,
            &TemplateOverrides {
                setting: Some(spaeher.setting.clone()),
                species: Some(spaeher.species.clone()),
                ..Default::default()
            },
        );
        assert_eq!(zurueck.name, spaeher.name);
        assert_eq!(zurueck.hp, spaeher.hp);
        assert_eq!(zurueck.skills, spaeher.skills);
        assert_eq!(zurueck.attacks, spaeher.attacks);
        assert_eq!(zurueck.specials, spaeher.specials);
        assert_eq!(zurueck.setting, "Fantasy");
        assert_eq!(zurueck.species, "Ork");

        // Gegner ohne LP bekommt Default 10
        let schemen = npc_to_template(
            &NpcQuelle {
                name: "Schemen",
                hp_max: 0,
                skills: &empty_skills,
                attacks: &[],
                ..Default::default()
            },
            &TemplateOverrides::default(),
        );
        assert_eq!(schemen.hp, 10);
        assert_eq!(schemen.combat_role, "Unbestimmt");
    }

    #[test]
    fn build_encounter_nummeriert_und_respektiert_vorhandene_namen() {
        let anfuehrer = BestiaryTemplate {
            name: "Ork-Häuptling".to_string(),
            hp: 30,
            combat_role: "Anführer".to_string(),
            ..Default::default()
        };
        let handlanger = BestiaryTemplate {
            name: "Ork".to_string(),
            hp: 12,
            combat_role: "Handlanger".to_string(),
            ..Default::default()
        };

        let namen: Vec<String> = build_encounter(
            &[EncounterAuswahl {
                template: &handlanger,
                anzahl: 3,
            }],
            [],
        )
        .into_iter()
        .map(|g| g.name)
        .collect();
        assert_eq!(namen, vec!["Ork 1", "Ork 2", "Ork 3"]);

        let einzel = build_encounter(
            &[EncounterAuswahl {
                template: &anfuehrer,
                anzahl: 1,
            }],
            [],
        );
        assert_eq!(einzel[0].name, "Ork-Häuptling");

        let gemischt: Vec<String> = build_encounter(
            &[
                EncounterAuswahl {
                    template: &anfuehrer,
                    anzahl: 1,
                },
                EncounterAuswahl {
                    template: &handlanger,
                    anzahl: 2,
                },
            ],
            [],
        )
        .into_iter()
        .map(|g| g.name)
        .collect();
        assert_eq!(gemischt, vec!["Ork-Häuptling", "Ork 1", "Ork 2"]);

        let vorhanden = ["Ork 1", "Ork 2", "ork 3", "Ork-Häuptling"];
        let weiter: Vec<String> = build_encounter(
            &[EncounterAuswahl {
                template: &handlanger,
                anzahl: 2,
            }],
            vorhanden,
        )
        .into_iter()
        .map(|g| g.name)
        .collect();
        assert_eq!(weiter, vec!["Ork 4", "Ork 5"]);

        let chef2 = build_encounter(
            &[EncounterAuswahl {
                template: &anfuehrer,
                anzahl: 1,
            }],
            vorhanden,
        );
        assert_eq!(chef2[0].name, "Ork-Häuptling 2");

        // Deckel auf 50 und <= 0 überspringen
        assert_eq!(
            build_encounter(
                &[EncounterAuswahl {
                    template: &handlanger,
                    anzahl: 9999,
                }],
                []
            )
            .len(),
            50
        );
        assert!(
            build_encounter(
                &[EncounterAuswahl {
                    template: &handlanger,
                    anzahl: -5,
                }],
                []
            )
            .is_empty()
        );
    }
}
