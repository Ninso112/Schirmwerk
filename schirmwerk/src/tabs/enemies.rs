//! Gegner- & NSC-Tab plus Bestiarium-Dialog (globale Vorlagen & Encounter-Baukasten).

use std::collections::BTreeMap;

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::bestiary::{
    build_encounter, npc_to_template, Angriff, BestiaryTemplate,
    EncounterAuswahl, NpcQuelle, TemplateOverrides,
};
use schirmwerk_core::beziehungsnetz::Beziehung;
use schirmwerk_core::constants::{
    NPC_CATEGORIES, NPC_DISPOSITIONS, TEMPLATE_DIFFICULTIES,
};
use schirmwerk_core::db::models::{Character, Faction, Location, Npc};
use schirmwerk_core::db::{BestiaryDb, BestiaryFilter, KampagneDb};
use schirmwerk_core::dice::roll_formula;
use schirmwerk_core::i18n::{enum_key, t};
use schirmwerk_core::regelwerk::SkillKategorien;

use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct EnemiesTabState {
    pub filter_category: String,
    pub filter_disposition: String,
    pub filter_text: String,
    pub selected: Option<NpcForm>,
    pub delete_confirm: Option<i64>,
    pub last_roll: Option<String>,
    pub bestiary_dialog: BestiaryDialogState,
}

#[derive(Debug, Clone)]
pub struct NpcForm {
    pub id: Option<i64>,
    pub name: String,
    pub role: String,
    pub description: String,
    pub motivation: String,
    pub disposition: String,
    pub faction: String,
    pub category: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: BTreeMap<String, Value>,
    pub attacks: Vec<Angriff>,
    pub specials: String,
    pub location_id: Option<i64>,
    pub notes: String,
    pub relationships: Vec<Beziehung>,
    pub bekannt: bool,

    pub new_skill_name: String,
    pub new_skill_val: i64,
    pub new_atk_name: String,
    pub new_atk_dmg: String,
    pub new_atk_note: String,
}

impl NpcForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            name: String::new(),
            role: String::new(),
            description: String::new(),
            motivation: String::new(),
            disposition: "Neutral".to_string(),
            faction: String::new(),
            category: "Story-NPC".to_string(),
            hp_current: 10,
            hp_max: 10,
            skills: BTreeMap::new(),
            attacks: Vec::new(),
            specials: String::new(),
            location_id: None,
            notes: String::new(),
            relationships: Vec::new(),
            bekannt: false,
            new_skill_name: String::new(),
            new_skill_val: 50,
            new_atk_name: String::new(),
            new_atk_dmg: "1W10".to_string(),
            new_atk_note: String::new(),
        }
    }

    pub fn from_model(n: &Npc) -> Self {
        Self {
            id: Some(n.id),
            name: n.name.clone(),
            role: n.role.clone(),
            description: n.description.clone(),
            motivation: n.motivation.clone(),
            disposition: n.disposition.clone(),
            faction: n.faction.clone(),
            category: n.category.clone(),
            hp_current: n.hp_current,
            hp_max: n.hp_max,
            skills: n.skills.clone(),
            attacks: n.attacks.clone(),
            specials: n.specials.clone(),
            location_id: n.location_id,
            notes: n.notes.clone(),
            relationships: n.relationships.clone(),
            bekannt: n.bekannt,
            new_skill_name: String::new(),
            new_skill_val: 50,
            new_atk_name: String::new(),
            new_atk_dmg: "1W10".to_string(),
            new_atk_note: String::new(),
        }
    }

    pub fn to_db_map(&self) -> Map<String, Value> {
        let mut m = Map::new();
        m.insert("name".into(), Value::String(self.name.trim().to_string()));
        m.insert("role".into(), Value::String(self.role.clone()));
        m.insert("description".into(), Value::String(self.description.clone()));
        m.insert("motivation".into(), Value::String(self.motivation.clone()));
        m.insert("disposition".into(), Value::String(self.disposition.clone()));
        m.insert("faction".into(), Value::String(self.faction.clone()));
        m.insert("category".into(), Value::String(self.category.clone()));
        m.insert("hp_current".into(), Value::from(self.hp_current));
        m.insert("hp_max".into(), Value::from(self.hp_max));
        m.insert("skills".into(), json!(self.skills));
        m.insert("attacks".into(), json!(self.attacks));
        m.insert("specials".into(), Value::String(self.specials.clone()));
        m.insert(
            "location_id".into(),
            self.location_id.map(Value::from).unwrap_or(Value::Null),
        );
        m.insert("notes".into(), Value::String(self.notes.clone()));
        m.insert("relationships".into(), json!(self.relationships));
        m.insert("bekannt".into(), Value::from(if self.bekannt { 1 } else { 0 }));
        m
    }
}

#[derive(Debug)]
pub struct BestiaryDialogState {
    pub open: bool,
    pub suche: String,
    pub filter_setting: String,
    pub filter_difficulty: String,
    pub selected: Option<BestiaryTemplate>,
    pub spawn_count: usize,
}

impl Default for BestiaryDialogState {
    fn default() -> Self {
        Self {
            open: false,
            suche: String::new(),
            filter_setting: "Alle".to_string(),
            filter_difficulty: "Alle".to_string(),
            selected: None,
            spawn_count: 1,
        }
    }
}

/// Rückgabe: optionale neu angelegte Gegner-IDs für den Kampf-Tracker.
pub fn show_enemies_tab(
    ui: &mut egui::Ui,
    state: &mut EnemiesTabState,
    db: Option<&mut KampagneDb>,
    mut bestiary: Option<&mut BestiaryDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) -> Option<Vec<i64>> {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return None;
    };

    let spawn_ids = show_bestiary_window(ui.ctx(), state, db, bestiary.as_deref_mut(), colors, notify);

    let npcs = db.get_all_npcs().unwrap_or_default();
    let locations: Vec<Location> = db.get_all_locations().unwrap_or_default();
    let _chars: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let _factions: Vec<Faction> = db.get_all_factions().unwrap_or_default();

    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.filter_text)
                .hint_text(t("placeholderNPCSearch"))
                .desired_width(180.0),
        );
        let all_cat = format!("{}: {}", t("category"), t("all"));
        egui::ComboBox::from_id_salt("npc_cat_filter")
            .selected_text(if state.filter_category.is_empty() {
                all_cat.clone()
            } else {
                t(enum_key(&state.filter_category))
            })
            .show_ui(ui, |ui| {
                ui.selectable_value(&mut state.filter_category, String::new(), &all_cat);
                for &c in NPC_CATEGORIES {
                    ui.selectable_value(&mut state.filter_category, c.to_string(), t(enum_key(c)));
                }
            });
        let all_disp = format!("{}: {}", t("dispositionLabel"), t("all"));
        egui::ComboBox::from_id_salt("npc_disp_filter")
            .selected_text(if state.filter_disposition.is_empty() {
                all_disp.clone()
            } else {
                t(enum_key(&state.filter_disposition))
            })
            .show_ui(ui, |ui| {
                ui.selectable_value(&mut state.filter_disposition, String::new(), &all_disp);
                for &d in NPC_DISPOSITIONS {
                    ui.selectable_value(&mut state.filter_disposition, d.to_string(), t(enum_key(d)));
                }
            });

        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.button(t("uiNewShort")).clicked() {
                state.selected = Some(NpcForm::empty());
            }
            if ui.button(t("bestiaryOpen")).clicked() {
                state.bestiary_dialog.open = true;
            }
        });
    });

    if let Some(ref msg) = state.last_roll {
        ui.label(egui::RichText::new(msg).strong().color(colors.accent));
    }
    ui.separator();

    ui.columns(2, |cols| {
        // Linke Spalte: Liste
        egui::ScrollArea::vertical()
            .id_salt("npc_list_scroll")
            .show(&mut cols[0], |ui| {
                let q = state.filter_text.trim().to_lowercase();
                let filtered: Vec<&Npc> = npcs
                    .iter()
                    .filter(|n| {
                        (state.filter_category.is_empty() || n.category == state.filter_category)
                            && (state.filter_disposition.is_empty()
                                || n.disposition == state.filter_disposition)
                            && (q.is_empty()
                                || n.name.to_lowercase().contains(&q)
                                || n.role.to_lowercase().contains(&q)
                                || n.faction.to_lowercase().contains(&q))
                    })
                    .collect();

                if filtered.is_empty() {
                    ui.label(egui::RichText::new(t("noEnemies")).color(colors.text_muted));
                } else {
                    for n in filtered {
                        let is_sel = state.selected.as_ref().and_then(|s| s.id) == Some(n.id);
                        let badge = if n.bekannt { "• " } else { "" };
                        let label = format!(
                            "{badge}{} — {} (LP {}/{})",
                            n.name, n.role, n.hp_current, n.hp_max
                        );
                        if ui.selectable_label(is_sel, label).clicked() {
                            state.selected = Some(NpcForm::from_model(n));
                        }
                    }
                }
            });

        // Rechte Spalte: Detail-Editor
        egui::ScrollArea::vertical()
            .id_salt("npc_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected.take() else {
                    ui.label(egui::RichText::new(t("uiPickNpc")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;

                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        if form.name.trim().is_empty() {
                            notify("Name darf nicht leer sein.".into(), false);
                        } else {
                            let data = form.to_db_map();
                            let res = match form.id {
                                Some(id) => db.update_npc(id, &data).map(|_| id),
                                None => db.create_npc(&data),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("NSC gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id {
                        if let Some(b) = bestiary.as_deref()
                            && ui.button(t("bestiarySaveShort")).clicked() {
                                let skills_kat: SkillKategorien = form
                                    .skills
                                    .iter()
                                    .filter_map(|(k, v)| v.as_i64().map(|n| (k.clone(), n)))
                                    .collect::<BTreeMap<String, i64>>()
                                    .into_iter()
                                    .fold(BTreeMap::new(), |mut acc, (k, n)| {
                                        acc.entry("Handeln".to_string()).or_default().insert(k, n);
                                        acc
                                    });
                                let entwurf = NpcQuelle {
                                    name: &form.name,
                                    role: &form.role,
                                    description: &form.description,
                                    hp_max: form.hp_max,
                                    skills: &skills_kat,
                                    attacks: &form.attacks,
                                    specials: &form.specials,
                                };
                                let tpl = npc_to_template(&entwurf, &TemplateOverrides::default());
                                match b.create_template(&tpl) {
                                    Ok(_) => notify(format!("Vorlage „{}“ im Bestiarium gespeichert.", tpl.name), true),
                                    Err(e) => notify(e.to_string(), false),
                                }
                            }
                        if ui.button(t("delete")).clicked() {
                            state.delete_confirm = Some(id);
                        }
                    }
                });

                if let Some(id) = state.delete_confirm {
                    ui.horizontal(|ui| {
                        ui.colored_label(colors.danger, "NSC löschen?");
                        if ui.button(t("yes")).clicked() {
                            let _ = db.delete_npc(id);
                            state.delete_confirm = None;
                            keep = false;
                        }
                        if ui.button(t("cancel")).clicked() {
                            state.delete_confirm = None;
                        }
                    });
                }

                ui.checkbox(&mut form.bekannt, t("knownToPlayers"));
                egui::Grid::new("npc_form_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("nameRequiredLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.name).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("npcRoleLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.role).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("category")));
                    egui::ComboBox::from_id_salt("npc_form_cat")
                        .selected_text(t(enum_key(&form.category)))
                        .show_ui(ui, |ui| {
                            for &c in NPC_CATEGORIES {
                                ui.selectable_value(&mut form.category, c.to_string(), t(enum_key(c)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("dispositionLabel")));
                    egui::ComboBox::from_id_salt("npc_form_disp")
                        .selected_text(t(enum_key(&form.disposition)))
                        .show_ui(ui, |ui| {
                            for &d in NPC_DISPOSITIONS {
                                ui.selectable_value(&mut form.disposition, d.to_string(), t(enum_key(d)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("faction")));
                    ui.add(egui::TextEdit::singleline(&mut form.faction).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("sceneOrt")));
                    let no_loc = t("sceneNoLocation");
                    let loc_label = form
                        .location_id
                        .and_then(|lid| locations.iter().find(|l| l.id == lid))
                        .map_or(no_loc.as_str(), |l| l.name.as_str())
                        .to_string();
                    egui::ComboBox::from_id_salt("npc_form_loc")
                        .selected_text(loc_label)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.location_id, None, &no_loc);
                            for l in &locations {
                                ui.selectable_value(&mut form.location_id, Some(l.id), &l.name);
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("uiHpCurrentMax")));
                    ui.horizontal(|ui| {
                        ui.add(egui::DragValue::new(&mut form.hp_current).range(0..=5000));
                        ui.label("/");
                        ui.add(egui::DragValue::new(&mut form.hp_max).range(1..=5000));
                    });
                    ui.end_row();
                });

                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("motivation")));
                ui.add(egui::TextEdit::singleline(&mut form.motivation).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("npcSpecialsLabel")));
                ui.add(egui::TextEdit::multiline(&mut form.specials).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("storyDM")));
                ui.add(egui::TextEdit::multiline(&mut form.notes).desired_rows(2).desired_width(f32::INFINITY));

                // Angriffe mit Direktwurf
                ui.separator();
                ui.label(egui::RichText::new(t("npcAttacks")).strong());
                let mut rem_atk = None;
                for (i, a) in form.attacks.iter().enumerate() {
                    ui.horizontal(|ui| {
                        ui.label(format!("{} ({})", a.name, a.damage));
                        if ui.small_button(t("diceRollButton")).clicked() {
                            match roll_formula(&a.damage) {
                                Ok(res) => state.last_roll = Some(format!("{} — {}: {}", form.name, a.name, res.total)),
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                        if ui.small_button("×").clicked() {
                            rem_atk = Some(i);
                        }
                    });
                }
                if let Some(i) = rem_atk {
                    form.attacks.remove(i);
                }
                ui.horizontal(|ui| {
                    ui.add(egui::TextEdit::singleline(&mut form.new_atk_name).hint_text(t("placeholderAttackNameOptional")).desired_width(120.0));
                    ui.add(egui::TextEdit::singleline(&mut form.new_atk_dmg).hint_text("1W10+2").desired_width(80.0));
                    if ui.small_button(t("add")).clicked() && !form.new_atk_name.trim().is_empty() {
                        form.attacks.push(Angriff {
                            name: form.new_atk_name.trim().to_string(),
                            damage: form.new_atk_dmg.trim().to_string(),
                            note: form.new_atk_note.trim().to_string(),
                        });
                        form.new_atk_name.clear();
                    }
                });

                // Flache NSC-Skills
                ui.separator();
                ui.label(egui::RichText::new(t("skills")).strong());
                let mut rem_sk = None;
                for (k, v) in &mut form.skills {
                    if let Some(mut num) = v.as_i64() {
                        ui.horizontal(|ui| {
                            ui.label(k);
                            if ui.add(egui::DragValue::new(&mut num).range(0..=100)).changed() {
                                *v = Value::from(num);
                            }
                            if ui.small_button("×").clicked() {
                                rem_sk = Some(k.clone());
                            }
                        });
                    }
                }
                if let Some(k) = rem_sk {
                    form.skills.remove(&k);
                }
                ui.horizontal(|ui| {
                    ui.add(egui::TextEdit::singleline(&mut form.new_skill_name).hint_text(t("placeholderSkillNew")).desired_width(120.0));
                    ui.add(egui::DragValue::new(&mut form.new_skill_val).range(0..=100));
                    if ui.small_button(t("add")).clicked() && !form.new_skill_name.trim().is_empty() {
                        form.skills.insert(form.new_skill_name.trim().to_string(), Value::from(form.new_skill_val));
                        form.new_skill_name.clear();
                    }
                });

                if keep {
                    state.selected = Some(form);
                }
            });
    });

    spawn_ids
}

fn show_bestiary_window(
    ctx: &egui::Context,
    state: &mut EnemiesTabState,
    db: &mut KampagneDb,
    bestiary: Option<&mut BestiaryDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) -> Option<Vec<i64>> {
    if !state.bestiary_dialog.open {
        return None;
    }
    let Some(bestiary) = bestiary else {
        state.bestiary_dialog.open = false;
        return None;
    };

    let mut open = state.bestiary_dialog.open;
    let mut close_now = false;
    let mut spawned: Option<Vec<i64>> = None;
    let facets = bestiary.list_facets().unwrap_or_default();
    let filter = BestiaryFilter {
        setting: (state.bestiary_dialog.filter_setting != "Alle")
            .then(|| state.bestiary_dialog.filter_setting.clone()),
        difficulty: (state.bestiary_dialog.filter_difficulty != "Alle")
            .then(|| state.bestiary_dialog.filter_difficulty.clone()),
        suche: (!state.bestiary_dialog.suche.trim().is_empty())
            .then(|| state.bestiary_dialog.suche.trim().to_string()),
        ..Default::default()
    };
    let templates = bestiary.list_templates(&filter).unwrap_or_default();

    egui::Window::new(t("bestiaryTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(740.0)
        .default_height(480.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let all_label = t("all");
            ui.horizontal(|ui| {
                ui.add(
                    egui::TextEdit::singleline(&mut state.bestiary_dialog.suche)
                        .hint_text(t("bestiarySearchPlaceholder"))
                        .desired_width(180.0),
                );
                egui::ComboBox::from_id_salt("best_setting_f")
                    .selected_text(if state.bestiary_dialog.filter_setting == "Alle" {
                        &all_label
                    } else {
                        &state.bestiary_dialog.filter_setting
                    })
                    .show_ui(ui, |ui| {
                        ui.selectable_value(&mut state.bestiary_dialog.filter_setting, "Alle".into(), &all_label);
                        for f in &facets.settings {
                            ui.selectable_value(
                                &mut state.bestiary_dialog.filter_setting,
                                f.wert.clone(),
                                format!("{} ({})", f.wert, f.anzahl),
                            );
                        }
                    });
                egui::ComboBox::from_id_salt("best_diff_f")
                    .selected_text(if state.bestiary_dialog.filter_difficulty == "Alle" {
                        &all_label
                    } else {
                        &state.bestiary_dialog.filter_difficulty
                    })
                    .show_ui(ui, |ui| {
                        ui.selectable_value(&mut state.bestiary_dialog.filter_difficulty, "Alle".into(), &all_label);
                        for &d in TEMPLATE_DIFFICULTIES {
                            ui.selectable_value(&mut state.bestiary_dialog.filter_difficulty, d.into(), d);
                        }
                    });
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.button(t("bestiaryNew")).clicked() {
                        state.bestiary_dialog.selected = Some(BestiaryTemplate::default());
                    }
                });
            });
            ui.separator();

            ui.columns(2, |cols| {
                egui::ScrollArea::vertical()
                    .id_salt("bestiary_list_scroll")
                    .max_height(360.0)
                    .show(&mut cols[0], |ui| {
                        for tpl in &templates {
                            let is_sel = state.bestiary_dialog.selected.as_ref().and_then(|s| s.id) == tpl.id;
                            let lbl = format!("{} [{} · LP {}]", tpl.name, tpl.difficulty, tpl.hp);
                            if ui.selectable_label(is_sel, lbl).clicked() {
                                state.bestiary_dialog.selected = Some(tpl.clone());
                            }
                        }
                    });

                egui::ScrollArea::vertical()
                    .id_salt("bestiary_edit_scroll")
                    .max_height(360.0)
                    .show(&mut cols[1], |ui| {
                        let Some(mut tpl) = state.bestiary_dialog.selected.take() else {
                            ui.label(egui::RichText::new(t("bestiaryPick")).color(colors.text_muted));
                            return;
                        };
                        let mut keep_tpl = true;

                        egui::Grid::new("best_tpl_grid").num_columns(2).show(ui, |ui| {
                            ui.label(format!("{}:", t("nameRequiredLabel")));
                            ui.add(egui::TextEdit::singleline(&mut tpl.name).desired_width(200.0));
                            ui.end_row();
                            ui.label(format!("{}:", t("bestiarySetting")));
                            ui.add(egui::TextEdit::singleline(&mut tpl.setting).desired_width(200.0));
                            ui.end_row();
                            ui.label(format!("{}:", t("bestiarySpecies")));
                            ui.add(egui::TextEdit::singleline(&mut tpl.species).desired_width(200.0));
                            ui.end_row();
                            ui.label(format!("{}:", t("kompHp")));
                            ui.add(egui::DragValue::new(&mut tpl.hp).range(1..=5000));
                            ui.end_row();
                            ui.label(format!("{}:", t("bestiaryDifficulty")));
                            egui::ComboBox::from_id_salt("best_tpl_diff")
                                .selected_text(&tpl.difficulty)
                                .show_ui(ui, |ui| {
                                    for &d in TEMPLATE_DIFFICULTIES {
                                        ui.selectable_value(&mut tpl.difficulty, d.into(), d);
                                    }
                                });
                            ui.end_row();
                            ui.label(format!("{}:", t("bestiaryTags")));
                            ui.add(egui::TextEdit::singleline(&mut tpl.tags).desired_width(200.0));
                            ui.end_row();
                        });
                        ui.label(format!("{}:", t("description")));
                        ui.add(egui::TextEdit::multiline(&mut tpl.description).desired_rows(2).desired_width(f32::INFINITY));
                        ui.label(format!("{}:", t("npcSpecialsLabel")));
                        ui.add(egui::TextEdit::multiline(&mut tpl.specials).desired_rows(2).desired_width(f32::INFINITY));

                        ui.horizontal(|ui| {
                            if ui.button(t("save")).clicked() {
                                let res = match tpl.id {
                                    Some(id) => bestiary.update_template(id, &tpl),
                                    None => bestiary.create_template(&tpl),
                                };
                                match res {
                                    Ok(id) => {
                                        tpl.id = Some(id);
                                        notify("Vorlage gespeichert.".into(), true);
                                    }
                                    Err(e) => notify(e.to_string(), false),
                                }
                            }
                            if let Some(tid) = tpl.id
                                && ui.button(t("delete")).clicked() {
                                    let _ = bestiary.delete_template(tid);
                                    keep_tpl = false;
                                }
                        });

                        if let Some(tid) = tpl.id {
                            ui.separator();
                            ui.horizontal(|ui| {
                                ui.label(format!("{}:", t("uiInsertIntoAdventure")));
                                ui.add(egui::DragValue::new(&mut state.bestiary_dialog.spawn_count).range(1..=20));
                                if ui.button(t("uiInsertAndCombat")).clicked() {
                                    let existing_names: Vec<String> = db
                                        .get_all_npcs()
                                        .unwrap_or_default()
                                        .into_iter()
                                        .map(|n| n.name)
                                        .collect();
                                    let entries = build_encounter(
                                        &[EncounterAuswahl {
                                            template: &tpl,
                                            anzahl: state.bestiary_dialog.spawn_count as i64,
                                        }],
                                        existing_names.iter().map(String::as_str),
                                    );
                                    let mut ids = Vec::new();
                                    let tpl_portrait = bestiary.get_template_portrait(tid).ok().flatten();
                                    for npc_data in entries {
                                        let mut m = Map::new();
                                        m.insert("name".into(), Value::String(npc_data.name));
                                        m.insert("role".into(), Value::String(npc_data.role));
                                        m.insert("description".into(), Value::String(npc_data.description));
                                        m.insert("category".into(), Value::String(npc_data.category));
                                        m.insert("hp_current".into(), Value::from(npc_data.hp_current));
                                        m.insert("hp_max".into(), Value::from(npc_data.hp_max));
                                        m.insert("skills".into(), json!(npc_data.skills));
                                        m.insert("attacks".into(), json!(npc_data.attacks));
                                        m.insert("specials".into(), Value::String(npc_data.specials));
                                        m.insert("notes".into(), Value::String(npc_data.notes));
                                        if let Ok(new_id) = db.create_npc(&m) {
                                            if let Some(ref p) = tpl_portrait {
                                                let _ = db.set_portrait("npc", new_id, p);
                                            }
                                            ids.push(new_id);
                                        }
                                    }
                                    if !ids.is_empty() {
                                        spawned = Some(ids);
                                        close_now = true;
                                    }
                                }
                            });
                        }

                        if keep_tpl {
                            state.bestiary_dialog.selected = Some(tpl);
                        }
                    });
            });
        });

    state.bestiary_dialog.open = open && !close_now;
    spawned
}
