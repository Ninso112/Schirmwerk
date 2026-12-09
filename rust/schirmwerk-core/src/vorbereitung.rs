//! Stoff für "Sitzung vorbereiten": was offen ist, was drängt, wer lange
//! nicht vorkam.

use std::collections::HashSet;

use crate::constants::{
    NPC_CATEGORY_STORY, QUEST_STATUS_ACTIVE, SCENE_STATUS_ACTIVE, SCENE_STATUS_PLANNED,
};
use crate::kalender::{Kalender, Uebersetzer, zeit_text};
use crate::konsistenz::KonsistenzBefund;
use crate::zeit::parse_zeit_ms;
use crate::ziele::{PersoenlichesZiel, ZielCharakter, ist_erreicht, stagnierende_ziele};

#[derive(Debug, Clone)]
pub struct PrepNpc<'a> {
    pub id: i64,
    pub name: &'a str,
    pub category: &'a str,
    pub hp_current: i64,
    pub hp_max: i64,
    pub updated_at: &'a str,
}

#[derive(Debug, Clone)]
pub struct PrepSzene<'a> {
    pub status: &'a str,
    pub linked_npc_ids: &'a [i64],
}

#[derive(Debug, Clone)]
pub struct PrepSitzung<'a> {
    pub created_at: &'a str,
    pub cliffhanger: &'a str,
}

#[derive(Debug, Clone)]
pub struct PrepHook<'a> {
    pub description: &'a str,
    pub resolved: bool,
}

#[derive(Debug, Clone)]
pub struct PrepQuest<'a> {
    pub title: &'a str,
    pub status: &'a str,
    pub deadline_minutes: Option<i64>,
}

/// Story-NSCs, die seit `ab` Sitzungen nicht angefasst wurden und in keiner
/// offenen Szene stehen.
pub fn vergessene_npcs<'a>(
    npcs: &'a [PrepNpc<'a>],
    szenen: &[PrepSzene<'_>],
    sessions: &[PrepSitzung<'_>],
    ab: usize,
) -> Vec<&'a PrepNpc<'a>> {
    let mut zeiten: Vec<i64> = sessions
        .iter()
        .filter_map(|s| parse_zeit_ms(s.created_at))
        .collect();
    zeiten.sort_by(|a, b| b.cmp(a));
    if zeiten.len() < ab {
        return Vec::new();
    }
    let grenze = zeiten[ab - 1];

    let mut in_szene = HashSet::new();
    for s in szenen {
        if s.status != SCENE_STATUS_PLANNED && s.status != SCENE_STATUS_ACTIVE {
            continue;
        }
        for &id in s.linked_npc_ids {
            in_szene.insert(id);
        }
    }

    npcs.iter()
        .filter(|n| {
            let kat = if n.category.is_empty() {
                NPC_CATEGORY_STORY
            } else {
                n.category
            };
            kat == NPC_CATEGORY_STORY
                && !(n.hp_max > 0 && n.hp_current <= 0)
                && !in_szene.contains(&n.id)
                && parse_zeit_ms(n.updated_at).is_some_and(|t| t < grenze)
        })
        .collect()
}

#[derive(Debug, Clone, Default)]
pub struct VorbereitungDaten<'a> {
    /// Sitzungen, neueste zuerst.
    pub sessions: &'a [PrepSitzung<'a>],
    pub hooks: &'a [PrepHook<'a>],
    pub quests: &'a [PrepQuest<'a>],
    pub kalender: Option<&'a Kalender>,
    pub charaktere: &'a [ZielCharakter<'a>],
    pub npcs: &'a [PrepNpc<'a>],
    pub szenen: &'a [PrepSzene<'a>],
    pub befunde: &'a [KonsistenzBefund],
}

fn format_offene_ziele(charaktere: &[ZielCharakter<'_>]) -> String {
    charaktere
        .iter()
        .filter(|c| c.is_player_character)
        .flat_map(|c| {
            c.ziele
                .iter()
                .filter(|z| !ist_erreicht(z))
                .map(move |z| format!("{}: {} ({}/{})", c.name, z.text, z.erreicht, z.schritte))
        })
        .collect::<Vec<_>>()
        .join("; ")
}

fn format_stagnierend(charaktere: &[ZielCharakter<'_>], created_ats: &[&str]) -> String {
    stagnierende_ziele(charaktere, created_ats, 3)
        .into_iter()
        .map(|s| format!("{}: {}", s.name, s.ziel.text))
        .collect::<Vec<_>>()
        .join("; ")
}

/// Fakten als Textzeilen für den KI-Auftrag.
pub fn vorbereitungs_fakten(d: &VorbereitungDaten<'_>, t: Uebersetzer<'_>) -> Vec<String> {
    let mut zeilen = Vec::new();
    if let Some(letzte) = d.sessions.first()
        && !letzte.cliffhanger.is_empty()
    {
        zeilen.push(t("prepFactCliff", &[("text", letzte.cliffhanger)]));
    }

    let hooks: Vec<&str> = d
        .hooks
        .iter()
        .filter(|h| !h.resolved)
        .map(|h| h.description)
        .collect();
    if !hooks.is_empty() {
        let liste = hooks.join("; ");
        zeilen.push(t("prepFactHooks", &[("liste", &liste)]));
    }

    let kal_aktiv = d.kalender.is_some_and(|k| k.enabled);
    let quests: Vec<String> = d
        .quests
        .iter()
        .filter(|q| q.status == QUEST_STATUS_ACTIVE)
        .map(|q| {
            if kal_aktiv && let Some(deadline) = q.deadline_minutes {
                let zeit = zeit_text(deadline, t);
                let frist = t("prepFactDeadline", &[("zeit", &zeit)]);
                format!("{} ({frist})", q.title)
            } else {
                q.title.to_string()
            }
        })
        .collect();
    if !quests.is_empty() {
        let liste = quests.join("; ");
        zeilen.push(t("prepFactQuests", &[("liste", &liste)]));
    }

    let vergessen: Vec<&str> = vergessene_npcs(d.npcs, d.szenen, d.sessions, 3)
        .into_iter()
        .map(|n| n.name)
        .collect();
    if !vergessen.is_empty() {
        let liste = vergessen.join(", ");
        zeilen.push(t("prepFactNpcs", &[("liste", &liste)]));
    }

    let offen = format_offene_ziele(d.charaktere);
    if !offen.is_empty() {
        zeilen.push(t("prepFactGoals", &[("liste", &offen)]));
    }

    let created_ats: Vec<&str> = d.sessions.iter().map(|s| s.created_at).collect();
    let stagnierend = format_stagnierend(d.charaktere, &created_ats);
    if !stagnierend.is_empty() {
        zeilen.push(t("prepFactStale", &[("liste", &stagnierend)]));
    }

    if !d.befunde.is_empty() {
        let liste = d
            .befunde
            .iter()
            .map(|b| {
                let params: Vec<(&str, &str)> = b
                    .params
                    .iter()
                    .map(|(k, v)| (k.as_str(), v.as_str()))
                    .collect();
                t(&b.key, &params)
            })
            .collect::<Vec<_>>()
            .join("; ");
        zeilen.push(t("prepFactIssues", &[("liste", &liste)]));
    }

    let _ = std::marker::PhantomData::<PersoenlichesZiel>;
    zeilen
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ziele::neues_ziel;
    use std::collections::BTreeMap;

    fn test_t(key: &str, params: &[(&str, &str)]) -> String {
        if params.is_empty() {
            format!("{key}:{{}}")
        } else {
            let pairs: Vec<String> = params.iter().map(|(k, v)| format!("{k}={v}")).collect();
            format!("{key}:{{{}}}", pairs.join(","))
        }
    }

    #[test]
    fn findet_vergessene_npcs_und_baut_faktenzeilen() {
        let sitzungen = [
            PrepSitzung {
                created_at: "2026-09-15 20:00:00",
                cliffhanger: "Ein Schuss",
            },
            PrepSitzung {
                created_at: "2026-09-08 20:00:00",
                cliffhanger: "",
            },
            PrepSitzung {
                created_at: "2026-09-01 20:00:00",
                cliffhanger: "",
            },
        ];
        let npcs = [
            PrepNpc {
                id: 1,
                name: "Vergessen",
                category: "Story-NPC",
                hp_current: 10,
                hp_max: 10,
                updated_at: "2026-08-01 10:00:00",
            },
            PrepNpc {
                id: 2,
                name: "In Szene",
                category: "Story-NPC",
                hp_current: 10,
                hp_max: 10,
                updated_at: "2026-08-01 10:00:00",
            },
            PrepNpc {
                id: 3,
                name: "Frisch",
                category: "Story-NPC",
                hp_current: 10,
                hp_max: 10,
                updated_at: "2026-09-16 10:00:00",
            },
            PrepNpc {
                id: 4,
                name: "Tot",
                category: "Story-NPC",
                hp_current: 0,
                hp_max: 10,
                updated_at: "2026-08-01 10:00:00",
            },
        ];
        let szenen = [PrepSzene {
            status: "Geplant",
            linked_npc_ids: &[2],
        }];
        let v: Vec<&str> = vergessene_npcs(&npcs, &szenen, &sitzungen, 3)
            .into_iter()
            .map(|n| n.name)
            .collect();
        assert_eq!(v, vec!["Vergessen"]);
        assert!(vergessene_npcs(&npcs, &szenen, &sitzungen[..2], 3).is_empty());

        let ziele = [neues_ziel("Rache", Some("2026-08-01T00:00:00.000Z"))];
        let charaktere = [ZielCharakter {
            name: "Alrik",
            is_player_character: true,
            ziele: &ziele,
        }];
        let befunde = [KonsistenzBefund {
            key: "konsOrtFehlt".to_string(),
            params: BTreeMap::from([("szene".to_string(), "X".to_string())]),
        }];
        let zeilen = vorbereitungs_fakten(
            &VorbereitungDaten {
                sessions: &sitzungen,
                hooks: &[PrepHook {
                    description: "Wer zahlt?",
                    resolved: false,
                }],
                quests: &[],
                kalender: None,
                charaktere: &charaktere,
                npcs: &npcs,
                szenen: &szenen,
                befunde: &befunde,
            },
            &test_t,
        );
        let keys: Vec<&str> = zeilen
            .iter()
            .map(|z| z.split(':').next().unwrap())
            .collect();
        assert_eq!(
            keys,
            vec![
                "prepFactCliff",
                "prepFactHooks",
                "prepFactNpcs",
                "prepFactGoals",
                "prepFactStale",
                "prepFactIssues",
            ]
        );
    }
}
