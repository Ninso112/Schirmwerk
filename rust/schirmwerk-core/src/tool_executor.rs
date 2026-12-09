//! Führt alle 43 KI-Werkzeuge gegen `KampagneDb`, `BestiaryDb` und `RegelwerkText` aus.
//! Port von `src/main/toolExecutor.js`.

use serde_json::{json, Map, Value};

use crate::ansehen::{ansehen_key, ist_feindlich, klemme_ansehen};
use crate::bestiary::{build_encounter, BestiaryTemplate, EncounterAuswahl};
use crate::beziehungsnetz::{beziehungs_ziel_name, Beziehung, NetzZielEintrag, NetzZiele};
use crate::constants::{
    Begabung, ITEM_CATEGORIES, ITEM_RARITIES, NPC_CATEGORIES, NPC_CATEGORY_STORY,
    NPC_DISPOSITIONS, NPC_DISPOSITION_NEUTRAL, SCENE_STATUSES, SCENE_STATUS_ACTIVE,
    SCENE_STATUS_PLANNED, SKILL_CATEGORIES,
};
use crate::db::models::{Character, Location, Npc};
use crate::db::{BestiaryDb, BestiaryFilter, KampagneDb};
use crate::dice::{
    evaluate_w100, gruppenprobe, proben_wert, roll_die, roll_formula, GruppenprobeCharakter,
    ProbeKind,
};
use crate::i18n::{t_with, Locale};
use crate::inventory::{inventar_entfernen, inventar_ergaenzen};
use crate::kalender::{lese_kalender, zeit_text, KALENDER_META_KEY};
use crate::patzer::{patzer_folge, PatzerTabelle};
use crate::random_tables::{
    gueltige_eintraege_slice, tabellen_log_eintrag, wuerfle_tabelle, MAX_TABLE_ENTRIES,
};
use crate::regelwerk::{
    begabung_der_probe, bewusstlos_durch, BewusstlosGrund, SkillKategorien, MAX_FAEHIGKEIT,
    START_LP,
};
use crate::regelwerk_text::RegelwerkText;
use crate::tags::{
    ausgeschlossene_tags, lese_item_filter, normalisiere_tags, tags_als_liste, ITEM_FILTER_META_KEY,
};
use crate::zeit::heute_lokal;

const NPC_UPDATABLE_FIELDS: &[&str] = &[
    "role",
    "description",
    "motivation",
    "disposition",
    "faction",
    "category",
    "hp_current",
    "hp_max",
    "skills",
    "attacks",
    "specials",
    "notes",
    "bekannt",
];

pub fn tool_error(tool_name: &str, code: &str, message: &str) -> String {
    format!("[ERROR:{code}] {tool_name}: {message}")
}

fn arg_str<'a>(args: &'a Value, key: &str) -> &'a str {
    args.get(key).and_then(|v| v.as_str()).unwrap_or("")
}

fn arg_opt_f64(args: &Value, key: &str) -> Option<f64> {
    match args.get(key)? {
        Value::Number(n) => n.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    }
}

fn arg_opt_i64(args: &Value, key: &str) -> Option<i64> {
    arg_opt_f64(args, key).map(|n| n.round() as i64)
}

fn unbekannt_marke(bekannt: bool) -> &'static str {
    if !bekannt {
        " [der Gruppe unbekannt]"
    } else {
        ""
    }
}

fn als_schalter(wert: &Value) -> bool {
    match wert {
        Value::Bool(b) => *b,
        Value::Number(n) => n.as_f64().unwrap_or(0.0) != 0.0,
        Value::String(s) => !matches!(
            s.trim().to_lowercase().as_str(),
            "" | "0" | "false" | "nein" | "no" | "falsch"
        ),
        Value::Null => false,
        _ => true,
    }
}

fn npc_haltung(wert: &str, sonst: &str) -> String {
    if NPC_DISPOSITIONS.contains(&wert) {
        wert.to_string()
    } else {
        sonst.to_string()
    }
}

fn npc_kategorie(wert: &str, sonst: &str) -> String {
    if NPC_CATEGORIES.contains(&wert) {
        wert.to_string()
    } else {
        sonst.to_string()
    }
}

fn npc_lp(wert: Option<&Value>, sonst: i64) -> i64 {
    let Some(v) = wert else {
        return sonst;
    };
    let n = match v {
        Value::Number(num) => num.as_f64(),
        Value::String(s) => s.trim().parse::<f64>().ok(),
        _ => None,
    };
    match n {
        Some(f) if f.is_finite() && f >= 0.0 => (f.round() as i64).min(9999),
        _ => sonst,
    }
}

fn find_char_by_name(db: &KampagneDb, name: &str) -> Option<Character> {
    let q = name.trim().to_lowercase();
    db.get_all_characters()
        .ok()?
        .into_iter()
        .find(|c| c.name.trim().to_lowercase() == q)
}

fn find_npc_by_name(db: &KampagneDb, name: &str) -> Option<Npc> {
    let q = name.trim().to_lowercase();
    db.get_all_npcs()
        .ok()?
        .into_iter()
        .find(|n| n.name.trim().to_lowercase() == q)
}

fn find_loc_by_name(db: &KampagneDb, name: &str) -> Option<Location> {
    let q = name.trim().to_lowercase();
    db.get_all_locations()
        .ok()?
        .into_iter()
        .find(|l| l.name.trim().to_lowercase() == q)
}

fn beziehungen_text(db: &KampagneDb, liste: &[Beziehung]) -> String {
    if liste.is_empty() {
        return String::new();
    }
    let chars = db.get_all_characters().unwrap_or_default();
    let npcs = db.get_all_npcs().unwrap_or_default();
    let facs = db.get_all_factions().unwrap_or_default();
    let locs = db.get_all_locations().unwrap_or_default();

    let c_pairs: Vec<NetzZielEintrag<'_>> = chars
        .iter()
        .map(|c| NetzZielEintrag {
            id: c.id,
            name: &c.name,
        })
        .collect();
    let n_pairs: Vec<NetzZielEintrag<'_>> = npcs
        .iter()
        .map(|n| NetzZielEintrag {
            id: n.id,
            name: &n.name,
        })
        .collect();
    let f_pairs: Vec<NetzZielEintrag<'_>> = facs
        .iter()
        .map(|f| NetzZielEintrag {
            id: f.id,
            name: &f.name,
        })
        .collect();
    let l_pairs: Vec<NetzZielEintrag<'_>> = locs
        .iter()
        .map(|l| NetzZielEintrag {
            id: l.id,
            name: &l.name,
        })
        .collect();

    let ziele = NetzZiele {
        characters: &c_pairs,
        npcs: &n_pairs,
        factions: &f_pairs,
        locations: &l_pairs,
    };

    liste
        .iter()
        .filter_map(|b| {
            let ziel_name = beziehungs_ziel_name(b, &ziele)?;
            if b.text.trim().is_empty() {
                Some(ziel_name.to_string())
            } else {
                Some(format!("{ziel_name} ({})", b.text))
            }
        })
        .collect::<Vec<_>>()
        .join("; ")
}

fn chronik_zeit(minuten: i64) -> String {
    zeit_text(minuten, &|key, params| t_with(key, params, Locale::De))
}

fn db_timestamp_heute() -> String {
    let heute = heute_lokal();
    let ts = chrono::Local::now().format("%Y-%m-%dT%H:%M:%S").to_string();
    let _ = heute;
    ts
}

fn bestiary_templates_or_err(
    bestiary: Option<&BestiaryDb>,
    filter: &BestiaryFilter,
) -> Result<Vec<BestiaryTemplate>, String> {
    let Some(bdb) = bestiary else {
        return Err("Keine Bestiarium-Datenbank geöffnet.".to_string());
    };
    bdb.list_templates(filter).map_err(|e| e.to_string())
}

/// Führt ein KI-Werkzeug aus und gibt das Ergebnis als Text zurück.
pub fn execute_tool(
    db: &mut KampagneDb,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    tool_name: &str,
    tool_args: &Value,
) -> String {
    match execute_tool_inner(db, bestiary, rules, tool_name, tool_args) {
        Ok(res) => res,
        Err(msg) => tool_error(tool_name, "EXECUTION_ERROR", &msg),
    }
}

fn execute_tool_inner(
    db: &mut KampagneDb,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    tool_name: &str,
    tool_args: &Value,
) -> Result<String, String> {
    let map_db = |e: crate::db::DbError| e.to_string();

    match tool_name {
        // --- LESE-TOOLS ---
        "read_all_characters" => {
            let chars = db.get_all_characters().map_err(map_db)?;
            if chars.is_empty() {
                return Ok("Keine Charaktere vorhanden.".into());
            }
            Ok(chars
                .iter()
                .map(|c| {
                    let prof = if c.profession.trim().is_empty() {
                        "?"
                    } else {
                        c.profession.as_str()
                    };
                    format!("{} ({}): LP {}/{}", c.name, prof, c.hp_current, c.hp_max)
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "read_character" => {
            let name = arg_str(tool_args, "name");
            let Some(ch) = find_char_by_name(db, name) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Charakter \"{name}\" nicht gefunden."),
                ));
            };
            let mut skill_lines = Vec::new();
            for (cat, skills) in &ch.skills {
                for (sn, sv) in skills {
                    skill_lines.push(format!("  {cat}/{sn}: {sv}"));
                }
            }
            let skills_txt = if skill_lines.is_empty() {
                "  keine".into()
            } else {
                skill_lines.join("\n")
            };
            let inv_txt = if ch.inventory.is_empty() {
                "leer".into()
            } else {
                ch.inventory.join(", ")
            };
            let prof = if ch.profession.trim().is_empty() {
                "unbekannt"
            } else {
                ch.profession.as_str()
            };
            let age = ch
                .age
                .map(|a| a.to_string())
                .unwrap_or_else(|| "?".to_string());
            let bg = if ch.background.trim().is_empty() {
                "unbekannt"
            } else {
                ch.background.as_str()
            };
            let mut out = format!(
                "**{}** ({})\nLP: {}/{}\nAlter: {}\nSkills:\n{}\nInventar: {}\nHintergrund: {}",
                ch.name, prof, ch.hp_current, ch.hp_max, age, skills_txt, inv_txt, bg
            );
            let bez = beziehungen_text(db, &ch.relationships);
            if !bez.is_empty() {
                out.push_str(&format!("\nBeziehungen: {bez}"));
            }
            if !ch.ziele.is_empty() {
                let z = ch
                    .ziele
                    .iter()
                    .map(|z| format!("{} ({}/{})", z.text, z.erreicht, z.schritte))
                    .collect::<Vec<_>>()
                    .join("; ");
                out.push_str(&format!("\nPersönliche Ziele: {z}"));
            }
            Ok(out)
        }

        "read_all_npcs" => {
            let npcs = db.get_all_npcs().map_err(map_db)?;
            if npcs.is_empty() {
                return Ok("Keine NPCs vorhanden.".into());
            }
            Ok(npcs
                .iter()
                .map(|n| {
                    let rolle = if n.role.trim().is_empty() {
                        n.category.as_str()
                    } else {
                        n.role.as_str()
                    };
                    format!(
                        "{}{} ({}): {}, LP {}/{}",
                        n.name,
                        unbekannt_marke(n.bekannt),
                        rolle,
                        n.disposition,
                        n.hp_current,
                        n.hp_max
                    )
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "read_npc" => {
            let name = arg_str(tool_args, "name");
            let Some(npc) = find_npc_by_name(db, name) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("NPC \"{name}\" nicht gefunden."),
                ));
            };
            let rolle = if npc.role.trim().is_empty() {
                npc.category.as_str()
            } else {
                npc.role.as_str()
            };
            let attacks_txt = if npc.attacks.is_empty() {
                "  keine".into()
            } else {
                npc.attacks
                    .iter()
                    .map(|a| format!("  {}: {}", a.name, a.damage))
                    .collect::<Vec<_>>()
                    .join("\n")
            };
            let bez = beziehungen_text(db, &npc.relationships);
            let mut out = format!(
                "**{}**{} ({})\nDisposition: {}\nLP: {}/{}\nFraktion: {}\nBeschreibung: {}\nAngriffe:\n{}\nBesonderheiten: {}",
                npc.name,
                unbekannt_marke(npc.bekannt),
                rolle,
                npc.disposition,
                npc.hp_current,
                npc.hp_max,
                if npc.faction.trim().is_empty() { "keine" } else { npc.faction.as_str() },
                if npc.description.trim().is_empty() { "keine" } else { npc.description.as_str() },
                attacks_txt,
                if npc.specials.trim().is_empty() { "keine" } else { npc.specials.as_str() }
            );
            if !bez.is_empty() {
                out.push_str(&format!("\nBeziehungen: {bez}"));
            }
            Ok(out)
        }

        "read_current_scene" => {
            let scenes = db.get_all_story_scenes().map_err(map_db)?;
            let Some(scene) = scenes.into_iter().find(|s| s.status == SCENE_STATUS_ACTIVE) else {
                return Ok("Keine aktive Szene vorhanden.".into());
            };
            Ok(format!("**Aktive Szene:** {}\n{}", scene.title, scene.description))
        }

        "read_story_outline" => {
            let scenes = db.get_all_story_scenes().map_err(map_db)?;
            if scenes.is_empty() {
                return Ok("Keine Szenen vorhanden.".into());
            }
            Ok(scenes
                .iter()
                .map(|s| format!("Akt {}/Kap {}: [{}] {}", s.act, s.chapter, s.status, s.title))
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "read_all_items" => {
            let items = db.get_all_items().map_err(map_db)?;
            if items.is_empty() {
                return Ok("Keine Gegenstände vorhanden.".into());
            }
            Ok(items
                .iter()
                .map(|i| {
                    let menge = if i.quantity > 1 {
                        format!(" ({}x)", i.quantity)
                    } else {
                        String::new()
                    };
                    let wirkung = if i.effect.trim().is_empty() {
                        String::new()
                    } else {
                        format!(" — {}", i.effect)
                    };
                    format!("{}{} [{}, {}]{}", i.name, menge, i.category, i.rarity, wirkung)
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "create_item" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok(tool_error(
                    "create_item",
                    "INVALID_ARGS",
                    "Der Gegenstand braucht einen Namen.",
                ));
            }
            let cat_raw = arg_str(tool_args, "category");
            let category = if ITEM_CATEGORIES.contains(&cat_raw) {
                cat_raw
            } else {
                "Ausrüstung"
            };
            let rar_raw = arg_str(tool_args, "rarity");
            let rarity = if ITEM_RARITIES.contains(&rar_raw) {
                rar_raw
            } else {
                "Gewöhnlich"
            };
            let quantity = arg_opt_f64(tool_args, "quantity")
                .map(|n| n.round() as i64)
                .unwrap_or(1)
                .clamp(1, 999);

            let tags_raw = arg_str(tool_args, "tags");
            let filter_meta = db.get_meta(ITEM_FILTER_META_KEY).map_err(map_db)?;
            let filter = lese_item_filter(filter_meta.as_deref());
            let verboten = ausgeschlossene_tags(tags_raw, &filter);
            if !verboten.is_empty() {
                return Ok(tool_error(
                    "create_item",
                    "NOT_ALLOWED",
                    &format!(
                        "In dieser Kampagne gibt es keine Gegenstände mit: {}.",
                        verboten.join(", ")
                    ),
                ));
            }

            let mut data = Map::new();
            data.insert("tags".into(), Value::String(normalisiere_tags(tags_raw)));
            data.insert("name".into(), Value::String(name.to_string()));
            data.insert("category".into(), Value::String(category.to_string()));
            data.insert("rarity".into(), Value::String(rarity.to_string()));
            data.insert(
                "description".into(),
                Value::String(arg_str(tool_args, "description").to_string()),
            );
            data.insert(
                "effect".into(),
                Value::String(arg_str(tool_args, "effect").to_string()),
            );
            data.insert(
                "value".into(),
                Value::String(arg_str(tool_args, "value").to_string()),
            );
            data.insert("quantity".into(), json!(quantity));
            data.insert("location_id".into(), Value::Null);
            data.insert("notes".into(), Value::String(String::new()));

            let id = db.create_item(&data).map_err(map_db)?;
            let menge = if quantity > 1 {
                format!(", {quantity}x")
            } else {
                String::new()
            };
            Ok(format!(
                "Gegenstand \"{name}\" angelegt (ID: {id}, {category}, {rarity}{menge})."
            ))
        }

        "read_item_library" => {
            let Some(bdb) = bestiary else {
                return Ok("Keine Gegenstands-Bibliothek geöffnet.".into());
            };
            let filter_meta = db.get_meta(ITEM_FILTER_META_KEY).map_err(map_db)?;
            let filter = lese_item_filter(filter_meta.as_deref());
            let suche = arg_str(tool_args, "query");
            let vorlagen = bdb
                .list_item_vorlagen(suche, Some(&filter))
                .map_err(map_db)?;
            if vorlagen.is_empty() {
                return Ok("Keine passenden Vorlagen in der Gegenstands-Bibliothek.".into());
            }
            Ok(vorlagen
                .iter()
                .take(30)
                .map(|v| {
                    let wert = if v.value.trim().is_empty() {
                        String::new()
                    } else {
                        format!(", {}", v.value)
                    };
                    let tags = tags_als_liste(&v.tags);
                    let tags_part = if tags.is_empty() {
                        String::new()
                    } else {
                        format!(" [{}]", tags.join(", "))
                    };
                    let eff_part = if v.effect.trim().is_empty() {
                        String::new()
                    } else {
                        format!(": {}", v.effect)
                    };
                    format!(
                        "- {} ({}, {}{}){}{}",
                        v.name, v.category, v.rarity, wert, tags_part, eff_part
                    )
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "read_bestiary" => {
            let filter = BestiaryFilter {
                setting: tool_args.get("setting").and_then(|v| v.as_str()).map(str::to_string),
                species: tool_args.get("species").and_then(|v| v.as_str()).map(str::to_string),
                combat_role: tool_args
                    .get("combat_role")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                environment: tool_args
                    .get("environment")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                tag: tool_args.get("tag").and_then(|v| v.as_str()).map(str::to_string),
                difficulty: tool_args
                    .get("difficulty")
                    .and_then(|v| v.as_str())
                    .map(str::to_string),
                suche: tool_args.get("suche").and_then(|v| v.as_str()).map(str::to_string),
                ..Default::default()
            };
            let vorlagen = bestiary_templates_or_err(bestiary, &filter)?;
            if vorlagen.is_empty() {
                return Ok("Keine Vorlage im Bestiarium passt zu diesen Angaben.".into());
            }
            Ok(vorlagen
                .iter()
                .map(|v| {
                    let schlagworte: Vec<&str> =
                        v.tags.split(',').filter(|s| !s.is_empty()).collect();
                    let sw_part = if schlagworte.is_empty() {
                        String::new()
                    } else {
                        format!(" — {}", schlagworte.join(", "))
                    };
                    let sp_part = if v.specials.trim().is_empty() {
                        String::new()
                    } else {
                        format!(" — {}", v.specials)
                    };
                    format!(
                        "{} [{}, {}, {}, {}] {} LP, {}, {}{}{}",
                        v.name,
                        v.species,
                        v.setting,
                        v.combat_role,
                        v.difficulty,
                        v.hp,
                        v.environment,
                        v.occurrence,
                        sw_part,
                        sp_part
                    )
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "create_enemy_template" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok("Fehler: Die Vorlage braucht einen Namen.".into());
            }
            let Some(bdb) = bestiary else {
                return Err("Keine Bestiarium-Datenbank geöffnet.".into());
            };
            let tpl = BestiaryTemplate {
                id: None,
                name: name.to_string(),
                setting: arg_str(tool_args, "setting").to_string(),
                species: arg_str(tool_args, "species").to_string(),
                combat_role: arg_str(tool_args, "combat_role").to_string(),
                environment: arg_str(tool_args, "environment").to_string(),
                occurrence: arg_str(tool_args, "occurrence").to_string(),
                tags: arg_str(tool_args, "tags").to_string(),
                description: arg_str(tool_args, "description").to_string(),
                hp: arg_opt_i64(tool_args, "hp").unwrap_or(10).clamp(1, 9999),
                skills: Default::default(),
                attacks: Vec::new(),
                specials: arg_str(tool_args, "specials").to_string(),
                difficulty: arg_str(tool_args, "difficulty").to_string(),
            };
            bdb.create_template(&tpl).map_err(map_db)?;
            Ok(format!("Vorlage \"{name}\" liegt jetzt im Bestiarium."))
        }

        "spawn_from_template" => {
            let raw_name = arg_str(tool_args, "template_name").trim();
            if raw_name.is_empty() {
                return Ok("Fehler: Kein Vorlagenname angegeben.".into());
            }
            let gesucht = raw_name.to_lowercase();
            let alle = bestiary_templates_or_err(bestiary, &BestiaryFilter::default())?;
            let exact = alle.iter().find(|v| v.name.to_lowercase() == gesucht).cloned();
            let treffer = match exact {
                Some(t) => t,
                None => {
                    let filtered = bestiary_templates_or_err(
                        bestiary,
                        &BestiaryFilter {
                            suche: Some(gesucht),
                            ..Default::default()
                        },
                    )?;
                    let Some(first) = filtered.into_iter().next() else {
                        return Ok(format!(
                            "Fehler: Keine Vorlage namens \"{raw_name}\" im Bestiarium."
                        ));
                    };
                    first
                }
            };

            let anzahl = arg_opt_f64(tool_args, "count")
                .map(|n| n.round() as i64)
                .unwrap_or(1)
                .clamp(1, 20);
            let existing_npcs = db.get_all_npcs().map_err(map_db)?;
            let gegner = build_encounter(
                &[EncounterAuswahl {
                    template: &treffer,
                    anzahl,
                }],
                existing_npcs.iter().map(|n| n.name.as_str()),
            );

            let mut spawned_names = Vec::with_capacity(gegner.len());
            for g in gegner {
                let mut data = Map::new();
                data.insert("name".into(), Value::String(g.name.clone()));
                data.insert("role".into(), Value::String(g.role));
                data.insert("description".into(), Value::String(g.description));
                data.insert("category".into(), Value::String(g.category));
                data.insert("hp_current".into(), json!(g.hp_current));
                data.insert("hp_max".into(), json!(g.hp_max));
                data.insert("skills".into(), serde_json::to_value(&g.skills).unwrap_or(json!({})));
                data.insert("attacks".into(), serde_json::to_value(&g.attacks).unwrap_or(json!([])));
                data.insert("specials".into(), Value::String(g.specials));
                data.insert("notes".into(), Value::String(g.notes));
                let npc_id = db.create_npc(&data).map_err(map_db)?;
                if let (Some(bdb), Some(tid)) = (bestiary, treffer.id) {
                    if let Ok(Some(portrait)) = bdb.get_template_portrait(tid) {
                        let _ = db.set_portrait("npc", npc_id, &portrait);
                    }
                }
                spawned_names.push(g.name);
            }
            Ok(format!(
                "{}x \"{}\" ins Abenteuer eingesetzt: {}",
                spawned_names.len(),
                treffer.name,
                spawned_names.join(", ")
            ))
        }

        "roll_dice" => {
            let formula = arg_str(tool_args, "formula");
            let result = roll_formula(formula).map_err(|e| e.to_string())?;
            let details = result
                .results
                .iter()
                .map(|r| format!("W{}→{}", r.sides, r.roll))
                .collect::<Vec<_>>()
                .join(", ");
            let _ = db.append_dice_log(
                "",
                "",
                None,
                result.total,
                &result.formula,
                &format!("Summe {}", result.total),
                true,
            );
            let mod_txt = if result.modifier != 0 {
                format!(
                    " {}{}",
                    if result.modifier > 0 { "+" } else { "" },
                    result.modifier
                )
            } else {
                String::new()
            };
            Ok(format!(
                "Würfelwurf {}: [{}]{} = **{}**",
                result.formula, details, mod_txt, result.total
            ))
        }

        "read_random_tables" => {
            let tabellen = db.get_all_random_tables().map_err(map_db)?;
            if tabellen.is_empty() {
                return Ok("Keine Zufallstabellen vorhanden.".into());
            }
            let raw_name = arg_str(tool_args, "name").trim();
            if raw_name.is_empty() {
                return Ok(tabellen
                    .iter()
                    .map(|t| {
                        format!(
                            "{} ({} Einträge)",
                            t.name,
                            gueltige_eintraege_slice(&t.entries).len()
                        )
                    })
                    .collect::<Vec<_>>()
                    .join("\n"));
            }
            let gesucht = raw_name.to_lowercase();
            let Some(tabelle) = tabellen.iter().find(|t| t.name.to_lowercase() == gesucht) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Zufallstabelle \"{raw_name}\" nicht gefunden."),
                ));
            };
            let zeilen = gueltige_eintraege_slice(&tabelle.entries)
                .iter()
                .enumerate()
                .map(|(i, e)| format!("{}. {e}", i + 1))
                .collect::<Vec<_>>()
                .join("\n");
            Ok(format!("**{}**\n{}", tabelle.name, zeilen))
        }

        "roll_random_table" => {
            let raw_name = arg_str(tool_args, "name").trim();
            let gesucht = raw_name.to_lowercase();
            let tabellen = db.get_all_random_tables().map_err(map_db)?;
            let Some(tabelle) = tabellen.iter().find(|t| t.name.to_lowercase() == gesucht) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Zufallstabelle \"{raw_name}\" nicht gefunden."),
                ));
            };
            let Some(ergebnis) =
                wuerfle_tabelle(tabelle.entries.iter().map(|s| Some(s.as_str())))
            else {
                return Ok(tool_error(
                    tool_name,
                    "EMPTY",
                    &format!("Die Tabelle \"{}\" hat keine Einträge.", tabelle.name),
                ));
            };
            let log = tabellen_log_eintrag(&tabelle.name, &ergebnis);
            let _ = db.append_dice_log(
                "",
                "",
                None,
                log.roll_result as i64,
                &log.formula,
                &log.outcome,
                log.hidden,
            );
            Ok(format!(
                "{} (W{} → {}): **{}**",
                tabelle.name, ergebnis.seiten, ergebnis.wurf, ergebnis.text
            ))
        }

        "create_random_table" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Die Tabelle braucht einen Namen.",
                ));
            }
            let raw_entries: Vec<Option<&str>> = tool_args
                .get("entries")
                .and_then(|v| v.as_array())
                .map(|arr| arr.iter().map(|v| v.as_str()).collect())
                .unwrap_or_default();
            let entries: Vec<String> = crate::random_tables::gueltige_eintraege(raw_entries)
                .into_iter()
                .take(MAX_TABLE_ENTRIES)
                .collect();
            if entries.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Die Tabelle braucht mindestens einen Eintrag.",
                ));
            }
            let id = db.create_random_table(name, &entries).map_err(map_db)?;
            Ok(format!(
                "Zufallstabelle \"{name}\" mit {} Einträgen angelegt (ID: {id}).",
                entries.len()
            ))
        }

        "roll_skill_check" => {
            let char_name = arg_str(tool_args, "character");
            let skill = arg_str(tool_args, "skill");
            let Some(ch) = find_char_by_name(db, char_name) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Charakter \"{char_name}\" nicht gefunden."),
                ));
            };
            let Some(probe) = proben_wert(&ch.skills, &ch.begabungen, skill) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!(
                        "Skill \"{skill}\" bei \"{char_name}\" nicht gefunden. Ohne passende Fähigkeit wird auf die Begabung gewürfelt (Handeln, Wissen oder Soziales)."
                    ),
                ));
            };
            let roll = roll_die(100).map_err(|e| e.to_string())? as i64;
            let outcome = evaluate_w100(roll, probe.wert, probe.begabung);
            let _ = db.append_dice_log(&ch.name, skill, Some(probe.wert), roll, "W100", outcome, false);
            let mut patzer = String::new();
            if outcome == "Kritischer Misserfolg" {
                let tables = db.get_all_random_tables().unwrap_or_default();
                let pt: Vec<PatzerTabelle<'_>> = tables
                    .iter()
                    .map(|t| PatzerTabelle {
                        name: &t.name,
                        entries: &t.entries,
                    })
                    .collect();
                let beg = begabung_der_probe(&ch.skills, skill);
                patzer = format!("\nPatzerfolge (Vorschlag): {}", patzer_folge(beg, &pt));
            }
            Ok(format!(
                "**W100-Probe:** {} → {} ({})\nWurf: {} → **{}**{}",
                ch.name, skill, probe.wert, roll, outcome, patzer
            ))
        }

        "read_chronicle" => {
            let eintraege = db.get_all_chronicle().map_err(map_db)?;
            if eintraege.is_empty() {
                return Ok("Die Chronik ist noch leer.".into());
            }
            Ok(eintraege
                .iter()
                .map(|e| match e.world_minutes {
                    Some(m) => format!("- {}: {}", chronik_zeit(m), e.text),
                    None => format!("- {}", e.text),
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "read_clues" => {
            let hinweise = db.get_all_clues().map_err(map_db)?;
            if hinweise.is_empty() {
                return Ok("Noch keine Hinweise angelegt.".into());
            }
            Ok(hinweise
                .iter()
                .map(|h| {
                    let status = if h.revealed { "enthüllt" } else { "verborgen" };
                    let text = if h.text.trim().is_empty() {
                        String::new()
                    } else {
                        format!(": {}", h.text)
                    };
                    format!("- [{status}] {}{}", h.title, text)
                })
                .collect::<Vec<_>>()
                .join("\n"))
        }

        "search_rules" => {
            let query = arg_str(tool_args, "query");
            let (verfuegbar, treffer) = rules.suche(query, 5, 500);
            if !verfuegbar {
                return Ok(tool_error(tool_name, "NOT_FOUND", "Kein Regelwerk.pdf geladen."));
            }
            if treffer.is_empty() {
                return Ok(format!("Keine Stelle im Regelwerk zu \"{query}\"."));
            }
            Ok(treffer
                .iter()
                .enumerate()
                .map(|(i, t)| format!("[{}] {}", i + 1, t.ausschnitt))
                .collect::<Vec<_>>()
                .join("\n\n"))
        }

        "roll_group_check" => {
            let skill = arg_str(tool_args, "skill").trim();
            if skill.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Welcher Skill soll geprobt werden?",
                ));
            }
            let all_chars = db.get_all_characters().map_err(map_db)?;
            let player_chars: Vec<&Character> =
                all_chars.iter().filter(|c| c.is_player_character).collect();
            let gp_inputs: Vec<GruppenprobeCharakter<'_>> = player_chars
                .iter()
                .map(|c| GruppenprobeCharakter {
                    id: c.id,
                    name: &c.name,
                    skills: &c.skills,
                    begabungen: &c.begabungen,
                })
                .collect();
            let ergebnisse = gruppenprobe(&gp_inputs, skill, || roll_die(100).unwrap_or(50) as i64);
            let mit_wert: Vec<_> = ergebnisse.iter().filter(|e| e.wurf.is_some()).collect();
            if mit_wert.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Niemand in der Gruppe hat den Skill \"{skill}\"."),
                ));
            }
            for e in &mit_wert {
                if let (Some(wurf), Some(wert)) = (e.wurf, e.wert) {
                    let outcome = evaluate_w100(wurf, wert, e.begabung);
                    let _ = db.append_dice_log(&e.name, skill, Some(wert), wurf, "W100", outcome, false);
                }
            }
            let tables = db.get_all_random_tables().unwrap_or_default();
            let pt: Vec<PatzerTabelle<'_>> = tables
                .iter()
                .map(|t| PatzerTabelle {
                    name: &t.name,
                    entries: &t.entries,
                })
                .collect();
            let zeilen = ergebnisse
                .iter()
                .map(|e| match (e.wurf, e.wert) {
                    (Some(wurf), Some(wert)) => {
                        let outcome = evaluate_w100(wurf, wert, e.begabung);
                        let folge = if e.kind == Some(ProbeKind::CriticalFailure) {
                            let skills = all_chars
                                .iter()
                                .find(|c| c.id == e.id)
                                .map(|c| &c.skills);
                            let beg = skills.and_then(|s| begabung_der_probe(s, skill));
                            format!(" — Patzerfolge (Vorschlag): {}", patzer_folge(beg, &pt))
                        } else {
                            String::new()
                        };
                        format!("- {} ({}): {} → **{}**{}", e.name, wert, wurf, outcome, folge)
                    }
                    _ => format!("- {}: hat den Skill nicht", e.name),
                })
                .collect::<Vec<_>>()
                .join("\n");
            Ok(format!("**Gruppenprobe {skill}:**\n{zeilen}"))
        }

        // --- SCHREIB-TOOLS ---
        "reveal_clue" => {
            let title = arg_str(tool_args, "title");
            let gesucht = title.trim().to_lowercase();
            let clues = db.get_all_clues().map_err(map_db)?;
            let Some(hinweis) = clues.into_iter().find(|h| h.title.to_lowercase() == gesucht) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Hinweis \"{title}\" nicht gefunden."),
                ));
            };
            if hinweis.revealed {
                return Ok(format!("\"{}\" war schon enthüllt.", hinweis.title));
            }
            let mut patch = Map::new();
            patch.insert("revealed".into(), Value::Bool(true));
            db.update_clue(hinweis.id, &patch).map_err(map_db)?;
            Ok(format!("Hinweis \"{}\" als enthüllt markiert.", hinweis.title))
        }

        "change_faction_reputation" => {
            let name = arg_str(tool_args, "name");
            let q = name.trim().to_lowercase();
            let factions = db.get_all_factions().map_err(map_db)?;
            let Some(fraktion) = factions.into_iter().find(|f| f.name.trim().to_lowercase() == q) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Fraktion \"{name}\" nicht gefunden."),
                ));
            };
            let delta = arg_opt_i64(tool_args, "change").unwrap_or(0);
            let neu = klemme_ansehen(fraktion.reputation + delta);
            let mut patch = Map::new();
            patch.insert("reputation".into(), json!(neu));
            db.update_faction(fraktion.id, &patch).map_err(map_db)?;
            let stufe = t_with(&ansehen_key(neu), &[], Locale::De);
            let sign = if neu > 0 { "+" } else { "" };
            let suffix = if ist_feindlich(neu) {
                " — die Fraktion ist der Gruppe feindlich gesinnt."
            } else {
                "."
            };
            Ok(format!(
                "Ansehen bei \"{}\" jetzt {sign}{neu} ({stufe}){suffix}",
                fraktion.name
            ))
        }

        "create_clue" => {
            let title = arg_str(tool_args, "title").trim();
            if title.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Der Hinweis braucht einen Titel.",
                ));
            }
            let scene_title = arg_str(tool_args, "scene_title").trim();
            let loc_name = arg_str(tool_args, "location_name").trim();
            let szene_id = if scene_title.is_empty() {
                None
            } else {
                let q = scene_title.to_lowercase();
                db.get_all_story_scenes()
                    .map_err(map_db)?
                    .into_iter()
                    .find(|s| s.title.trim().to_lowercase() == q)
                    .map(|s| s.id)
            };
            let ort_id = if loc_name.is_empty() {
                None
            } else {
                find_loc_by_name(db, loc_name).map(|l| l.id)
            };

            let mut data = Map::new();
            data.insert("title".into(), Value::String(title.to_string()));
            data.insert(
                "text".into(),
                Value::String(arg_str(tool_args, "text").to_string()),
            );
            data.insert(
                "linked_scene_id".into(),
                szene_id.map(|id| json!(id)).unwrap_or(Value::Null),
            );
            data.insert(
                "linked_location_id".into(),
                ort_id.map(|id| json!(id)).unwrap_or(Value::Null),
            );
            db.create_clue(&data).map_err(map_db)?;

            let mut fehlt = Vec::new();
            if !scene_title.is_empty() && szene_id.is_none() {
                fehlt.push(format!("Szene \"{scene_title}\""));
            }
            if !loc_name.is_empty() && ort_id.is_none() {
                fehlt.push(format!("Ort \"{loc_name}\""));
            }
            let suffix = if fehlt.is_empty() {
                String::new()
            } else {
                format!(" Nicht gefunden, daher nicht verknüpft: {}.", fehlt.join(", "))
            };
            Ok(format!("Hinweis \"{title}\" angelegt (verborgen).{suffix}"))
        }

        "show_to_players" => {
            let title: String = arg_str(tool_args, "title").trim().chars().take(200).collect();
            let text: String = arg_str(tool_args, "text").trim().chars().take(20000).collect();
            if title.is_empty() && text.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Was soll gezeigt werden?",
                ));
            }
            let payload = json!({
                "title": title,
                "text": text,
                "imagePath": "",
                "at": chrono::Utc::now().timestamp_millis(),
            });
            db.set_meta("playerHandout", &payload.to_string())
                .map_err(map_db)?;
            Ok(format!("Im Spielerfenster gezeigt: \"{title}\"."))
        }

        "add_chronicle_entry" => {
            let text = arg_str(tool_args, "text").trim();
            if text.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Was soll in die Chronik?",
                ));
            }
            let kalender = lese_kalender(db.get_meta(KALENDER_META_KEY).map_err(map_db)?.as_deref());
            let minuten = if kalender.enabled {
                Some(kalender.minuten)
            } else {
                None
            };
            db.create_chronicle_entry(text, minuten).map_err(map_db)?;
            let zeit_part = minuten
                .map(|m| format!(" ({})", chronik_zeit(m)))
                .unwrap_or_default();
            Ok(format!("In der Chronik festgehalten{zeit_part}: {text}"))
        }

        "create_character" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Der Charakter braucht einen Namen.",
                ));
            }
            let mut skills: SkillKategorien = Default::default();
            for &kat_str in SKILL_CATEGORIES {
                let Some(kat) = Begabung::parse(kat_str) else {
                    continue;
                };
                let mut kat_map = std::collections::BTreeMap::new();
                if let Some(obj) = tool_args
                    .get("skills")
                    .and_then(|s| s.get(kat_str))
                    .and_then(|v| v.as_object())
                {
                    for (sn, sv) in obj {
                        let clean_name = sn.trim();
                        if clean_name.is_empty() {
                            continue;
                        }
                        let raw_val = sv.as_f64().or_else(|| sv.as_str()?.trim().parse().ok()).unwrap_or(0.0);
                        let clamped = (raw_val.round() as i64).clamp(0, MAX_FAEHIGKEIT);
                        kat_map.insert(clean_name.to_string(), clamped);
                    }
                }
                skills.insert(kat.as_str().to_string(), kat_map);
            }
            let mut hp = npc_lp(tool_args.get("hp"), START_LP);
            if hp == 0 {
                hp = START_LP;
            }
            let mut data = Map::new();
            data.insert("name".into(), Value::String(name.to_string()));
            data.insert(
                "profession".into(),
                Value::String(arg_str(tool_args, "profession").to_string()),
            );
            data.insert(
                "background".into(),
                Value::String(arg_str(tool_args, "background").to_string()),
            );
            data.insert("hp_current".into(), json!(hp));
            data.insert("hp_max".into(), json!(hp));
            data.insert(
                "skills".into(),
                serde_json::to_value(&skills).unwrap_or(json!({})),
            );
            data.insert("inventory".into(), json!([]));
            data.insert("relationships".into(), json!([]));
            data.insert("notes".into(), Value::String(String::new()));
            let id = db.create_character(&data).map_err(map_db)?;
            Ok(format!("Charakter \"{name}\" wurde erstellt (ID: {id})."))
        }

        "update_character_hp" => {
            let name = arg_str(tool_args, "name");
            let Some(ch) = find_char_by_name(db, name) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Charakter \"{name}\" nicht gefunden."),
                ));
            };
            let Some(change_f) = arg_opt_f64(tool_args, "change").filter(|f| f.is_finite()) else {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    &format!(
                        "\"change\" muss eine Zahl sein, war: {}",
                        tool_args.get("change").unwrap_or(&Value::Null)
                    ),
                ));
            };
            let new_hp = ((ch.hp_current as f64) + change_f)
                .round()
                .clamp(0.0, ch.hp_max as f64) as i64;
            let mut patch = Map::new();
            patch.insert("hp_current".into(), json!(new_hp));
            db.update_character(ch.id, &patch).map_err(map_db)?;

            let folge = if new_hp <= 0 && ch.hp_current > 0 {
                " Regelwerk: bei 0 LP stirbt der Charakter."
            } else {
                match bewusstlos_durch(ch.hp_current, new_hp) {
                    Some(BewusstlosGrund::Schwer) => {
                        " Regelwerk: mehr als 60 LP auf einen Schlag verloren — bewusstlos, braucht medizinische Hilfe."
                    }
                    Some(BewusstlosGrund::Unter10) => {
                        " Regelwerk: unter 10 LP — bewusstlos, braucht medizinische Hilfe."
                    }
                    None => "",
                }
            };
            Ok(format!(
                "{}: LP {} → {} (von max. {}).{}",
                ch.name, ch.hp_current, new_hp, ch.hp_max, folge
            ))
        }

        "update_character_skill" => {
            let name = arg_str(tool_args, "name");
            let skill = arg_str(tool_args, "skill").trim();
            let Some(ch) = find_char_by_name(db, name) else {
                return Ok(format!("Charakter \"{name}\" nicht gefunden."));
            };
            let Some(val_f) = arg_opt_f64(tool_args, "value").filter(|f| f.is_finite()) else {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    &format!(
                        "\"value\" muss eine Zahl sein, war: {}",
                        tool_args.get("value").unwrap_or(&Value::Null)
                    ),
                ));
            };
            let wert = (val_f.round() as i64).clamp(0, 100);
            let mut skills = ch.skills.clone();
            let gesucht = skill.to_lowercase();
            let mut found = false;
            for kat in skills.values_mut() {
                if let Some(existing_key) = kat
                    .keys()
                    .find(|k| k.trim().to_lowercase() == gesucht)
                    .cloned()
                {
                    kat.insert(existing_key, wert);
                    found = true;
                    break;
                }
            }
            if !found {
                skills
                    .entry(Begabung::Handeln.as_str().to_string())
                    .or_default()
                    .insert(skill.to_string(), wert);
            }
            let mut patch = Map::new();
            patch.insert(
                "skills".into(),
                serde_json::to_value(&skills).unwrap_or(json!({})),
            );
            db.update_character(ch.id, &patch).map_err(map_db)?;
            Ok(format!("{}: Skill \"{skill}\" auf {wert} gesetzt.", ch.name))
        }

        "add_to_inventory" => {
            let char_name = arg_str(tool_args, "character");
            let item = arg_str(tool_args, "item");
            let Some(ch) = find_char_by_name(db, char_name) else {
                return Ok(format!("Charakter \"{char_name}\" nicht gefunden."));
            };
            let after = inventar_ergaenzen(&ch.inventory, item);
            if after.len() == ch.inventory.len() {
                return Ok(tool_error(
                    "add_to_inventory",
                    "INVALID_ARGS",
                    "Kein Gegenstand angegeben.",
                ));
            }
            let mut patch = Map::new();
            patch.insert("inventory".into(), json!(after));
            db.update_character(ch.id, &patch).map_err(map_db)?;
            Ok(format!("\"{item}\" zu {}s Inventar hinzugefügt.", ch.name))
        }

        "remove_from_inventory" => {
            let char_name = arg_str(tool_args, "character");
            let item = arg_str(tool_args, "item");
            let Some(ch) = find_char_by_name(db, char_name) else {
                return Ok(format!("Charakter \"{char_name}\" nicht gefunden."));
            };
            let res = inventar_entfernen(&ch.inventory, item);
            let Some(entfernt) = res.entfernt else {
                return Ok(format!("\"{item}\" nicht in {}s Inventar gefunden.", ch.name));
            };
            let mut patch = Map::new();
            patch.insert("inventory".into(), json!(res.inventar));
            db.update_character(ch.id, &patch).map_err(map_db)?;
            Ok(format!("\"{entfernt}\" aus {}s Inventar entfernt.", ch.name))
        }

        "create_npc" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Der NPC braucht einen Namen.",
                ));
            }
            let mut hp = npc_lp(tool_args.get("hp"), 10);
            if hp == 0 {
                hp = 10;
            }
            let mut data = Map::new();
            data.insert("name".into(), Value::String(name.to_string()));
            data.insert(
                "role".into(),
                Value::String(arg_str(tool_args, "role").to_string()),
            );
            data.insert(
                "description".into(),
                Value::String(arg_str(tool_args, "description").to_string()),
            );
            data.insert(
                "disposition".into(),
                Value::String(npc_haltung(
                    arg_str(tool_args, "disposition"),
                    NPC_DISPOSITION_NEUTRAL,
                )),
            );
            data.insert(
                "category".into(),
                Value::String(npc_kategorie(
                    arg_str(tool_args, "category"),
                    NPC_CATEGORY_STORY,
                )),
            );
            data.insert("hp_current".into(), json!(hp));
            data.insert("hp_max".into(), json!(hp));
            data.insert(
                "skills".into(),
                tool_args.get("skills").cloned().unwrap_or_else(|| json!({})),
            );
            data.insert(
                "attacks".into(),
                tool_args.get("attacks").cloned().unwrap_or_else(|| json!([])),
            );
            data.insert("faction".into(), Value::String(String::new()));
            data.insert("specials".into(), Value::String(String::new()));
            data.insert("notes".into(), Value::String(String::new()));
            let id = db.create_npc(&data).map_err(map_db)?;
            Ok(format!("NPC \"{name}\" erstellt (ID: {id})."))
        }

        "update_npc" => {
            let name = arg_str(tool_args, "name");
            let Some(npc) = find_npc_by_name(db, name) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("NPC \"{name}\" nicht gefunden."),
                ));
            };
            let fields = tool_args.get("fields").and_then(|v| v.as_object());
            let mut patch = Map::new();
            let mut updated_keys = Vec::new();
            if let Some(fields) = fields {
                for &key in NPC_UPDATABLE_FIELDS {
                    if let Some(val) = fields.get(key) {
                        updated_keys.push(key);
                        patch.insert(key.to_string(), val.clone());
                    }
                }
            }
            if let Some(disp) = patch.get("disposition").and_then(|v| v.as_str()).map(str::to_string) {
                patch.insert(
                    "disposition".into(),
                    Value::String(npc_haltung(&disp, &npc.disposition)),
                );
            }
            if let Some(cat) = patch.get("category").and_then(|v| v.as_str()).map(str::to_string) {
                patch.insert(
                    "category".into(),
                    Value::String(npc_kategorie(&cat, &npc.category)),
                );
            }
            if let Some(bek) = patch.get("bekannt").cloned() {
                patch.insert("bekannt".into(), json!(if als_schalter(&bek) { 1 } else { 0 }));
            }
            if let Some(hm) = patch.get("hp_max").cloned() {
                let new_max = npc_lp(Some(&hm), npc.hp_max);
                patch.insert("hp_max".into(), json!(new_max));
            }
            if let Some(hc) = patch.get("hp_current").cloned() {
                let max_cap = patch
                    .get("hp_max")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(npc.hp_max);
                let val = npc_lp(Some(&hc), npc.hp_current).min(max_cap);
                patch.insert("hp_current".into(), json!(val));
            }
            if patch.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    &format!(
                        "Keine änderbaren Felder angegeben. Erlaubt: {}",
                        NPC_UPDATABLE_FIELDS.join(", ")
                    ),
                ));
            }
            db.update_npc(npc.id, &patch).map_err(map_db)?;
            Ok(format!(
                "NPC \"{name}\" aktualisiert ({}).",
                updated_keys.join(", ")
            ))
        }

        "delete_npc" => {
            let name = arg_str(tool_args, "name");
            let Some(npc) = find_npc_by_name(db, name) else {
                return Ok(format!("NPC \"{name}\" nicht gefunden."));
            };
            db.delete_npc(npc.id).map_err(map_db)?;
            Ok(format!("NPC \"{name}\" gelöscht."))
        }

        "create_scene" => {
            let title = arg_str(tool_args, "title").trim();
            if title.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Die Szene braucht einen Titel.",
                ));
            }
            let mut data = Map::new();
            data.insert("title".into(), Value::String(title.to_string()));
            data.insert(
                "description".into(),
                Value::String(arg_str(tool_args, "description").to_string()),
            );
            data.insert(
                "act".into(),
                json!(arg_opt_i64(tool_args, "act").unwrap_or(1).max(1)),
            );
            data.insert(
                "chapter".into(),
                json!(arg_opt_i64(tool_args, "chapter").unwrap_or(1).max(1)),
            );
            data.insert("sort_order".into(), json!(0));
            data.insert("status".into(), Value::String(SCENE_STATUS_PLANNED.into()));
            let id = db.create_scene(&data).map_err(map_db)?;
            Ok(format!("Szene \"{title}\" erstellt (ID: {id})."))
        }

        "update_scene_status" => {
            let title = arg_str(tool_args, "title");
            let status = arg_str(tool_args, "status");
            let q = title.trim().to_lowercase();
            let scenes = db.get_all_story_scenes().map_err(map_db)?;
            let Some(scene) = scenes.into_iter().find(|s| s.title.trim().to_lowercase() == q) else {
                return Ok(tool_error(
                    tool_name,
                    "NOT_FOUND",
                    &format!("Szene \"{title}\" nicht gefunden."),
                ));
            };
            if !SCENE_STATUSES.contains(&status) {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    &format!(
                        "Unbekannter Status \"{status}\". Erlaubt: {}",
                        SCENE_STATUSES.join(", ")
                    ),
                ));
            }
            let mut patch = Map::new();
            patch.insert("status".into(), Value::String(status.to_string()));
            db.update_scene(scene.id, &patch).map_err(map_db)?;
            let erinnerung =
                if status == SCENE_STATUS_ACTIVE && scene.status != SCENE_STATUS_ACTIVE && !scene.reminder.trim().is_empty() {
                    format!(" Erinnerung der Spielleitung für diese Szene: {}", scene.reminder.trim())
                } else {
                    String::new()
                };
            Ok(format!(
                "Status von Szene \"{title}\" auf \"{status}\" gesetzt.{erinnerung}"
            ))
        }

        "add_plot_hook" => {
            let desc = arg_str(tool_args, "description");
            let id = db.create_plot_hook(desc).map_err(map_db)?;
            Ok(format!("Plot-Hook hinzugefügt (ID: {id}): \"{desc}\""))
        }

        "resolve_plot_hook" => {
            let desc = arg_str(tool_args, "description");
            let q = desc.to_lowercase();
            let hooks = db.get_all_plot_hooks(Some(false)).map_err(map_db)?;
            let Some(hook) = hooks
                .into_iter()
                .find(|h| h.description.to_lowercase().contains(&q))
            else {
                return Ok(format!(
                    "Kein offener Plot-Hook mit \"{desc}\" gefunden."
                ));
            };
            db.resolve_plot_hook(hook.id).map_err(map_db)?;
            Ok(format!("Plot-Hook aufgelöst: \"{}\"", hook.description))
        }

        "create_location" => {
            let name = arg_str(tool_args, "name").trim();
            if name.is_empty() {
                return Ok(tool_error(
                    tool_name,
                    "INVALID_ARGS",
                    "Der Ort braucht einen Namen.",
                ));
            }
            let mut data = Map::new();
            data.insert("name".into(), Value::String(name.to_string()));
            data.insert(
                "description".into(),
                Value::String(arg_str(tool_args, "description").to_string()),
            );
            data.insert(
                "atmosphere".into(),
                Value::String(arg_str(tool_args, "atmosphere").to_string()),
            );
            let loc_type = arg_str(tool_args, "type");
            data.insert(
                "type".into(),
                Value::String(if loc_type.is_empty() {
                    "Ort".into()
                } else {
                    loc_type.to_string()
                }),
            );
            let id = db.create_location(&data).map_err(map_db)?;
            Ok(format!("Ort \"{name}\" erstellt (ID: {id})."))
        }

        "create_session_log" => {
            let sessions = db.get_all_sessions().map_err(map_db)?;
            let next_number = match arg_opt_i64(tool_args, "session_number").filter(|&n| n > 0) {
                Some(n) => n,
                None => sessions
                    .iter()
                    .filter_map(|s| s.session_number)
                    .max()
                    .unwrap_or(0)
                    + 1,
            };
            let date_raw = arg_str(tool_args, "date").trim();
            let date = if date_raw.is_empty() {
                heute_lokal()
            } else {
                date_raw.to_string()
            };
            let mut data = Map::new();
            data.insert("session_number".into(), json!(next_number));
            data.insert("date".into(), Value::String(date));
            data.insert(
                "summary".into(),
                Value::String(arg_str(tool_args, "summary").to_string()),
            );
            data.insert(
                "decisions".into(),
                Value::String(arg_str(tool_args, "decisions").to_string()),
            );
            data.insert(
                "cliffhanger".into(),
                Value::String(arg_str(tool_args, "cliffhanger").to_string()),
            );
            data.insert("players_present".into(), json!([]));
            data.insert("linked_scene_ids".into(), json!([]));
            let id = db.create_session(&data).map_err(map_db)?;
            Ok(format!("Session #{next_number} gespeichert (ID: {id})."))
        }

        "add_session_note" => {
            let title = arg_str(tool_args, "title");
            let folder_raw = arg_str(tool_args, "folder");
            let folder = if folder_raw.trim().is_empty() {
                "Allgemein"
            } else {
                folder_raw
            };
            let mut data = Map::new();
            data.insert("title".into(), Value::String(title.to_string()));
            data.insert(
                "content".into(),
                Value::String(arg_str(tool_args, "content").to_string()),
            );
            data.insert("folder".into(), Value::String(folder.to_string()));
            data.insert("tags".into(), json!([]));
            let id = db.create_note(&data).map_err(map_db)?;
            Ok(format!("Notiz \"{title}\" erstellt (ID: {id})."))
        }

        "link_npc_to_location" => {
            let npc_name = arg_str(tool_args, "npc_name");
            let loc_name = arg_str(tool_args, "location_name");
            let Some(npc) = find_npc_by_name(db, npc_name) else {
                return Ok(format!("NPC \"{npc_name}\" nicht gefunden."));
            };
            let Some(loc) = find_loc_by_name(db, loc_name) else {
                return Ok(format!("Ort \"{loc_name}\" nicht gefunden."));
            };
            if let Some(old_loc_id) = npc.location_id.filter(|&old| old != loc.id) {
                if let Some(old_loc) = db
                    .get_all_locations()
                    .map_err(map_db)?
                    .into_iter()
                    .find(|l| l.id == old_loc_id)
                {
                    if old_loc.linked_npc_ids.contains(&npc.id) {
                        let filtered: Vec<i64> = old_loc
                            .linked_npc_ids
                            .into_iter()
                            .filter(|&id| id != npc.id)
                            .collect();
                        let mut p = Map::new();
                        p.insert("linked_npc_ids".into(), json!(filtered));
                        db.update_location(old_loc.id, &p).map_err(map_db)?;
                    }
                }
            }
            let mut npc_patch = Map::new();
            npc_patch.insert("location_id".into(), json!(loc.id));
            db.update_npc(npc.id, &npc_patch).map_err(map_db)?;

            let mut linked_ids = loc.linked_npc_ids.clone();
            if !linked_ids.contains(&npc.id) {
                linked_ids.push(npc.id);
                let mut loc_patch = Map::new();
                loc_patch.insert("linked_npc_ids".into(), json!(linked_ids));
                db.update_location(loc.id, &loc_patch).map_err(map_db)?;
            }
            Ok(format!(
                "NPC \"{}\" mit Ort \"{}\" verknüpft.",
                npc.name, loc.name
            ))
        }

        "generate_recap" => {
            let sessions = db.get_all_sessions().map_err(map_db)?;
            let max_sessions = arg_opt_i64(tool_args, "max_sessions")
                .filter(|&n| n > 0)
                .unwrap_or(5) as usize;
            let mut recent: Vec<_> = sessions.into_iter().take(max_sessions).collect();
            recent.reverse();
            if recent.is_empty() {
                return Ok("Noch keine Sessions vorhanden.".into());
            }
            let style = match arg_str(tool_args, "style") {
                "" => "Neutral",
                s => s,
            };
            let summaries = recent
                .iter()
                .map(|s| {
                    let num = s
                        .session_number
                        .map(|n| n.to_string())
                        .unwrap_or_else(|| "?".into());
                    let date = s.date.as_deref().unwrap_or("unbekannt");
                    let summary = if s.summary.trim().is_empty() {
                        "keine Zusammenfassung"
                    } else {
                        s.summary.as_str()
                    };
                    format!("Session {num} ({date}): {summary}")
                })
                .collect::<Vec<_>>()
                .join("\n");
            Ok(format!(
                "[Generiere eine \"{style}\"-Zusammenfassung der folgenden Sessions:\n{summaries}]"
            ))
        }

        _ => {
            let _ = db_timestamp_heute;
            Ok(tool_error(
                tool_name,
                "NOT_FOUND",
                &format!("Unbekanntes Tool: {tool_name}"),
            ))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_db() -> (KampagneDb, BestiaryDb, RegelwerkText) {
        let db = KampagneDb::open_in_memory("Test").unwrap();
        let bestiary = BestiaryDb::open_in_memory().unwrap();
        let rules = RegelwerkText::from_text(
            "Kapitel 1.\n\nKritischer Erfolg gilt bei Wurf bis 10 Prozent.\n\nParade geht auf Handeln.",
        );
        (db, bestiary, rules)
    }

    #[test]
    fn bestiary_und_spawn_portieren_gegner() {
        let (mut db, bdb, rules) = test_db();
        let r = execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "create_enemy_template",
            &json!({
                "name": "Ork-Späher",
                "setting": "Fantasy",
                "species": "Ork",
                "combat_role": "Späher",
                "environment": "Wald",
                "occurrence": "Rudel",
                "tags": ",leise,",
                "hp": 18,
                "difficulty": "Mittel",
                "specials": "Sieht im Dunkeln."
            }),
        );
        assert!(r.contains("Ork-Späher"));

        let listed = execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "read_bestiary",
            &json!({ "species": "Ork", "tag": "leise" }),
        );
        assert!(listed.contains("Ork-Späher"));
        assert!(listed.contains("18 LP"));

        let spawned = execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "spawn_from_template",
            &json!({ "template_name": "Ork-Späher", "count": 3 }),
        );
        assert!(spawned.contains("Ork-Späher 1"));
        assert!(spawned.contains("Ork-Späher 3"));
        assert_eq!(db.get_all_npcs().unwrap().len(), 3);
    }

    #[test]
    fn spawn_deckelt_anzahl_auf_20() {
        let (mut db, bdb, rules) = test_db();
        execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "create_enemy_template",
            &json!({ "name": "Ratte", "hp": 5 }),
        );
        execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "spawn_from_template",
            &json!({ "template_name": "Ratte", "count": 500 }),
        );
        assert_eq!(db.get_all_npcs().unwrap().len(), 20);
    }

    #[test]
    fn create_item_prueft_item_filter_und_tags() {
        let (mut db, bdb, rules) = test_db();
        db.set_meta(ITEM_FILTER_META_KEY, r#"{"ausgeschlossen":["schusswaffe"]}"#)
            .unwrap();
        let blocked = execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "create_item",
            &json!({ "name": "Revolver", "tags": "schusswaffe" }),
        );
        assert!(blocked.contains("[ERROR:NOT_ALLOWED]"));

        let ok = execute_tool(
            &mut db,
            Some(&bdb),
            &rules,
            "create_item",
            &json!({ "name": "Schwert", "category": "Waffe", "rarity": "Selten" }),
        );
        assert!(ok.contains("angelegt"));
    }

    #[test]
    fn update_character_hp_und_inventar_mit_quelle_undo() {
        let (mut db, _, rules) = test_db();
        let r = execute_tool(
            &mut db,
            None,
            &rules,
            "create_character",
            &json!({
                "name": "Bela",
                "profession": "Detektiv",
                "hp": 100,
                "skills": { "Wissen": { "Recherche": 70 } }
            }),
        );
        assert!(r.contains("erstellt"));

        let res = db
            .mit_quelle("ki:req-1", |db| {
                Ok((
                    execute_tool(
                        db,
                        None,
                        &rules,
                        "update_character_hp",
                        &json!({ "name": "Bela", "change": "-65" }),
                    ),
                    execute_tool(
                        db,
                        None,
                        &rules,
                        "add_to_inventory",
                        &json!({ "character": "Bela", "item": "Lupe" }),
                    ),
                ))
            })
            .unwrap();
        assert!(res.0.contains("100 → 35"));
        assert!(res.0.contains("mehr als 60 LP"));
        assert!(res.1.contains("Lupe"));

        assert_eq!(db.zaehle_quelle("ki:req-1").unwrap(), 2);
        let undone = db.undo_quelle("ki:req-1").unwrap();
        assert_eq!(undone.anzahl, 2);
        let ch = db.get_all_characters().unwrap().pop().unwrap();
        assert_eq!(ch.hp_current, 100);
        assert!(ch.inventory.is_empty());
    }

    #[test]
    fn search_rules_und_npc_location_link_und_fraktion_ansehen() {
        let (mut db, _, rules) = test_db();
        let found = execute_tool(
            &mut db,
            None,
            &rules,
            "search_rules",
            &json!({ "query": "Kritischer Erfolg" }),
        );
        assert!(found.contains("10 Prozent"));

        execute_tool(&mut db, None, &rules, "create_npc", &json!({ "name": "Wirt" }));
        execute_tool(&mut db, None, &rules, "create_location", &json!({ "name": "Taverne" }));
        let linked = execute_tool(
            &mut db,
            None,
            &rules,
            "link_npc_to_location",
            &json!({ "npc_name": "Wirt", "location_name": "Taverne" }),
        );
        assert!(linked.contains("verknüpft"));
        assert_eq!(db.get_all_npcs().unwrap()[0].location_id, Some(1));
        assert_eq!(db.get_all_locations().unwrap()[0].linked_npc_ids, vec![1]);
    }
}
