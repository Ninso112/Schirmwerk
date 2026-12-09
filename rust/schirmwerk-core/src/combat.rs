//! Kampf-Tracker-Logik: Initiative-Bonus nach Regelwerk, Gruppen-Initiative,
//! befristete Statuseffekte, Zugreihenfolge und LP-Änderung mit Bewusstlos-Prüfung.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::constants::Begabung;
use crate::db::models::{Character, Npc};
use crate::regelwerk::{bewusstlos_durch, kaufmaennisch, BewusstlosGrund};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombatLogEntry {
    pub text: String,
    pub round: i64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombatParticipant {
    pub id: i64,
    pub is_player: bool,
    pub name: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub initiative: i64,
    #[serde(default)]
    pub status_effects: Vec<String>,
    #[serde(default)]
    pub effekt_dauer: BTreeMap<String, i64>,
}

impl CombatParticipant {
    pub fn key(&self) -> String {
        format!("{}-{}", self.is_player, self.id)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CombatState {
    pub phase: String,
    pub participants: Vec<CombatParticipant>,
    pub current_turn_index: usize,
    pub round: i64,
    pub combat_log: Vec<CombatLogEntry>,
}

/// Initiative-Bonus nach Regelwerk (4.1): Begabungswert `Handeln` (oder
/// Rückrechnung / bester NSC-Skill / 10).
pub fn compute_initiative_bonus(
    participant: &CombatParticipant,
    characters: &[Character],
    npcs: &[Npc],
) -> i64 {
    if participant.is_player {
        let Some(ch) = characters.iter().find(|c| c.id == participant.id) else {
            return 0;
        };
        if let Some(&b) = ch.begabungen.get(Begabung::Handeln.as_str()) {
            if b > 0 {
                return b;
            }
        }
        let handeln_vals: Vec<i64> = ch
            .skills
            .get(Begabung::Handeln.as_str())
            .map(|m| m.values().copied().collect())
            .unwrap_or_default();
        if handeln_vals.is_empty() {
            return 0;
        }
        let sum: i64 = handeln_vals.iter().sum();
        kaufmaennisch(sum as f64 / (10.0 + handeln_vals.len() as f64))
    } else {
        let Some(npc) = npcs.iter().find(|n| n.id == participant.id) else {
            return 0;
        };
        if let Some(val) = npc.skills.get("Handeln").and_then(Value::as_f64) {
            if val.is_finite() {
                return val.round() as i64;
            }
        }
        let mut best: Option<f64> = None;
        for v in npc.skills.values() {
            if let Some(num) = v.as_f64().filter(|n| n.is_finite()) {
                best = Some(best.map_or(num, |b| b.max(num)));
            } else if let Some(obj) = v.as_object() {
                for sub in obj.values() {
                    if let Some(num) = sub.as_f64().filter(|n| n.is_finite()) {
                        best = Some(best.map_or(num, |b| b.max(num)));
                    }
                }
            }
        }
        best.map_or(0, |m| kaufmaennisch(m / 10.0))
    }
}

/// Entfernt einen Effekt samt Stapel (`"Vergiftet"` oder `"Vergiftet:2"`).
pub fn ohne_effekt(effects: &[String], effekt: &str) -> Vec<String> {
    let prefix = format!("{effekt}:");
    effects
        .iter()
        .filter(|e| e.as_str() != effekt && !e.starts_with(&prefix))
        .cloned()
        .collect()
}

pub struct EffektAblaufResult {
    pub participants: Vec<CombatParticipant>,
    pub beendet: Vec<(String, String)>,
}

/// Rundenwechsel: zählt die Restdauer aller befristeten Effekte herunter
/// und entfernt abgelaufene.
pub fn laufe_effekte_ab(participants: &[CombatParticipant]) -> EffektAblaufResult {
    let mut beendet = Vec::new();
    let mut naechste = Vec::with_capacity(participants.len());

    for p in participants {
        if p.effekt_dauer.is_empty() {
            naechste.push(p.clone());
            continue;
        }
        let mut rest = BTreeMap::new();
        let mut effekte = p.status_effects.clone();
        for (effekt, &runden) in &p.effekt_dauer {
            if runden > 1 {
                rest.insert(effekt.clone(), runden - 1);
            } else {
                effekte = ohne_effekt(&effekte, effekt);
                beendet.push((p.name.clone(), effekt.clone()));
            }
        }
        let mut copy = p.clone();
        copy.status_effects = effekte;
        copy.effekt_dauer = rest;
        naechste.push(copy);
    }

    EffektAblaufResult {
        participants: naechste,
        beendet,
    }
}

/// Gruppe gleicher Gegner: `"Ork-Späher 3"` gehört zu `"Ork-Späher"`.
/// Spielerfiguren gehören nie zu einer Gruppe.
pub fn gruppen_name(teilnehmer: &CombatParticipant) -> Option<String> {
    if teilnehmer.is_player {
        return None;
    }
    let trimmed = teilnehmer.name.trim();
    if trimmed.is_empty() {
        return None;
    }
    let mut parts = trimmed.rsplitn(2, char::is_whitespace);
    let last = parts.next().unwrap_or("");
    let rest = parts.next();
    let suffix_digits = last.strip_prefix('#').unwrap_or(last);
    let basis = if !suffix_digits.is_empty()
        && suffix_digits.bytes().all(|b| b.is_ascii_digit())
    {
        rest.unwrap_or("").trim()
    } else {
        trimmed
    };
    if basis.is_empty() {
        None
    } else {
        Some(basis.to_string())
    }
}

/// Verschiebt einen Teilnehmer vor einen anderen und führt `current_turn_index` nach.
pub fn verschiebe_teilnehmer(
    participants: &[CombatParticipant],
    current_turn_index: usize,
    von_key: &str,
    vor_key: &str,
) -> (Vec<CombatParticipant>, usize) {
    let Some(von) = participants.iter().position(|p| p.key() == von_key) else {
        return (participants.to_vec(), current_turn_index);
    };
    let Some(vor) = participants.iter().position(|p| p.key() == vor_key) else {
        return (participants.to_vec(), current_turn_index);
    };
    if von == vor {
        return (participants.to_vec(), current_turn_index);
    }
    let am_zug_key = participants.get(current_turn_index).map(CombatParticipant::key);
    let mut naechste = participants.to_vec();
    let bewegt = naechste.remove(von);
    let ziel_idx = naechste.iter().position(|p| p.key() == vor_key).unwrap_or(naechste.len());
    naechste.insert(ziel_idx, bewegt);
    let neuer_idx = am_zug_key
        .and_then(|k| naechste.iter().position(|p| p.key() == k))
        .unwrap_or(0);
    (naechste, neuer_idx)
}

/// Zug aufschieben: tauscht den Aktiven mit dem Nächsten.
pub fn schiebe_zug_auf(
    participants: &[CombatParticipant],
    current_turn_index: usize,
) -> Option<(Vec<CombatParticipant>, usize)> {
    if current_turn_index + 1 >= participants.len() {
        return None;
    }
    let mut naechste = participants.to_vec();
    naechste.swap(current_turn_index, current_turn_index + 1);
    Some((naechste, current_turn_index))
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LpGrund {
    Schwer,
    Unter10,
    Tot,
}

/// LP-Änderung nach Regelwerk inkl. automatischer Bewusstlosigkeits-Erkennung.
pub fn aendere_lp(p: &CombatParticipant, delta: i64) -> (CombatParticipant, Option<LpGrund>) {
    let hp = (p.hp_current + delta).clamp(0, p.hp_max);
    let mut neu = p.clone();
    neu.hp_current = hp;
    if !p.is_player {
        return (neu, None);
    }
    if hp <= 0 && p.hp_current > 0 {
        return (neu, Some(LpGrund::Tot));
    }
    let grund = bewusstlos_durch(p.hp_current, hp).map(|g| match g {
        BewusstlosGrund::Schwer => LpGrund::Schwer,
        BewusstlosGrund::Unter10 => LpGrund::Unter10,
    });
    if grund.is_some() {
        let mut eff = ohne_effekt(&neu.status_effects, "Bewusstlos");
        eff.push("Bewusstlos".to_string());
        neu.status_effects = eff;
    }
    (neu, grund)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_p(id: i64, is_player: bool, name: &str, hp: i64) -> CombatParticipant {
        CombatParticipant {
            id,
            is_player,
            name: name.into(),
            hp_current: hp,
            hp_max: 100,
            initiative: 0,
            status_effects: vec![],
            effekt_dauer: BTreeMap::new(),
        }
    }

    #[test]
    fn gruppenname_und_effektablauf() {
        assert_eq!(gruppen_name(&mk_p(1, false, "Ork-Späher 3", 10)).as_deref(), Some("Ork-Späher"));
        assert_eq!(gruppen_name(&mk_p(1, true, "Bela 1", 100)), None);

        let mut p = mk_p(1, true, "Bela", 100);
        p.status_effects = vec!["Vergiftet:2".into(), "Betäubt".into()];
        p.effekt_dauer.insert("Vergiftet".into(), 1);
        let res = laufe_effekte_ab(&[p]);
        assert_eq!(res.beendet, vec![("Bela".into(), "Vergiftet".into())]);
        assert_eq!(res.participants[0].status_effects, vec!["Betäubt"]);
    }

    #[test]
    fn lp_aenderung_setzt_bewusstlos_und_tot() {
        let p = mk_p(1, true, "Bela", 80);
        let (nach_schwer, g1) = aendere_lp(&p, -65);
        assert_eq!(g1, Some(LpGrund::Schwer));
        assert!(nach_schwer.status_effects.contains(&"Bewusstlos".to_string()));

        let (tot, g2) = aendere_lp(&nach_schwer, -20);
        assert_eq!(g2, Some(LpGrund::Tot));
        assert_eq!(tot.hp_current, 0);
    }
}
