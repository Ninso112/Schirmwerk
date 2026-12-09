//! Kompendium: die ganze Kampagne als lesbares Dokument (Kapitel -> Einträge -> Felder).
//! Die Spielerfassung lässt alles weg, was hinter den Schirm gehört.

use std::collections::HashSet;

use crate::beziehungsnetz::{Beziehung, NetzZielEintrag, NetzZiele, beziehungs_ziel_name};
use crate::constants::{SCENE_STATUS_ACTIVE, SCENE_STATUS_DONE};
use crate::inventory::{InventarFigur, traeger_nach_gegenstand, vergleichs_name};
use crate::kalender::{Uebersetzer, zeit_text};
use crate::regelwerk::SkillKategorien;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KompendiumEintrag {
    /// `None` = Fließtext ohne Überschrift (Rückblick); `Some("")` = `"—"`.
    pub titel: Option<String>,
    pub untertitel: String,
    pub felder: Vec<(String, String)>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KompendiumKapitel {
    pub titel: String,
    pub eintraege: Vec<KompendiumEintrag>,
}

#[derive(Debug, Clone, Default)]
pub struct KompSzene<'a> {
    pub title: &'a str,
    pub act: i64,
    pub chapter: i64,
    pub sort_order: i64,
    pub status: &'a str,
    pub description: &'a str,
    pub dm_notes: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompPlotHook<'a> {
    pub description: &'a str,
    pub resolved: bool,
}

static LEERE_SKILLS: SkillKategorien = std::collections::BTreeMap::new();

#[derive(Debug, Clone)]
pub struct KompCharakter<'a> {
    pub id: i64,
    pub name: &'a str,
    pub profession: &'a str,
    pub age: Option<i64>,
    pub hp_current: Option<i64>,
    pub hp_max: i64,
    pub background: &'a str,
    pub skills: &'a SkillKategorien,
    pub inventory: &'a [String],
    pub relationships: &'a [Beziehung],
    pub notes: &'a str,
}

impl Default for KompCharakter<'_> {
    fn default() -> Self {
        Self {
            id: 0,
            name: "",
            profession: "",
            age: None,
            hp_current: None,
            hp_max: 0,
            background: "",
            skills: &LEERE_SKILLS,
            inventory: &[],
            relationships: &[],
            notes: "",
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct KompRuhmeshalle<'a> {
    pub name: &'a str,
    pub art: &'a str,
    pub profession: &'a str,
    pub datum: &'a str,
    pub letzte_worte: &'a str,
    pub taten: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompNpc<'a> {
    pub id: i64,
    pub name: &'a str,
    pub role: &'a str,
    pub faction: &'a str,
    pub description: &'a str,
    pub disposition: &'a str,
    pub motivation: &'a str,
    pub hp_current: Option<i64>,
    pub hp_max: i64,
    pub specials: &'a str,
    pub relationships: &'a [Beziehung],
    pub notes: &'a str,
    pub bekannt: bool,
}

#[derive(Debug, Clone, Default)]
pub struct KompOrt<'a> {
    pub id: i64,
    pub name: &'a str,
    pub typ: &'a str,
    pub description: &'a str,
    pub atmosphere: &'a str,
    pub secrets: &'a str,
    pub bekannt: bool,
}

#[derive(Debug, Clone, Default)]
pub struct KompFraktion<'a> {
    pub id: i64,
    pub name: &'a str,
    pub alignment: &'a str,
    pub description: &'a str,
    pub goals: &'a str,
    pub secrets: &'a str,
    pub bekannt: bool,
}

#[derive(Debug, Clone, Default)]
pub struct KompQuest<'a> {
    pub title: &'a str,
    pub status: &'a str,
    pub priority: &'a str,
    pub description: &'a str,
    pub reward: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompItem<'a> {
    pub name: &'a str,
    pub quantity: i64,
    pub category: &'a str,
    pub rarity: &'a str,
    pub value: &'a str,
    pub description: &'a str,
    pub effect: &'a str,
    pub notes: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompHinweis<'a> {
    pub title: &'a str,
    pub text: &'a str,
    pub notes: &'a str,
    pub revealed: bool,
}

#[derive(Debug, Clone, Default)]
pub struct KompChronik<'a> {
    pub text: &'a str,
    pub world_minutes: Option<i64>,
}

#[derive(Debug, Clone, Default)]
pub struct KompSitzung<'a> {
    pub session_number: Option<i64>,
    pub date: &'a str,
    pub players_present: &'a [String],
    pub summary: &'a str,
    pub decisions: &'a str,
    pub cliffhanger: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompNotiz<'a> {
    pub title: &'a str,
    pub folder: &'a str,
    pub content: &'a str,
}

#[derive(Debug, Clone, Default)]
pub struct KompZufallstabelle<'a> {
    pub name: &'a str,
    pub entries: &'a [String],
}

#[derive(Debug, Clone, Default)]
pub struct KompendiumDaten<'a> {
    pub scenes: &'a [KompSzene<'a>],
    pub plot_hooks: &'a [KompPlotHook<'a>],
    pub characters: &'a [KompCharakter<'a>],
    pub hall: &'a [KompRuhmeshalle<'a>],
    pub npcs: &'a [KompNpc<'a>],
    pub locations: &'a [KompOrt<'a>],
    pub factions: &'a [KompFraktion<'a>],
    pub quests: &'a [KompQuest<'a>],
    pub items: &'a [KompItem<'a>],
    pub clues: &'a [KompHinweis<'a>],
    pub chronicle: &'a [KompChronik<'a>],
    pub sessions: &'a [KompSitzung<'a>],
    pub notes: &'a [KompNotiz<'a>],
    pub random_tables: &'a [KompZufallstabelle<'a>],
}

fn join_non_empty(teile: &[&str], sep: &str) -> String {
    teile
        .iter()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join(sep)
}

fn felder(fuer_spieler: bool, eintraege: Vec<(String, String, bool)>) -> Vec<(String, String)> {
    eintraege
        .into_iter()
        .filter(|(_, wert, nur_sl)| !(fuer_spieler && *nur_sl) && !wert.trim().is_empty())
        .map(|(label, wert, _)| (label, wert.trim().to_string()))
        .collect()
}

fn skills_text(skills: &SkillKategorien) -> String {
    skills
        .iter()
        .flat_map(|(kategorie, werte)| {
            werte
                .iter()
                .map(move |(name, wert)| format!("{kategorie}/{name}: {wert}"))
        })
        .collect::<Vec<_>>()
        .join(", ")
}

fn beziehungen_text(rels: &[Beziehung], ziele: &NetzZiele<'_>) -> String {
    rels.iter()
        .filter_map(|b| {
            let name = beziehungs_ziel_name(b, ziele)?;
            Some(if b.text.is_empty() {
                name.to_string()
            } else {
                format!("{name} — {}", b.text)
            })
        })
        .collect::<Vec<_>>()
        .join("\n")
}

/// Baut das strukturierte Kompendium (für Spielleitung oder gefiltert für Spieler).
pub fn baue_kompendium(
    d: &KompendiumDaten<'_>,
    fuer_spieler: bool,
    t: Uebersetzer<'_>,
) -> Vec<KompendiumKapitel> {
    let sp = fuer_spieler;
    let mut kapitel = Vec::new();
    let mut kapitel_mit = |titel: String, eintraege: Vec<KompendiumEintrag>| {
        if !eintraege.is_empty() {
            kapitel.push(KompendiumKapitel { titel, eintraege });
        }
    };

    let char_ziele: Vec<NetzZielEintrag<'_>> = d
        .characters
        .iter()
        .map(|c| NetzZielEintrag {
            id: c.id,
            name: c.name,
        })
        .collect();
    let all_npc_ziele: Vec<NetzZielEintrag<'_>> = d
        .npcs
        .iter()
        .map(|n| NetzZielEintrag {
            id: n.id,
            name: n.name,
        })
        .collect();
    let bek_npc_ziele: Vec<NetzZielEintrag<'_>> = d
        .npcs
        .iter()
        .filter(|n| !sp || n.bekannt)
        .map(|n| NetzZielEintrag {
            id: n.id,
            name: n.name,
        })
        .collect();
    let all_fac_ziele: Vec<NetzZielEintrag<'_>> = d
        .factions
        .iter()
        .map(|f| NetzZielEintrag {
            id: f.id,
            name: f.name,
        })
        .collect();
    let bek_fac_ziele: Vec<NetzZielEintrag<'_>> = d
        .factions
        .iter()
        .filter(|f| !sp || f.bekannt)
        .map(|f| NetzZielEintrag {
            id: f.id,
            name: f.name,
        })
        .collect();
    let all_loc_ziele: Vec<NetzZielEintrag<'_>> = d
        .locations
        .iter()
        .map(|l| NetzZielEintrag {
            id: l.id,
            name: l.name,
        })
        .collect();
    let bek_loc_ziele: Vec<NetzZielEintrag<'_>> = d
        .locations
        .iter()
        .filter(|l| !sp || l.bekannt)
        .map(|l| NetzZielEintrag {
            id: l.id,
            name: l.name,
        })
        .collect();

    let alle_ziele = NetzZiele {
        characters: &char_ziele,
        npcs: &all_npc_ziele,
        factions: &all_fac_ziele,
        locations: &all_loc_ziele,
    };
    let spieler_ziele = if sp {
        NetzZiele {
            characters: &char_ziele,
            npcs: &bek_npc_ziele,
            factions: &bek_fac_ziele,
            locations: &bek_loc_ziele,
        }
    } else {
        NetzZiele {
            characters: &char_ziele,
            npcs: &all_npc_ziele,
            factions: &all_fac_ziele,
            locations: &all_loc_ziele,
        }
    };

    let unbekannte_fraktionen: HashSet<String> = d
        .factions
        .iter()
        .filter(|f| sp && !f.bekannt)
        .map(|f| f.name.trim().to_lowercase())
        .collect();
    let fraktion_von = |faction: &str| -> String {
        if unbekannte_fraktionen.contains(&faction.trim().to_lowercase()) {
            String::new()
        } else {
            faction.to_string()
        }
    };

    // Szenen
    let mut szenen: Vec<&KompSzene<'_>> = d
        .scenes
        .iter()
        .filter(|s| !sp || s.status == SCENE_STATUS_ACTIVE || s.status == SCENE_STATUS_DONE)
        .collect();
    szenen.sort_by_key(|s| (s.act, s.chapter, s.sort_order));
    kapitel_mit(
        t("netzScenes", &[]),
        szenen
            .into_iter()
            .map(|s| {
                let akt = s.act.to_string();
                let kap = s.chapter.to_string();
                let base_sub = t("kompActChapter", &[("akt", &akt), ("kapitel", &kap)]);
                let untertitel = if sp {
                    base_sub
                } else {
                    format!("{base_sub} · {}", s.status.trim())
                };
                KompendiumEintrag {
                    titel: Some(s.title.trim().to_string()),
                    untertitel,
                    felder: felder(
                        sp,
                        vec![
                            (t("kompDescription", &[]), s.description.to_string(), false),
                            (t("kompDmNotes", &[]), s.dm_notes.to_string(), true),
                        ],
                    ),
                }
            })
            .collect(),
    );

    if !sp {
        kapitel_mit(
            t("kompPlotHooks", &[]),
            d.plot_hooks
                .iter()
                .map(|h| KompendiumEintrag {
                    titel: Some(h.description.trim().to_string()),
                    untertitel: if h.resolved {
                        t("kompResolved", &[])
                    } else {
                        t("kompOpen", &[])
                    },
                    felder: Vec::new(),
                })
                .collect(),
        );
    }

    // Charaktere
    kapitel_mit(
        t("tabCharacters", &[]),
        d.characters
            .iter()
            .map(|c| {
                let age_text = c
                    .age
                    .map(|a| {
                        let a_str = a.to_string();
                        t("kompAge", &[("n", &a_str)])
                    })
                    .unwrap_or_default();
                let hp_text = if c.hp_max != 0 {
                    format!("{}/{}", c.hp_current.unwrap_or(c.hp_max), c.hp_max)
                } else {
                    String::new()
                };
                KompendiumEintrag {
                    titel: Some(c.name.trim().to_string()),
                    untertitel: join_non_empty(&[c.profession, &age_text], " · "),
                    felder: felder(
                        sp,
                        vec![
                            (t("kompHp", &[]), hp_text, false),
                            (t("kompBackground", &[]), c.background.to_string(), false),
                            (t("kompSkills", &[]), skills_text(c.skills), false),
                            (
                                t("kompInventory", &[]),
                                c.inventory
                                    .iter()
                                    .map(|s| s.trim())
                                    .filter(|s| !s.is_empty())
                                    .collect::<Vec<_>>()
                                    .join(", "),
                                false,
                            ),
                            (
                                t("charRelations", &[]),
                                beziehungen_text(c.relationships, &spieler_ziele),
                                false,
                            ),
                            (t("kompNotes", &[]), c.notes.to_string(), true),
                        ],
                    ),
                }
            })
            .collect(),
    );

    // Ruhmeshalle
    kapitel_mit(
        t("hallTitleShort", &[]),
        d.hall
            .iter()
            .map(|h| {
                let kind_key = if h.art == "ruhestand" {
                    "hallKind_ruhestand"
                } else {
                    "hallKind_tot"
                };
                let kind = t(kind_key, &[]);
                KompendiumEintrag {
                    titel: Some(h.name.trim().to_string()),
                    untertitel: join_non_empty(&[&kind, h.profession, h.datum], " · "),
                    felder: felder(
                        sp,
                        vec![
                            (t("hallLastWords", &[]), h.letzte_worte.to_string(), false),
                            (t("hallDeeds", &[]), h.taten.to_string(), false),
                        ],
                    ),
                }
            })
            .collect(),
    );

    // NSCs
    kapitel_mit(
        t("netzNpcs", &[]),
        d.npcs
            .iter()
            .filter(|n| !sp || n.bekannt)
            .map(|n| {
                let hp_text = if n.hp_max != 0 {
                    format!("{}/{}", n.hp_current.unwrap_or(n.hp_max), n.hp_max)
                } else {
                    String::new()
                };
                KompendiumEintrag {
                    titel: Some(n.name.trim().to_string()),
                    untertitel: join_non_empty(&[n.role, &fraktion_von(n.faction)], " · "),
                    felder: felder(
                        sp,
                        vec![
                            (t("kompDescription", &[]), n.description.to_string(), false),
                            (t("kompDisposition", &[]), n.disposition.to_string(), true),
                            (t("kompMotivation", &[]), n.motivation.to_string(), true),
                            (t("kompHp", &[]), hp_text, true),
                            (t("kompSpecials", &[]), n.specials.to_string(), true),
                            (
                                t("charRelations", &[]),
                                beziehungen_text(n.relationships, &alle_ziele),
                                true,
                            ),
                            (t("kompNotes", &[]), n.notes.to_string(), true),
                        ],
                    ),
                }
            })
            .collect(),
    );

    // Orte
    kapitel_mit(
        t("netzLocations", &[]),
        d.locations
            .iter()
            .filter(|l| !sp || l.bekannt)
            .map(|l| KompendiumEintrag {
                titel: Some(l.name.trim().to_string()),
                untertitel: l.typ.trim().to_string(),
                felder: felder(
                    sp,
                    vec![
                        (t("kompDescription", &[]), l.description.to_string(), false),
                        (t("kompAtmosphere", &[]), l.atmosphere.to_string(), false),
                        (t("kompSecrets", &[]), l.secrets.to_string(), true),
                    ],
                ),
            })
            .collect(),
    );

    // Fraktionen
    kapitel_mit(
        t("netzFactions", &[]),
        d.factions
            .iter()
            .filter(|f| !sp || f.bekannt)
            .map(|f| KompendiumEintrag {
                titel: Some(f.name.trim().to_string()),
                untertitel: f.alignment.trim().to_string(),
                felder: felder(
                    sp,
                    vec![
                        (t("kompDescription", &[]), f.description.to_string(), false),
                        (t("kompGoals", &[]), f.goals.to_string(), true),
                        (t("kompSecrets", &[]), f.secrets.to_string(), true),
                    ],
                ),
            })
            .collect(),
    );

    // Quests
    kapitel_mit(
        t("kompQuests", &[]),
        d.quests
            .iter()
            .map(|q| KompendiumEintrag {
                titel: Some(q.title.trim().to_string()),
                untertitel: join_non_empty(&[q.status, q.priority], " · "),
                felder: felder(
                    sp,
                    vec![
                        (t("kompDescription", &[]), q.description.to_string(), false),
                        (t("kompReward", &[]), q.reward.to_string(), false),
                    ],
                ),
            })
            .collect(),
    );

    // Gegenstände: in der Spielerfassung nur, was die Gruppe trägt
    let inv_figuren: Vec<InventarFigur<'_>> = d
        .characters
        .iter()
        .map(|c| InventarFigur {
            id: c.id,
            name: c.name,
            inventory: c.inventory,
        })
        .collect();
    let getragen = traeger_nach_gegenstand(&inv_figuren);
    kapitel_mit(
        t("tabItems", &[]),
        d.items
            .iter()
            .filter(|i| !sp || getragen.contains_key(&vergleichs_name(i.name)))
            .map(|i| {
                let mut titel = i.name.trim().to_string();
                if i.quantity > 1 {
                    titel.push_str(&format!(" ({}×)", i.quantity));
                }
                KompendiumEintrag {
                    titel: Some(titel),
                    untertitel: join_non_empty(&[i.category, i.rarity, i.value], " · "),
                    felder: felder(
                        sp,
                        vec![
                            (t("kompDescription", &[]), i.description.to_string(), false),
                            (t("kompEffect", &[]), i.effect.to_string(), false),
                            (t("kompNotes", &[]), i.notes.to_string(), true),
                        ],
                    ),
                }
            })
            .collect(),
    );

    // Hinweise
    kapitel_mit(
        t("cluesTitle", &[]),
        d.clues
            .iter()
            .filter(|h| !sp || h.revealed)
            .map(|h| KompendiumEintrag {
                titel: Some(h.title.trim().to_string()),
                untertitel: if sp {
                    String::new()
                } else if h.revealed {
                    t("clueRevealed", &[])
                } else {
                    t("clueHidden", &[])
                },
                felder: felder(
                    sp,
                    vec![
                        (t("kompContent", &[]), h.text.to_string(), false),
                        (t("kompNotes", &[]), h.notes.to_string(), true),
                    ],
                ),
            })
            .collect(),
    );

    // Chronik
    kapitel_mit(
        t("chronikTitle", &[]),
        d.chronicle
            .iter()
            .map(|e| KompendiumEintrag {
                titel: Some(e.text.trim().to_string()),
                untertitel: e.world_minutes.map(|m| zeit_text(m, t)).unwrap_or_default(),
                felder: Vec::new(),
            })
            .collect(),
    );

    // Sitzungen
    let mut sitzungen: Vec<&KompSitzung<'_>> = d.sessions.iter().collect();
    sitzungen.sort_by_key(|s| s.session_number.unwrap_or(0));
    kapitel_mit(
        t("tabSessions", &[]),
        sitzungen
            .into_iter()
            .map(|s| {
                let nr = s
                    .session_number
                    .map(|n| n.to_string())
                    .unwrap_or_else(|| "?".to_string());
                let spieler = s
                    .players_present
                    .iter()
                    .map(|p| p.trim())
                    .filter(|p| !p.is_empty())
                    .collect::<Vec<_>>()
                    .join(", ");
                KompendiumEintrag {
                    titel: Some(t("kompSession", &[("n", &nr)])),
                    untertitel: join_non_empty(&[s.date, &spieler], " · "),
                    felder: felder(
                        sp,
                        vec![
                            (t("kompSummary", &[]), s.summary.to_string(), false),
                            (t("kompDecisions", &[]), s.decisions.to_string(), false),
                            (t("kompCliffhanger", &[]), s.cliffhanger.to_string(), false),
                        ],
                    ),
                }
            })
            .collect(),
    );

    if !sp {
        kapitel_mit(
            t("tabNotes", &[]),
            d.notes
                .iter()
                .map(|n| KompendiumEintrag {
                    titel: Some(n.title.trim().to_string()),
                    untertitel: n.folder.trim().to_string(),
                    felder: felder(
                        sp,
                        vec![(t("kompContent", &[]), n.content.to_string(), false)],
                    ),
                })
                .collect(),
        );
        kapitel_mit(
            t("randomTablesTitle", &[]),
            d.random_tables
                .iter()
                .map(|r| {
                    let eintraege_text = r
                        .entries
                        .iter()
                        .map(|e| e.trim())
                        .filter(|e| !e.is_empty())
                        .enumerate()
                        .map(|(i, e)| format!("{}. {e}", i + 1))
                        .collect::<Vec<_>>()
                        .join("\n");
                    let felder = if eintraege_text.is_empty() {
                        Vec::new()
                    } else {
                        vec![(t("kompEntries", &[]), eintraege_text)]
                    };
                    KompendiumEintrag {
                        titel: Some(r.name.trim().to_string()),
                        untertitel: String::new(),
                        felder,
                    }
                })
                .collect(),
        );
    }

    kapitel
}

/// Rendert die Gliederung als Markdown.
pub fn kompendium_als_markdown(titel: &str, stand: &str, kapitel: &[KompendiumKapitel]) -> String {
    let mut teile = vec![format!("# {titel}"), format!("_{stand}_")];
    for k in kapitel {
        teile.push(format!("## {}", k.titel));
        for e in &k.eintraege {
            if let Some(t) = &e.titel {
                let ueberschrift = if t.is_empty() { "—" } else { t.as_str() };
                teile.push(format!("### {ueberschrift}"));
            }
            if !e.untertitel.is_empty() {
                teile.push(format!("_{}_", e.untertitel));
            }
            for (label, wert) in &e.felder {
                if label.is_empty() {
                    teile.push(wert.clone());
                } else {
                    teile.push(format!("**{label}**\n\n{wert}"));
                }
            }
        }
    }
    format!("{}\n", teile.join("\n\n"))
}

fn escape_html_text(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&#39;")
}

/// Rendert die Gliederung als druckbares HTML-Dokument.
pub fn kompendium_als_html(titel: &str, stand: &str, kapitel: &[KompendiumKapitel]) -> String {
    let mut body = format!(
        "<h1>{}</h1>\n<p class=\"meta\">{}</p>\n",
        escape_html_text(titel),
        escape_html_text(stand)
    );
    for k in kapitel {
        body.push_str(&format!("<h2>{}</h2>\n", escape_html_text(&k.titel)));
        for e in &k.eintraege {
            if let Some(t) = &e.titel {
                let h = if t.is_empty() { "—" } else { t.as_str() };
                body.push_str(&format!("<h3>{}</h3>\n", escape_html_text(h)));
            }
            if !e.untertitel.is_empty() {
                body.push_str(&format!(
                    "<p class=\"meta\">{}</p>\n",
                    escape_html_text(&e.untertitel)
                ));
            }
            for (label, wert) in &e.felder {
                let html_val = escape_html_text(wert).replace('\n', "<br>");
                if label.is_empty() {
                    body.push_str(&format!("<p>{html_val}</p>\n"));
                } else {
                    body.push_str(&format!(
                        "<p><strong>{}:</strong> {html_val}</p>\n",
                        escape_html_text(label)
                    ));
                }
            }
        }
    }
    format!(
        "<!DOCTYPE html>\n<html lang=\"de\">\n<head>\n<meta charset=\"UTF-8\">\n<title>{}</title>\n\
<style>\n@media print {{ @page {{ margin: 1.5cm; }} }}\n\
body {{ font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 900px; margin: 0 auto; padding: 20px; color: #222; }}\n\
h1 {{ color: #1a1a2e; border-bottom: 2px solid #16213e; padding-bottom: 8px; }}\n\
h2 {{ color: #16213e; margin-top: 24px; }} h3 {{ margin-top: 16px; }}\n\
.meta {{ color: #666; font-size: 0.9em; }}\n</style>\n</head>\n<body>\n{body}</body>\n</html>\n",
        escape_html_text(titel)
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_t(key: &str, params: &[(&str, &str)]) -> String {
        if params.is_empty() {
            key.to_string()
        } else {
            let pairs: Vec<String> = params.iter().map(|(k, v)| format!("{k}={v}")).collect();
            format!("{key}({})", pairs.join(","))
        }
    }

    #[test]
    fn spiel_vs_spielerfassung_filtert_geheimes_und_unbekanntes() {
        let scenes = [
            KompSzene {
                title: "Später",
                act: 1,
                chapter: 2,
                status: "Geplant",
                description: "GEPLANT",
                ..Default::default()
            },
            KompSzene {
                title: "Hafen",
                act: 1,
                chapter: 1,
                status: "Aktiv",
                description: "Nebel.",
                dm_notes: "GEHEIM-SZENE",
                ..Default::default()
            },
        ];
        let plot_hooks = [KompPlotHook {
            description: "GEHEIM-HOOK",
            resolved: false,
        }];
        let npcs = [KompNpc {
            id: 1,
            name: "Bela",
            role: "Händlerin",
            description: "Freundlich.",
            motivation: "GEHEIM-MOTIV",
            notes: "GEHEIM-NPC",
            bekannt: true,
            ..Default::default()
        }];
        let locations = [KompOrt {
            id: 1,
            name: "Ravenna",
            typ: "Stadt",
            secrets: "GEHEIM-ORT",
            bekannt: true,
            ..Default::default()
        }];
        let factions = [KompFraktion {
            id: 1,
            name: "Gilde",
            goals: "GEHEIM-ZIEL",
            secrets: "GEHEIM-FRAKTION",
            bekannt: true,
            ..Default::default()
        }];
        let items = [KompItem {
            name: "Laterne",
            quantity: 2,
            notes: "GEHEIM-ITEM",
            ..Default::default()
        }];
        let notes = [KompNotiz {
            title: "GEHEIM-NOTIZ",
            content: "x",
            ..Default::default()
        }];
        let entries = vec!["a".to_string()];
        let random_tables = [KompZufallstabelle {
            name: "GEHEIM-TABELLE",
            entries: &entries,
        }];
        let sessions = [
            KompSitzung {
                session_number: Some(2),
                summary: "Zweite",
                ..Default::default()
            },
            KompSitzung {
                session_number: Some(1),
                summary: "Erste",
                ..Default::default()
            },
        ];

        let daten = KompendiumDaten {
            scenes: &scenes,
            plot_hooks: &plot_hooks,
            npcs: &npcs,
            locations: &locations,
            factions: &factions,
            items: &items,
            notes: &notes,
            random_tables: &random_tables,
            sessions: &sessions,
            ..Default::default()
        };

        let sl_md =
            kompendium_als_markdown("Ravenna", "Stand", &baue_kompendium(&daten, false, &test_t));
        for geheim in [
            "GEHEIM-SZENE",
            "GEHEIM-HOOK",
            "GEHEIM-MOTIV",
            "GEHEIM-ORT",
            "GEHEIM-FRAKTION",
            "GEHEIM-ITEM",
            "GEHEIM-NOTIZ",
            "GEHEIM-TABELLE",
            "GEPLANT",
        ] {
            assert!(sl_md.contains(geheim), "{geheim} fehlt");
        }
        assert!(sl_md.find("### Hafen").unwrap() < sl_md.find("### Später").unwrap());
        assert!(sl_md.find("Erste").unwrap() < sl_md.find("Zweite").unwrap());

        let sp_md =
            kompendium_als_markdown("Ravenna", "Stand", &baue_kompendium(&daten, true, &test_t));
        assert!(!sp_md.contains("GEHEIM"));
        assert!(!sp_md.contains("GEPLANT"));
        assert!(sp_md.contains("### Hafen"));
        assert!(sp_md.contains("Freundlich."));
    }

    #[test]
    fn verraet_unbekanntes_nicht_ueber_umwege_und_gegenstaende_und_hinweise() {
        let inv = vec!["laterne".to_string()];
        let rels = [
            Beziehung {
                typ: crate::beziehungsnetz::BeziehungsTyp::Npc,
                id: 2,
                text: "wird beschattet".to_string(),
            },
            Beziehung {
                typ: crate::beziehungsnetz::BeziehungsTyp::Npc,
                id: 3,
                text: "Freund".to_string(),
            },
        ];
        let chars = [KompCharakter {
            id: 1,
            name: "Alrik",
            inventory: &inv,
            relationships: &rels,
            ..Default::default()
        }];
        let npcs = [
            KompNpc {
                id: 2,
                name: "GEHEIM-SCHURKE",
                bekannt: false,
                ..Default::default()
            },
            KompNpc {
                id: 3,
                name: "Wirt",
                faction: "GEHEIM-KULT",
                bekannt: true,
                ..Default::default()
            },
        ];
        let factions = [KompFraktion {
            id: 1,
            name: "GEHEIM-KULT",
            bekannt: false,
            ..Default::default()
        }];
        let items = [
            KompItem {
                name: "Laterne",
                ..Default::default()
            },
            KompItem {
                name: "GEHEIM-SCHATZ",
                ..Default::default()
            },
        ];
        let clues = [
            KompHinweis {
                title: "Offen",
                text: "a",
                revealed: true,
                ..Default::default()
            },
            KompHinweis {
                title: "GEHEIM-HINWEIS",
                text: "b",
                notes: "x",
                revealed: false,
            },
        ];

        let daten = KompendiumDaten {
            characters: &chars,
            npcs: &npcs,
            factions: &factions,
            items: &items,
            clues: &clues,
            ..Default::default()
        };

        let sp_md = kompendium_als_markdown("K", "S", &baue_kompendium(&daten, true, &test_t));
        assert!(sp_md.contains("Wirt"));
        assert!(sp_md.contains("### Laterne"));
        assert!(sp_md.contains("### Offen"));
        assert!(!sp_md.contains("GEHEIM"));

        let sl_md = kompendium_als_markdown("K", "S", &baue_kompendium(&daten, false, &test_t));
        assert!(sl_md.contains("GEHEIM-SCHURKE"));
        assert!(sl_md.contains("GEHEIM-KULT"));
        assert!(sl_md.contains("GEHEIM-SCHATZ"));
        assert!(sl_md.contains("GEHEIM-HINWEIS"));
    }

    #[test]
    fn leerer_name_bekommt_strich_und_none_bleibt_fliesstext() {
        let kapitel = vec![KompendiumKapitel {
            titel: "NSCs".to_string(),
            eintraege: vec![
                KompendiumEintrag {
                    titel: Some(String::new()),
                    untertitel: String::new(),
                    felder: vec![("Beschreibung".to_string(), "Namenlos".to_string())],
                },
                KompendiumEintrag {
                    titel: None,
                    untertitel: String::new(),
                    felder: vec![(String::new(), "Fließtext".to_string())],
                },
            ],
        }];
        let md = kompendium_als_markdown("K", "S", &kapitel);
        assert!(md.contains("### —"));
        assert!(!md.contains("****"));
        assert!(md.contains("Fließtext"));
    }
}
