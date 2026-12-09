//! Entwurf eines Sitzungsprotokolls aus dem Änderungsprotokoll.

use std::collections::{BTreeMap, BTreeSet};

use crate::kalender::Uebersetzer;
use crate::zeit::{heute_lokal, parse_zeit_ms};

/// Ordner der Schnellnotizen (`Strg+N` am Spieltisch).
pub const SCHNELLNOTIZ_ORDNER: &str = "Schnellnotizen";

#[derive(Debug, Clone, Default)]
pub struct RecapChangelogEintrag {
    pub id: i64,
    pub entity_type: String,
    pub action: String,
    pub old_value: Option<String>,
    pub new_value: Option<String>,
    pub source: Option<String>,
    pub timestamp: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct RecapSitzung {
    pub session_number: i64,
    pub players_present: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Default)]
pub struct RecapChronikEintrag {
    pub text: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Default)]
pub struct RecapWurfEintrag {
    pub outcome: String,
    pub timestamp: String,
}

fn typ_label(typ: &str) -> (&str, &str) {
    match typ {
        "character" => ("Charakter", "Charaktere"),
        "npc" => ("NSC", "NSCs"),
        "scene" => ("Szene", "Szenen"),
        "location" => ("Ort", "Orte"),
        "quest" => ("Quest", "Quests"),
        "faction" => ("Fraktion", "Fraktionen"),
        "item" => ("Gegenstand", "Gegenstände"),
        "note" => ("Notiz", "Notizen"),
        "clue" => ("Hinweis", "Hinweise"),
        "plot_hook" => ("Plot-Hook", "Plot-Hooks"),
        "handout" => ("Handout", "Handouts"),
        other => (other, other),
    }
}

fn aktion_label(aktion: &str) -> Option<&'static str> {
    match aktion {
        "create" => Some("angelegt"),
        "update" => Some("geändert"),
        "delete" => Some("gelöscht"),
        _ => None,
    }
}

fn nicht_protokollieren(typ: &str) -> bool {
    matches!(typ, "session" | "random_table" | "chronicle_entry")
}

fn parse_json_objekt(roh: Option<&str>) -> Option<serde_json::Map<String, serde_json::Value>> {
    let text = roh?.trim();
    if text.is_empty() {
        return None;
    }
    serde_json::from_str::<serde_json::Value>(text)
        .ok()
        .and_then(|v| v.as_object().cloned())
}

fn ist_schnellnotiz(e: &RecapChangelogEintrag) -> bool {
    e.entity_type == "note"
        && e.action == "create"
        && parse_json_objekt(e.new_value.as_deref())
            .and_then(|m| m.get("folder").and_then(|v| v.as_str()).map(str::to_string))
            .as_deref()
            == Some(SCHNELLNOTIZ_ORDNER)
}

fn name_von(eintrag: &RecapChangelogEintrag) -> String {
    let neu = parse_json_objekt(eintrag.new_value.as_deref());
    let alt = parse_json_objekt(eintrag.old_value.as_deref());

    let hole_str =
        |obj: &Option<serde_json::Map<String, serde_json::Value>>, key: &str| -> String {
            obj.as_ref()
                .and_then(|m| m.get(key))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string()
        };

    for feld in ["name", "title"] {
        let s = hole_str(&neu, feld);
        if !s.is_empty() {
            return s;
        }
        let s = hole_str(&alt, feld);
        if !s.is_empty() {
            return s;
        }
    }

    let desc_raw = {
        let n = hole_str(&neu, "description");
        if n.is_empty() {
            hole_str(&alt, "description")
        } else {
            n
        }
    };
    let text = desc_raw.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.chars().count() > 60 {
        let kurz: String = text.chars().take(57).collect();
        format!("{kurz}…")
    } else {
        text
    }
}

/// Einträge seit einem Zeitpunkt, chronologisch sortiert (älteste zuerst).
pub fn eintraege_seit(
    changelog: &[RecapChangelogEintrag],
    seit: Option<&str>,
) -> Vec<RecapChangelogEintrag> {
    let grenze = seit.and_then(parse_zeit_ms);
    let mut gefiltert: Vec<RecapChangelogEintrag> = changelog
        .iter()
        .filter(|e| match grenze {
            None => true,
            Some(g) => e
                .timestamp
                .as_deref()
                .and_then(parse_zeit_ms)
                .is_none_or(|t| t > g),
        })
        .cloned()
        .collect();
    gefiltert.sort_by_key(|e| e.id);
    gefiltert
}

/// Fasst Einträge zu lesbaren Zeilen zusammen, gruppiert nach Typ und Aktion.
pub fn fasse_zusammen(eintraege: &[RecapChangelogEintrag]) -> Vec<String> {
    let mut reihenfolge: Vec<(String, String)> = Vec::new();
    let mut gruppen: BTreeMap<(String, String), (BTreeSet<String>, Vec<String>)> = BTreeMap::new();

    for e in eintraege {
        let typ = e.entity_type.trim();
        let aktion = e.action.trim();
        let Some(akt_lbl) = aktion_label(aktion) else {
            continue;
        };
        if typ.is_empty() || nicht_protokollieren(typ) {
            continue;
        }
        if e.source.as_deref().is_some_and(|s| s.ends_with(":zurueck")) {
            continue;
        }
        let name = name_von(e);
        if name.is_empty() {
            continue;
        }

        let key = (typ.to_string(), aktion.to_string());
        let entry = gruppen.entry(key.clone()).or_insert_with(|| {
            reihenfolge.push(key.clone());
            (BTreeSet::new(), Vec::new())
        });
        if entry.0.insert(name.clone()) {
            entry.1.push(name);
        }
        let _ = akt_lbl;
    }

    reihenfolge
        .into_iter()
        .filter_map(|key| {
            let (_, namen) = gruppen.remove(&key)?;
            let (einzahl, mehrzahl) = typ_label(&key.0);
            let akt_lbl = aktion_label(&key.1)?;
            let label = if namen.len() > 1 { mehrzahl } else { einzahl };
            Some(format!("{label} {akt_lbl}: {}", namen.join(", ")))
        })
        .collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ProtokollGrenze {
    Id(i64),
    Keine,
}

/// Findet die Grenze, ab der ein Abend "neu" ist (ID des jüngsten Sitzungs-Eintrags).
pub fn protokoll_grenze(changelog: &[RecapChangelogEintrag]) -> ProtokollGrenze {
    changelog
        .iter()
        .filter(|e| e.entity_type == "session" && e.action == "create")
        .map(|e| e.id)
        .max()
        .map(ProtokollGrenze::Id)
        .unwrap_or(ProtokollGrenze::Keine)
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SitzungsEntwurf {
    pub session_number: i64,
    pub date: String,
    pub players_present: Vec<String>,
    pub summary: String,
    pub decisions: String,
    pub cliffhanger: String,
    pub linked_scene_ids: Vec<i64>,
    pub aus_protokoll: usize,
}

/// Baut den Entwurf einer neuen Sitzung aus bisherigen Sitzungen und Changelog.
pub fn entwurf_aus_changelog(
    sessions: &[RecapSitzung],
    changelog: &[RecapChangelogEintrag],
    heute: Option<&str>,
) -> SitzungsEntwurf {
    let letzte = sessions.iter().max_by_key(|s| s.session_number);

    let relevant: Vec<RecapChangelogEintrag> = match protokoll_grenze(changelog) {
        ProtokollGrenze::Id(id) => eintraege_seit(changelog, None)
            .into_iter()
            .filter(|e| e.id > id)
            .collect(),
        ProtokollGrenze::Keine => eintraege_seit(changelog, letzte.map(|s| s.created_at.as_str())),
    };

    let notizen: Vec<String> = relevant
        .iter()
        .filter(|e| ist_schnellnotiz(e))
        .filter_map(|e| {
            parse_json_objekt(e.new_value.as_deref())
                .and_then(|m| {
                    m.get("content")
                        .and_then(|v| v.as_str())
                        .map(str::to_string)
                })
                .map(|c| format!("- {c}"))
        })
        .collect();

    let nicht_schnell: Vec<RecapChangelogEintrag> = relevant
        .into_iter()
        .filter(|e| !ist_schnellnotiz(e))
        .collect();
    let mut zeilen = fasse_zusammen(&nicht_schnell);
    if !notizen.is_empty() {
        zeilen.push(format!("{SCHNELLNOTIZ_ORDNER}:\n{}", notizen.join("\n")));
    }

    let aus_protokoll = zeilen.len();
    SitzungsEntwurf {
        session_number: letzte.map(|s| s.session_number).unwrap_or(0) + 1,
        date: heute.map(str::to_string).unwrap_or_else(heute_lokal),
        players_present: letzte
            .map(|s| s.players_present.clone())
            .unwrap_or_default(),
        summary: zeilen.join("\n"),
        decisions: String::new(),
        cliffhanger: String::new(),
        linked_scene_ids: Vec::new(),
        aus_protokoll,
    }
}

/// Entwurf für "Abend abschließen": Protokollentwurf ergänzt um Chronik und Würfelbilanz.
pub fn abend_entwurf(
    sessions: &[RecapSitzung],
    changelog: &[RecapChangelogEintrag],
    chronik: &[RecapChronikEintrag],
    wuerfe: &[RecapWurfEintrag],
    t: Uebersetzer<'_>,
    heute: Option<&str>,
) -> SitzungsEntwurf {
    let mut entwurf = entwurf_aus_changelog(sessions, changelog, heute);
    let seit = sessions
        .iter()
        .map(|s| s.created_at.as_str())
        .filter(|s| !s.is_empty())
        .max();
    let neu = |zeit: &str| -> bool {
        match seit {
            None => true,
            Some(s) => zeit > s,
        }
    };

    let mut teile = Vec::new();
    if !entwurf.summary.is_empty() {
        teile.push(entwurf.summary.clone());
    }

    let ereignisse: Vec<String> = chronik
        .iter()
        .filter(|e| neu(&e.created_at))
        .map(|e| format!("- {}", e.text))
        .collect();
    if !ereignisse.is_empty() {
        teile.push(format!(
            "{}\n{}",
            t("eveningChronicle", &[]),
            ereignisse.join("\n")
        ));
    }

    let abend: Vec<&RecapWurfEintrag> = wuerfe.iter().filter(|w| neu(&w.timestamp)).collect();
    if !abend.is_empty() {
        let zaehle = |anfang: &str| -> usize {
            abend
                .iter()
                .filter(|w| w.outcome.starts_with(anfang))
                .count()
        };
        let n = abend.len().to_string();
        let gold = zaehle("Kritischer Erfolg").to_string();
        let schwarz = zaehle("Kritischer Misserfolg").to_string();
        teile.push(t(
            "eveningDice",
            &[("n", &n), ("gold", &gold), ("schwarz", &schwarz)],
        ));
    }

    entwurf.summary = teile.join("\n\n");
    entwurf
}

#[cfg(test)]
mod tests {
    use super::*;

    fn eintrag(
        id: i64,
        typ: &str,
        aktion: &str,
        name: &str,
        timestamp: Option<&str>,
    ) -> RecapChangelogEintrag {
        let payload = Some(serde_json::json!({ "name": name }).to_string());
        RecapChangelogEintrag {
            id,
            entity_type: typ.to_string(),
            action: aktion.to_string(),
            old_value: if aktion == "delete" {
                payload.clone()
            } else {
                None
            },
            new_value: if aktion == "delete" { None } else { payload },
            source: None,
            timestamp: timestamp.map(str::to_string),
        }
    }

    #[test]
    fn eintraege_seit_dreht_chronologisch_und_filtert() {
        let log = [
            eintrag(3, "npc", "create", "Ghul", Some("2026-09-03 21:00:00")),
            eintrag(2, "npc", "create", "Bela", Some("2026-09-02 20:00:00")),
            eintrag(1, "npc", "create", "Alrik", Some("2026-09-01 19:00:00")),
        ];
        let ids: Vec<i64> = eintraege_seit(&log, None)
            .into_iter()
            .map(|e| e.id)
            .collect();
        assert_eq!(ids, vec![1, 2, 3]);

        let seit_ids: Vec<i64> = eintraege_seit(&log, Some("2026-09-02 20:00:00"))
            .into_iter()
            .map(|e| e.id)
            .collect();
        assert_eq!(seit_ids, vec![3]);
        assert_eq!(eintraege_seit(&log, Some("kein Datum")).len(), 3);

        let kaputt = [RecapChangelogEintrag {
            id: 9,
            entity_type: "npc".to_string(),
            action: "create".to_string(),
            ..Default::default()
        }];
        assert_eq!(
            eintraege_seit(&kaputt, Some("2026-09-02 20:00:00")).len(),
            1
        );
    }

    #[test]
    fn fasse_zusammen_gruppiert_und_entfernt_doppel_und_zurueck() {
        let zeilen = fasse_zusammen(&[
            eintrag(1, "npc", "create", "Ghul", None),
            eintrag(2, "npc", "create", "Plünderer", None),
            eintrag(3, "scene", "update", "Der Hafen bei Nacht", None),
            RecapChangelogEintrag {
                id: 4,
                entity_type: "plot_hook".to_string(),
                action: "create".to_string(),
                new_value: Some(r#"{"description":"Wer schrieb den Brief?"}"#.to_string()),
                ..Default::default()
            },
            RecapChangelogEintrag {
                source: Some("ki:abc:zurueck".to_string()),
                ..eintrag(5, "npc", "create", "Verworfen", None)
            },
            eintrag(6, "character", "update", "Alrik", None),
            eintrag(7, "character", "update", "Alrik", None),
            eintrag(8, "item", "delete", "Laterne", None),
        ]);
        assert_eq!(
            zeilen,
            vec![
                "NSCs angelegt: Ghul, Plünderer",
                "Szene geändert: Der Hafen bei Nacht",
                "Plot-Hook angelegt: Wer schrieb den Brief?",
                "Charakter geändert: Alrik",
                "Gegenstand gelöscht: Laterne",
            ]
        );
    }

    #[test]
    fn entwurf_und_protokollgrenze_in_gleicher_sekunde() {
        let gleiche_sekunde = "2026-09-03 22:00:00";
        let log = [
            eintrag(3, "npc", "create", "Plünderer", Some(gleiche_sekunde)),
            eintrag(2, "session", "create", "Sitzung 1", Some(gleiche_sekunde)),
            eintrag(1, "npc", "create", "Ghul", Some(gleiche_sekunde)),
        ];
        assert_eq!(protokoll_grenze(&log), ProtokollGrenze::Id(2));
        let sessions = [RecapSitzung {
            session_number: 1,
            players_present: vec!["Anna".to_string()],
            created_at: gleiche_sekunde.to_string(),
        }];
        let entwurf = entwurf_aus_changelog(&sessions, &log, Some("2026-09-04"));
        assert_eq!(entwurf.session_number, 2);
        assert_eq!(entwurf.date, "2026-09-04");
        assert!(entwurf.summary.contains("Plünderer"));
        assert!(!entwurf.summary.contains("Ghul"));
        assert!(!entwurf.summary.contains("Sitzung"));
    }

    #[test]
    fn schnellnotizen_und_abend_entwurf() {
        let notiz = |id: i64, content: &str, folder: &str| RecapChangelogEintrag {
            id,
            entity_type: "note".to_string(),
            action: "create".to_string(),
            timestamp: Some("2026-09-25 20:00:00".to_string()),
            new_value: Some(
                serde_json::json!({
                    "title": content.chars().take(10).collect::<String>(),
                    "content": content,
                    "folder": folder,
                })
                .to_string(),
            ),
            ..Default::default()
        };
        let entwurf = entwurf_aus_changelog(
            &[],
            &[
                notiz(3, "20:14 — Bela hat den Ring eingesteckt", "Schnellnotizen"),
                notiz(2, "Plan für später", "Allgemein"),
            ],
            Some("2026-09-25"),
        );
        assert!(
            entwurf
                .summary
                .contains("Schnellnotizen:\n- 20:14 — Bela hat den Ring eingesteckt")
        );
        assert!(entwurf.summary.contains("Notiz angelegt: Plan für s"));
        assert!(!entwurf.summary.contains("Notiz angelegt: 20:14"));

        let t = |k: &str, p: &[(&str, &str)]| -> String {
            if p.is_empty() {
                k.to_string()
            } else {
                let s = p
                    .iter()
                    .map(|(a, b)| format!("{a}={b}"))
                    .collect::<Vec<_>>()
                    .join(",");
                format!("{k}({s})")
            }
        };
        let abend = abend_entwurf(
            &[RecapSitzung {
                session_number: 3,
                players_present: vec![],
                created_at: "2026-09-01 22:00:00".to_string(),
            }],
            &[],
            &[
                RecapChronikEintrag {
                    text: "Alt".to_string(),
                    created_at: "2026-08-30 20:00:00".to_string(),
                },
                RecapChronikEintrag {
                    text: "Der Hafenmeister flieht.".to_string(),
                    created_at: "2026-09-24 20:00:00".to_string(),
                },
            ],
            &[
                RecapWurfEintrag {
                    outcome: "Kritischer Erfolg".to_string(),
                    timestamp: "2026-09-24 20:10:00".to_string(),
                },
                RecapWurfEintrag {
                    outcome: "Erfolg".to_string(),
                    timestamp: "2026-09-24 20:20:00".to_string(),
                },
                RecapWurfEintrag {
                    outcome: "Kritischer Misserfolg".to_string(),
                    timestamp: "2026-08-01 20:00:00".to_string(),
                },
            ],
            &t,
            Some("2026-09-24"),
        );
        assert_eq!(abend.session_number, 4);
        assert!(abend.summary.contains("- Der Hafenmeister flieht."));
        assert!(!abend.summary.contains("Alt"));
        assert!(abend.summary.contains("eveningDice(n=2,gold=1,schwarz=0)"));
    }
}
