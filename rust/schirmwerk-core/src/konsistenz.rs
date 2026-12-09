//! Prüft die Kampagne auf Widersprüche, die sich aus den Daten allein
//! ablesen lassen: Tote in geplanten Szenen, Verweise auf Gelöschtes,
//! abgelaufene Fristen.

use std::collections::{BTreeMap, HashMap, HashSet};

use crate::constants::{QUEST_STATUS_ACTIVE, SCENE_STATUS_ACTIVE, SCENE_STATUS_PLANNED};
use crate::kalender::Kalender;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KonsistenzBefund {
    pub key: String,
    pub params: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Default)]
pub struct KonsSzene<'a> {
    pub id: i64,
    pub title: &'a str,
    pub status: &'a str,
    pub linked_npc_ids: &'a [i64],
    pub linked_location_id: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct KonsNpc<'a> {
    pub id: i64,
    pub name: &'a str,
    pub hp_current: i64,
    pub hp_max: i64,
    pub location_id: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct KonsOrt {
    pub id: i64,
}

#[derive(Debug, Clone, Default)]
pub struct KonsQuest<'a> {
    pub title: &'a str,
    pub status: &'a str,
    pub deadline_minutes: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct KonsHinweis<'a> {
    pub title: &'a str,
    pub revealed: bool,
    pub linked_scene_id: Option<i64>,
    pub linked_location_id: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct KonsHook<'a> {
    pub description: &'a str,
    pub resolved: bool,
    pub linked_scene_ids: &'a [i64],
}

#[derive(Debug, Clone, Default)]
pub struct KonsistenzDaten<'a> {
    pub szenen: &'a [KonsSzene<'a>],
    pub npcs: &'a [KonsNpc<'a>],
    pub orte: &'a [KonsOrt],
    pub quests: &'a [KonsQuest<'a>],
    pub hinweise: &'a [KonsHinweis<'a>],
    pub hooks: &'a [KonsHook<'a>],
    pub kalender: Option<&'a Kalender>,
}

pub fn pruefe_konsistenz(d: &KonsistenzDaten<'_>) -> Vec<KonsistenzBefund> {
    let mut befunde = Vec::new();
    let mut melde = |key: &str, params: &[(&str, &str)]| {
        befunde.push(KonsistenzBefund {
            key: key.to_string(),
            params: params
                .iter()
                .map(|&(k, v)| (k.to_string(), v.to_string()))
                .collect(),
        });
    };

    let npc_nach: HashMap<i64, &KonsNpc<'_>> = d.npcs.iter().map(|n| (n.id, n)).collect();
    let ort_ids: HashSet<i64> = d.orte.iter().map(|o| o.id).collect();
    let szene_nach: HashMap<i64, &KonsSzene<'_>> = d.szenen.iter().map(|s| (s.id, s)).collect();

    let aktiv: Vec<&str> = d
        .szenen
        .iter()
        .filter(|s| s.status == SCENE_STATUS_ACTIVE)
        .map(|s| s.title)
        .collect();
    if aktiv.len() > 1 {
        let namen = aktiv.join(", ");
        melde("konsMehrereAktiv", &[("namen", &namen)]);
    }

    for s in d.szenen {
        if s.status != SCENE_STATUS_PLANNED && s.status != SCENE_STATUS_ACTIVE {
            continue;
        }
        for &id in s.linked_npc_ids {
            match npc_nach.get(&id) {
                None => melde("konsNpcFehlt", &[("szene", s.title)]),
                Some(npc) if npc.hp_max > 0 && npc.hp_current <= 0 => {
                    melde("konsTotInSzene", &[("npc", npc.name), ("szene", s.title)]);
                }
                _ => {}
            }
        }
        if let Some(loc_id) = s.linked_location_id
            && !ort_ids.contains(&loc_id)
        {
            melde("konsOrtFehlt", &[("szene", s.title)]);
        }
    }

    for n in d.npcs {
        if let Some(loc_id) = n.location_id
            && !ort_ids.contains(&loc_id)
        {
            melde("konsNpcOrtFehlt", &[("npc", n.name)]);
        }
    }

    for h in d.hinweise {
        let szene = h
            .linked_scene_id
            .and_then(|id| szene_nach.get(&id).copied());
        let verwaist_szene = h.linked_scene_id.is_some() && szene.is_none();
        let verwaist_ort = h
            .linked_location_id
            .is_some_and(|id| !ort_ids.contains(&id));
        if verwaist_szene || verwaist_ort {
            melde("konsHinweisVerwaist", &[("hinweis", h.title)]);
        } else if h.revealed
            && let Some(sz) = szene
            && sz.status == SCENE_STATUS_PLANNED
        {
            melde(
                "konsHinweisVorSzene",
                &[("hinweis", h.title), ("szene", sz.title)],
            );
        }
    }

    for h in d.hooks {
        if !h.resolved
            && h.linked_scene_ids
                .iter()
                .any(|id| !szene_nach.contains_key(id))
        {
            melde("konsHookVerwaist", &[("hook", h.description)]);
        }
    }

    if let Some(kal) = d.kalender
        && kal.enabled
    {
        for q in d.quests {
            if q.status == QUEST_STATUS_ACTIVE
                && let Some(deadline) = q.deadline_minutes
                && deadline < kal.minuten
            {
                melde("konsFristAbgelaufen", &[("quest", q.title)]);
            }
        }
    }

    befunde
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn findet_tote_verwaistes_und_abgelaufene_fristen() {
        let kal = Kalender {
            enabled: true,
            minuten: 20,
            wetter: String::new(),
        };
        let befunde = pruefe_konsistenz(&KonsistenzDaten {
            szenen: &[
                KonsSzene {
                    id: 1,
                    title: "Hafen",
                    status: "Geplant",
                    linked_npc_ids: &[5, 99],
                    linked_location_id: Some(77),
                },
                KonsSzene {
                    id: 2,
                    title: "Markt",
                    status: "Aktiv",
                    linked_npc_ids: &[],
                    linked_location_id: None,
                },
                KonsSzene {
                    id: 3,
                    title: "Gruft",
                    status: "Aktiv",
                    linked_npc_ids: &[],
                    linked_location_id: None,
                },
                KonsSzene {
                    id: 4,
                    title: "Alt",
                    status: "Abgeschlossen",
                    linked_npc_ids: &[5],
                    linked_location_id: None,
                },
            ],
            npcs: &[KonsNpc {
                id: 5,
                name: "Bela",
                hp_current: 0,
                hp_max: 10,
                location_id: Some(42),
            }],
            orte: &[],
            hinweise: &[
                KonsHinweis {
                    title: "Ring",
                    revealed: false,
                    linked_scene_id: Some(50),
                    linked_location_id: None,
                },
                KonsHinweis {
                    title: "Brief",
                    revealed: true,
                    linked_scene_id: Some(1),
                    linked_location_id: None,
                },
            ],
            hooks: &[KonsHook {
                description: "Wer?",
                resolved: false,
                linked_scene_ids: &[60],
            }],
            quests: &[KonsQuest {
                title: "Fährmann",
                status: "Aktiv",
                deadline_minutes: Some(10),
            }],
            kalender: Some(&kal),
        });

        let mut keys: Vec<&str> = befunde.iter().map(|b| b.key.as_str()).collect();
        keys.sort();
        assert_eq!(
            keys,
            vec![
                "konsFristAbgelaufen",
                "konsHinweisVerwaist",
                "konsHinweisVorSzene",
                "konsHookVerwaist",
                "konsMehrereAktiv",
                "konsNpcFehlt",
                "konsNpcOrtFehlt",
                "konsOrtFehlt",
                "konsTotInSzene",
            ]
        );
    }

    #[test]
    fn ist_bei_stimmigen_daten_still() {
        let befunde = pruefe_konsistenz(&KonsistenzDaten {
            szenen: &[KonsSzene {
                id: 1,
                title: "A",
                status: "Aktiv",
                linked_npc_ids: &[],
                linked_location_id: None,
            }],
            ..Default::default()
        });
        assert!(befunde.is_empty());
    }
}
