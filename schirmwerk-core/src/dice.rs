//! Zentrale Würfel- und HTBAH-Auswertelogik.

use std::collections::BTreeMap;

use rand::{Rng, RngExt};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::constants::Begabung;
use crate::regelwerk::{BegabungWerte, SkillKategorien, kaufmaennisch};

/// Obergrenzen gegen Formeln wie `"9999999W6"`, die den Prozess sonst blockieren würden.
pub const MAX_DICE_COUNT: usize = 1000;
pub const MAX_DIE_SIDES: u32 = 1000;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum DiceError {
    #[error("Ungültige Würfelgröße: {0}")]
    UngueltigeGroesse(i64),
    #[error("Würfelgröße zu groß (max. {max}): {wert}")]
    GroesseZuGross { max: u32, wert: u32 },
    #[error("Ungültige Würfelformel: \"{0}\"")]
    UngueltigeFormel(String),
    #[error("Abgezogene Würfel (\"-{0}\") werden nicht unterstützt.")]
    AbgezogeneWuerfel(String),
    #[error("Zu viele Würfel in der Formel (max. {max}).")]
    ZuVieleWuerfel { max: usize },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DieRoll {
    pub sides: u32,
    pub roll: u32,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RollResult {
    pub formula: String,
    pub results: Vec<DieRoll>,
    pub modifier: i64,
    pub total: i64,
}

/// Würfelt einen einzelnen Würfel mit `sides` Seiten (`1..=sides`).
pub fn roll_die(sides: i64) -> Result<u32, DiceError> {
    let mut rng = rand::rng();
    roll_die_with(sides, &mut rng)
}

/// Wie [`roll_die`], aber mit übergebenem RNG für deterministische Tests.
pub fn roll_die_with(sides: i64, rng: &mut impl Rng) -> Result<u32, DiceError> {
    if sides < 1 {
        return Err(DiceError::UngueltigeGroesse(sides));
    }
    let sides_u32 = u32::try_from(sides).unwrap_or(u32::MAX);
    if sides_u32 > MAX_DIE_SIDES {
        return Err(DiceError::GroesseZuGross {
            max: MAX_DIE_SIDES,
            wert: sides_u32,
        });
    }
    Ok(rng.random_range(1..=sides_u32))
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum FormelToken {
    Wuerfel {
        negativ: bool,
        roh_term: String,
        anzahl: usize,
        seiten: i64,
    },
    Modifikator(i64),
}

fn parse_formel(formula: &str) -> Result<Vec<FormelToken>, DiceError> {
    let clean: String = formula
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|c| match c.to_ascii_uppercase() {
            'D' => 'W',
            other => other,
        })
        .collect();

    if clean.is_empty() || !clean.contains('W') {
        return Err(DiceError::UngueltigeFormel(formula.to_string()));
    }

    let mut tokens = Vec::new();
    let bytes = clean.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        let negativ = match bytes[i] {
            b'+' => {
                if i + 1 >= bytes.len() {
                    return Err(DiceError::UngueltigeFormel(formula.to_string()));
                }
                i += 1;
                false
            }
            b'-' => {
                if i + 1 >= bytes.len() {
                    return Err(DiceError::UngueltigeFormel(formula.to_string()));
                }
                i += 1;
                true
            }
            _ => {
                if i != 0 {
                    return Err(DiceError::UngueltigeFormel(formula.to_string()));
                }
                false
            }
        };

        // Nach einem Vorzeichen muss sofort eine Ziffer oder 'W' folgen (kein "++").
        if !bytes[i].is_ascii_digit() && bytes[i] != b'W' {
            return Err(DiceError::UngueltigeFormel(formula.to_string()));
        }

        let start = i;
        while i < bytes.len() && bytes[i] != b'+' && bytes[i] != b'-' {
            i += 1;
        }
        let term = &clean[start..i];

        if let Some((anzahl_str, seiten_str)) = term.split_once('W') {
            if seiten_str.is_empty()
                || !anzahl_str.bytes().all(|b| b.is_ascii_digit())
                || !seiten_str.bytes().all(|b| b.is_ascii_digit())
            {
                return Err(DiceError::UngueltigeFormel(formula.to_string()));
            }
            let anzahl = if anzahl_str.is_empty() {
                1
            } else {
                anzahl_str
                    .parse::<usize>()
                    .unwrap_or(MAX_DICE_COUNT.saturating_add(1))
            };
            let seiten = seiten_str
                .parse::<i64>()
                .unwrap_or(i64::from(MAX_DIE_SIDES) + 1);
            tokens.push(FormelToken::Wuerfel {
                negativ,
                roh_term: term.to_string(),
                anzahl,
                seiten,
            });
        } else {
            if term.is_empty() || !term.bytes().all(|b| b.is_ascii_digit()) {
                return Err(DiceError::UngueltigeFormel(formula.to_string()));
            }
            let wert = term
                .parse::<i64>()
                .map_err(|_| DiceError::UngueltigeFormel(formula.to_string()))?;
            tokens.push(FormelToken::Modifikator(if negativ { -wert } else { wert }));
        }
    }

    Ok(tokens)
}

/// Parst eine Würfelformel wie `"3W6+5"`, `"2W10-2"`, `"W100"`, `"2W6+W4+3-1"`
/// und würfelt sie. `'D'` und `'W'` sind gleichwertig (`D6 == W6`).
pub fn roll_formula(formula: &str) -> Result<RollResult, DiceError> {
    let mut rng = rand::rng();
    roll_formula_with(formula, &mut rng)
}

/// Wie [`roll_formula`], aber mit übergebenem RNG.
pub fn roll_formula_with(formula: &str, rng: &mut impl Rng) -> Result<RollResult, DiceError> {
    let tokens = parse_formel(formula)?;
    let mut results = Vec::new();
    let mut modifier: i64 = 0;
    let mut rolled_count: usize = 0;

    for token in tokens {
        match token {
            FormelToken::Modifikator(m) => {
                modifier = modifier.saturating_add(m);
            }
            FormelToken::Wuerfel {
                negativ,
                roh_term,
                anzahl,
                seiten,
            } => {
                if negativ {
                    return Err(DiceError::AbgezogeneWuerfel(roh_term));
                }
                rolled_count = rolled_count.saturating_add(anzahl);
                if rolled_count > MAX_DICE_COUNT {
                    return Err(DiceError::ZuVieleWuerfel {
                        max: MAX_DICE_COUNT,
                    });
                }
                for _ in 0..anzahl {
                    let roll = roll_die_with(seiten, rng)?;
                    results.push(DieRoll {
                        sides: seiten as u32,
                        roll,
                    });
                }
            }
        }
    }

    let summe_wuerfe: i64 = results.iter().map(|r| i64::from(r.roll)).sum();
    Ok(RollResult {
        formula: formula.to_string(),
        results,
        modifier,
        total: summe_wuerfe + modifier,
    })
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct KritischeBereiche {
    /// Bis einschließlich diesem Wert ist es ein kritischer Erfolg (`0` = kein Bereich).
    pub erfolg_bis: i64,
    /// Ab einschließlich diesem Wert ist es ein kritischer Misserfolg.
    pub misserfolg_ab: i64,
}

/// Kritische Bereiche nach Regelwerk (Seite 20, "Kritische Würfe"):
/// - kritischer Erfolg bei einem Wurf bis 10 % des Werts (nur bei Fähigkeiten,
///   Begabungen haben keinen kritischen Erfolgsbereich);
/// - kritischer Misserfolg ab `90 + 10 %` des Werts bis 100.
pub fn kritische_bereiche(wert: i64, begabung: bool) -> KritischeBereiche {
    let zehntel = kaufmaennisch(wert as f64 / 10.0);
    KritischeBereiche {
        erfolg_bis: if begabung { 0 } else { zehntel },
        misserfolg_ab: 90 + zehntel,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ProbeKind {
    CriticalSuccess,
    CriticalFailure,
    Success,
    Failure,
}

impl ProbeKind {
    pub const fn log_text(self) -> &'static str {
        match self {
            ProbeKind::CriticalSuccess => "Kritischer Erfolg",
            ProbeKind::CriticalFailure => "Kritischer Misserfolg",
            ProbeKind::Success => "Erfolg",
            ProbeKind::Failure => "Misserfolg",
        }
    }

    pub const fn ui_label(self) -> &'static str {
        match self {
            ProbeKind::CriticalSuccess => "Kritischer Erfolg!",
            ProbeKind::CriticalFailure => "Kritischer Misserfolg!",
            ProbeKind::Success => "Erfolg!",
            ProbeKind::Failure => "Misserfolg!",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct W100Evaluation {
    pub kind: ProbeKind,
    pub label: &'static str,
    pub detail: String,
}

/// Strukturierte Auswertung einer HTBAH-Probe für die Oberfläche.
pub fn evaluate_w100_detailed(roll: i64, skill_value: i64, begabung: bool) -> W100Evaluation {
    let bereiche = kritische_bereiche(skill_value, begabung);
    if roll >= bereiche.misserfolg_ab {
        return W100Evaluation {
            kind: ProbeKind::CriticalFailure,
            label: ProbeKind::CriticalFailure.ui_label(),
            detail: format!("{roll} ≥ {}", bereiche.misserfolg_ab),
        };
    }
    if roll <= bereiche.erfolg_bis {
        return W100Evaluation {
            kind: ProbeKind::CriticalSuccess,
            label: ProbeKind::CriticalSuccess.ui_label(),
            detail: format!("{roll} ≤ {}", bereiche.erfolg_bis),
        };
    }
    if roll <= skill_value {
        return W100Evaluation {
            kind: ProbeKind::Success,
            label: ProbeKind::Success.ui_label(),
            detail: format!("{roll} ≤ {skill_value}"),
        };
    }
    W100Evaluation {
        kind: ProbeKind::Failure,
        label: ProbeKind::Failure.ui_label(),
        detail: format!("{roll} > {skill_value}"),
    }
}

/// Text-Auswertung einer HTBAH-Probe fürs Würfel-Log und KI-Werkzeug.
pub fn evaluate_w100(roll: i64, skill_value: i64, begabung: bool) -> &'static str {
    evaluate_w100_detailed(roll, skill_value, begabung)
        .kind
        .log_text()
}

/// Wert eines Skills, egal in welcher Kategorie und in welcher Schreibweise.
pub fn finde_skill_wert(skills: &SkillKategorien, name: &str) -> Option<i64> {
    let gesucht = name.trim().to_lowercase();
    if gesucht.is_empty() {
        return None;
    }
    for kategorie in skills.values() {
        for (skill, wert) in kategorie {
            if skill.trim().to_lowercase() == gesucht {
                return Some(*wert);
            }
        }
    }
    None
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProbenWert {
    pub wert: i64,
    pub begabung: bool,
}

/// Wert für eine Probe: die Fähigkeit, sonst — wenn der Name eine Begabung
/// ist — der positive Begabungswert.
pub fn proben_wert(
    skills: &SkillKategorien,
    begabungen: &BegabungWerte,
    name: &str,
) -> Option<ProbenWert> {
    if let Some(skill) = finde_skill_wert(skills, name) {
        return Some(ProbenWert {
            wert: skill,
            begabung: false,
        });
    }
    let begabung = Begabung::parse(name)?;
    let wert = begabungen.get(begabung.as_str()).copied().unwrap_or(0);
    if wert > 0 {
        Some(ProbenWert {
            wert,
            begabung: true,
        })
    } else {
        None
    }
}

/// Alle Skill-Namen einer Gruppe, alphabetisch und ohne Doppel.
pub fn alle_skill_namen<'a>(
    charakter_skills: impl IntoIterator<Item = &'a SkillKategorien>,
) -> Vec<String> {
    let mut namen: BTreeMap<String, String> = BTreeMap::new();
    for skills in charakter_skills {
        for kategorie in skills.values() {
            for skill in kategorie.keys() {
                let trimmed = skill.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let key = trimmed.to_lowercase();
                namen.entry(key).or_insert_with(|| trimmed.to_string());
            }
        }
    }
    let mut result: Vec<String> = namen.into_values().collect();
    result.sort_by_key(|a| a.to_lowercase());
    result
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GruppenprobeCharakter<'a> {
    pub id: i64,
    pub name: &'a str,
    pub skills: &'a SkillKategorien,
    pub begabungen: &'a BegabungWerte,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GruppenprobeErgebnis {
    pub id: i64,
    pub name: String,
    pub wert: Option<i64>,
    pub wurf: Option<i64>,
    pub kind: Option<ProbeKind>,
    pub begabung: bool,
}

/// Gruppenprobe: jeder Charakter würfelt W100 gegen seinen eigenen Wert.
/// Wer den Skill/die Begabung nicht hat, würfelt nicht.
pub fn gruppenprobe<'a>(
    charaktere: &[GruppenprobeCharakter<'a>],
    skill: &str,
    mut wuerfeln: impl FnMut() -> i64,
) -> Vec<GruppenprobeErgebnis> {
    charaktere
        .iter()
        .map(|c| {
            let Some(probe) = proben_wert(c.skills, c.begabungen, skill) else {
                return GruppenprobeErgebnis {
                    id: c.id,
                    name: c.name.to_string(),
                    wert: None,
                    wurf: None,
                    kind: None,
                    begabung: false,
                };
            };
            let wurf = wuerfeln();
            let kind = evaluate_w100_detailed(wurf, probe.wert, probe.begabung).kind;
            GruppenprobeErgebnis {
                id: c.id,
                name: c.name.to_string(),
                wert: Some(probe.wert),
                wurf: Some(wurf),
                kind: Some(kind),
                begabung: probe.begabung,
            }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roll_die_liefert_ganzzahlen_im_bereich() {
        for _ in 0..100 {
            let v = roll_die(6).unwrap();
            assert!((1..=6).contains(&v));
        }
        assert!(matches!(roll_die(0), Err(DiceError::UngueltigeGroesse(0))));
        assert!(matches!(
            roll_die(-1),
            Err(DiceError::UngueltigeGroesse(-1))
        ));
    }

    #[test]
    fn roll_formula_parst_und_rechnet_korrekt() {
        let r = roll_formula("1W6").unwrap();
        assert_eq!(r.results.len(), 1);
        assert_eq!(r.results[0].sides, 6);
        assert_eq!(r.modifier, 0);

        let r3 = roll_formula("3W6").unwrap();
        assert_eq!(r3.results.len(), 3);
        assert!(r3.results.iter().all(|d| d.sides == 6));

        assert_eq!(roll_formula("2W6+5").unwrap().modifier, 5);
        assert_eq!(roll_formula("2W6-3").unwrap().modifier, -3);

        let d10 = roll_formula("2D10").unwrap();
        let w10 = roll_formula("2W10").unwrap();
        assert_eq!(d10.results[0].sides, 10);
        assert_eq!(w10.results[0].sides, 10);

        let total_test = roll_formula("1W6+2").unwrap();
        let sum_dice: i64 = total_test.results.iter().map(|d| i64::from(d.roll)).sum();
        assert_eq!(total_test.total, sum_dice + 2);
    }

    #[test]
    fn kritische_wuerfe_nach_regelwerk() {
        assert_eq!(evaluate_w100(1, 50, false), "Kritischer Erfolg");
        assert_eq!(evaluate_w100(5, 50, false), "Kritischer Erfolg");
        assert_eq!(evaluate_w100(6, 50, false), "Erfolg");
        // 10 % von 75 = 7,5 → kaufmännisch 8
        assert_eq!(evaluate_w100(8, 75, false), "Kritischer Erfolg");
        assert_eq!(evaluate_w100(9, 75, false), "Erfolg");

        assert_eq!(evaluate_w100(95, 50, false), "Kritischer Misserfolg");
        assert_eq!(evaluate_w100(94, 50, false), "Misserfolg");
        assert_eq!(evaluate_w100(100, 50, false), "Kritischer Misserfolg");
        // Selbst bei 100 in der Fähigkeit: eine 100 misslingt kritisch.
        assert_eq!(evaluate_w100(100, 100, false), "Kritischer Misserfolg");
        assert_eq!(evaluate_w100(99, 100, false), "Erfolg");

        // Pasch ist nichts Besonderes mehr
        assert_eq!(evaluate_w100(22, 50, false), "Erfolg");
        assert_eq!(evaluate_w100(88, 50, false), "Misserfolg");

        // Begabungen haben keinen kritischen Erfolgsbereich
        assert_eq!(evaluate_w100(1, 17, true), "Erfolg");
        assert_eq!(evaluate_w100(92, 17, true), "Kritischer Misserfolg");
        assert_eq!(
            kritische_bereiche(17, true),
            KritischeBereiche {
                erfolg_bis: 0,
                misserfolg_ab: 92
            }
        );

        // Wurf == Wert ist Erfolg
        assert_eq!(evaluate_w100(50, 50, false), "Erfolg");
        assert_eq!(evaluate_w100(51, 50, false), "Misserfolg");

        let detail = evaluate_w100_detailed(3, 50, false);
        assert_eq!(detail.kind, ProbeKind::CriticalSuccess);
        assert_eq!(detail.label, "Kritischer Erfolg!");
        assert!(detail.detail.contains('3'));
    }

    #[test]
    fn proben_wert_nimmt_faehigkeit_sonst_begabung() {
        let skills = BTreeMap::from([(
            "Handeln".to_string(),
            BTreeMap::from([("Klettern".to_string(), 47)]),
        )]);
        let begabungen = BTreeMap::from([("Handeln".to_string(), 7), ("Wissen".to_string(), 17)]);
        assert_eq!(
            proben_wert(&skills, &begabungen, "klettern"),
            Some(ProbenWert {
                wert: 47,
                begabung: false
            })
        );
        assert_eq!(
            proben_wert(&skills, &begabungen, "Wissen"),
            Some(ProbenWert {
                wert: 17,
                begabung: true
            })
        );
        assert_eq!(proben_wert(&skills, &begabungen, "Soziales"), None);
        assert_eq!(proben_wert(&skills, &begabungen, "Latein"), None);
    }

    #[test]
    fn roll_formula_schutzgrenzen_und_syntax() {
        assert!(matches!(
            roll_formula("9999999W6"),
            Err(DiceError::ZuVieleWuerfel { .. })
        ));
        assert!(matches!(
            roll_formula("600W6+600W6"),
            Err(DiceError::ZuVieleWuerfel { .. })
        ));
        assert!(matches!(
            roll_formula("1W99999"),
            Err(DiceError::GroesseZuGross { .. })
        ));

        // Alle Modifikatoren zählen, nicht nur der letzte
        assert_eq!(roll_formula("3W6+5-2").unwrap().modifier, 3);

        // Mehrere Würfelgruppen
        let multi = roll_formula("2W6+W4+1").unwrap();
        let seiten: Vec<u32> = multi.results.iter().map(|r| r.sides).collect();
        assert_eq!(seiten, vec![6, 6, 4]);
        let sum_dice: i64 = multi.results.iter().map(|r| i64::from(r.roll)).sum();
        assert_eq!(multi.total, sum_dice + 1);

        // Unsinn ablehnen
        for f in ["abc", "", "2W6+abc", "W", "5", "2W6++1", "2W6+"] {
            assert!(
                matches!(roll_formula(f), Err(DiceError::UngueltigeFormel(_))),
                "erwartete Fehler bei {f}"
            );
        }

        // Abgezogene Würfel ablehnen
        assert!(matches!(
            roll_formula("W20-W4"),
            Err(DiceError::AbgezogeneWuerfel(_))
        ));
    }

    #[test]
    fn gruppenprobe_und_skill_suche() {
        let s1 = BTreeMap::from([(
            "Handeln".to_string(),
            BTreeMap::from([("Wahrnehmung".to_string(), 60)]),
        )]);
        let s2 = BTreeMap::from([(
            "Wissen".to_string(),
            BTreeMap::from([(" wahrnehmung ".to_string(), 40)]),
        )]);
        let s3 = BTreeMap::from([(
            "Handeln".to_string(),
            BTreeMap::from([("Klettern".to_string(), 50)]),
        )]);
        let leer = BTreeMap::new();
        let leer_beg = BTreeMap::new();

        assert_eq!(finde_skill_wert(&s2, "Wahrnehmung"), Some(40));
        assert_eq!(finde_skill_wert(&s3, "Wahrnehmung"), None);
        assert_eq!(finde_skill_wert(&leer, "x"), None);

        let gruppe = [
            GruppenprobeCharakter {
                id: 1,
                name: "Alrik",
                skills: &s1,
                begabungen: &leer_beg,
            },
            GruppenprobeCharakter {
                id: 2,
                name: "Bela",
                skills: &s2,
                begabungen: &leer_beg,
            },
            GruppenprobeCharakter {
                id: 3,
                name: "Cato",
                skills: &s3,
                begabungen: &leer_beg,
            },
        ];

        let mut wuerfe = vec![6, 94].into_iter();
        let ergebnis = gruppenprobe(&gruppe, "wahrnehmung", || wuerfe.next().unwrap());
        assert_eq!(
            ergebnis,
            vec![
                GruppenprobeErgebnis {
                    id: 1,
                    name: "Alrik".to_string(),
                    wert: Some(60),
                    wurf: Some(6),
                    kind: Some(ProbeKind::CriticalSuccess),
                    begabung: false,
                },
                GruppenprobeErgebnis {
                    id: 2,
                    name: "Bela".to_string(),
                    wert: Some(40),
                    wurf: Some(94),
                    kind: Some(ProbeKind::CriticalFailure),
                    begabung: false,
                },
                GruppenprobeErgebnis {
                    id: 3,
                    name: "Cato".to_string(),
                    wert: None,
                    wurf: None,
                    kind: None,
                    begabung: false,
                },
            ]
        );

        assert_eq!(
            alle_skill_namen([&s1, &s2, &s3]),
            vec!["Klettern", "Wahrnehmung"]
        );
    }
}
