//! Rückblick eines Abends für die Spielergruppe: was geschah, der
//! Cliffhanger, enthüllte Hinweise, Chronik und bewegte persönliche Ziele.

use crate::kalender::{Uebersetzer, zeit_text};
use crate::kompendium::{KompendiumEintrag, KompendiumKapitel};
use crate::zeit::parse_zeit_ms;
use crate::ziele::ZielCharakter;

#[derive(Debug, Clone, Default)]
pub struct RueckblickHinweis<'a> {
    pub title: &'a str,
    pub text: &'a str,
    pub revealed: bool,
    pub revealed_at: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct RueckblickChronik<'a> {
    pub text: &'a str,
    pub world_minutes: Option<i64>,
    pub created_at: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct RueckblickDaten<'a> {
    pub text: &'a str,
    pub cliffhanger: &'a str,
    pub hinweise: &'a [RueckblickHinweis<'a>],
    pub chronik: &'a [RueckblickChronik<'a>],
    pub charaktere: &'a [ZielCharakter<'a>],
    pub seit: Option<&'a str>,
}

pub fn baue_rueckblick(d: &RueckblickDaten<'_>, t: Uebersetzer<'_>) -> Vec<KompendiumKapitel> {
    let grenze = d.seit.and_then(parse_zeit_ms);
    let ist_neu = |zeit: &str| -> bool {
        match grenze {
            None => true,
            Some(g) => parse_zeit_ms(zeit).is_some_and(|ms| ms > g),
        }
    };
    let fliesstext = |wert: String| {
        vec![KompendiumEintrag {
            titel: None,
            untertitel: String::new(),
            felder: vec![(String::new(), wert)],
        }]
    };

    let mut kapitel = Vec::new();
    if !d.text.trim().is_empty() {
        kapitel.push(KompendiumKapitel {
            titel: t("recapWhat", &[]),
            eintraege: fliesstext(d.text.trim().to_string()),
        });
    }
    if !d.cliffhanger.trim().is_empty() {
        kapitel.push(KompendiumKapitel {
            titel: t("recapCliffhanger", &[]),
            eintraege: fliesstext(d.cliffhanger.trim().to_string()),
        });
    }

    let tag = d
        .seit
        .map(|s| s.chars().take(10).collect::<String>())
        .unwrap_or_default();
    let enthuellt: Vec<&RueckblickHinweis<'_>> = d
        .hinweise
        .iter()
        .filter(|h| h.revealed && (tag.is_empty() || h.revealed_at >= tag.as_str()))
        .collect();
    if !enthuellt.is_empty() {
        kapitel.push(KompendiumKapitel {
            titel: t("recapClues", &[]),
            eintraege: enthuellt
                .into_iter()
                .map(|h| KompendiumEintrag {
                    titel: Some(h.title.to_string()),
                    untertitel: String::new(),
                    felder: if h.text.is_empty() {
                        Vec::new()
                    } else {
                        vec![(String::new(), h.text.to_string())]
                    },
                })
                .collect(),
        });
    }

    let ereignisse: Vec<String> = d
        .chronik
        .iter()
        .filter(|e| ist_neu(e.created_at))
        .map(|e| match e.world_minutes {
            Some(m) => format!("- {}: {}", zeit_text(m, t), e.text),
            None => format!("- {}", e.text),
        })
        .collect();
    if !ereignisse.is_empty() {
        kapitel.push(KompendiumKapitel {
            titel: t("recapChronicle", &[]),
            eintraege: fliesstext(ereignisse.join("\n")),
        });
    }

    let ziele: Vec<String> = d
        .charaktere
        .iter()
        .filter(|c| c.is_player_character)
        .flat_map(|c| {
            c.ziele
                .iter()
                .filter(|z| z.geaendert.as_deref().is_some_and(ist_neu))
                .map(move |z| format!("- {}: {} ({}/{})", c.name, z.text, z.erreicht, z.schritte))
        })
        .collect();
    if !ziele.is_empty() {
        kapitel.push(KompendiumKapitel {
            titel: t("goalsTitle", &[]),
            eintraege: fliesstext(ziele.join("\n")),
        });
    }

    kapitel
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::kompendium::kompendium_als_markdown;
    use crate::ziele::PersoenlichesZiel;

    fn test_t(key: &str, _params: &[(&str, &str)]) -> String {
        key.to_string()
    }

    #[test]
    fn nimmt_nur_neues_seit_letzter_sitzung_und_nur_enthuelltes() {
        let ziele = [PersoenlichesZiel {
            id: "z1".to_string(),
            text: "Rache".to_string(),
            schritte: 3,
            erreicht: 2,
            geaendert: Some("2026-09-25T20:00:00.000Z".to_string()),
        }];
        let kapitel = baue_rueckblick(
            &RueckblickDaten {
                text: "Die Gruppe floh über die Dächer.",
                cliffhanger: "Ein Schuss fällt.",
                hinweise: &[
                    RueckblickHinweis {
                        title: "Siegelring",
                        text: "Wappen der Gilde",
                        revealed: true,
                        revealed_at: "2026-09-25",
                    },
                    RueckblickHinweis {
                        title: "Alt",
                        text: "",
                        revealed: true,
                        revealed_at: "2026-09-01",
                    },
                    RueckblickHinweis {
                        title: "Geheim",
                        text: "",
                        revealed: false,
                        revealed_at: "",
                    },
                ],
                chronik: &[
                    RueckblickChronik {
                        text: "Der Turm brannte",
                        world_minutes: None,
                        created_at: "2026-09-25 20:00:00",
                    },
                    RueckblickChronik {
                        text: "Früher",
                        world_minutes: None,
                        created_at: "2026-09-01 20:00:00",
                    },
                ],
                charaktere: &[ZielCharakter {
                    name: "Alrik",
                    is_player_character: true,
                    ziele: &ziele,
                }],
                seit: Some("2026-09-18 22:00:00"),
            },
            &test_t,
        );
        let md = kompendium_als_markdown("Rückblick", "Sitzung 4", &kapitel);
        assert!(md.contains("Die Gruppe floh über die Dächer."));
        assert!(md.contains("### Siegelring"));
        assert!(!md.contains("Alt"));
        assert!(!md.contains("Geheim"));
        assert!(md.contains("- Der Turm brannte"));
        assert!(!md.contains("Früher"));
        assert!(md.contains("- Alrik: Rache (2/3)"));
        assert!(!md.contains("****"));
    }
}
