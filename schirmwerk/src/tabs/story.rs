//! Story-Tab: Szenen, Plot-Hooks, Quests, Fraktionen, Hinweise & Beziehungsnetz.

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::ansehen::{ansehen_key, klemme_ansehen};
use schirmwerk_core::beziehungsnetz::{
    baue_netz, layout_netz, LayoutOptionen, NetzCharakter, NetzDaten, NetzFraktion, NetzKnoten,
    NetzNpc, NetzOrt, NetzSzene,
};
use schirmwerk_core::constants::{
    FACTION_ALIGNMENTS, QUEST_PRIORITIES, QUEST_STATUSES, SCENE_STATUSES,
};
use schirmwerk_core::db::models::{
    Character, Clue, Faction, Location, Npc, PlotHook, Quest, StoryScene,
};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::i18n::{enum_key, t, t_params};
use schirmwerk_core::kalender::{lese_kalender, zeit_teile, KALENDER_META_KEY};
use schirmwerk_core::stimmung::STIMMUNGEN;

use crate::theme::ThemeColors;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum StorySubTab {
    #[default]
    Scenes,
    Hooks,
    Quests,
    Factions,
    Clues,
    Net,
}

#[derive(Debug, Default)]
pub struct StoryTabState {
    pub sub: StorySubTab,
    pub selected_scene: Option<SceneForm>,
    pub selected_quest: Option<QuestForm>,
    pub selected_faction: Option<FactionForm>,
    pub selected_clue: Option<ClueForm>,
    pub new_hook_text: String,
    pub hook_filter_open_only: bool,
}

#[derive(Debug, Clone)]
pub struct SceneForm {
    pub id: Option<i64>,
    pub title: String,
    pub description: String,
    pub act: i64,
    pub chapter: i64,
    pub status: String,
    pub dm_notes: String,
    pub linked_location_id: Option<i64>,
    pub reminder: String,
    pub mood: String,
}

impl SceneForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            title: String::new(),
            description: String::new(),
            act: 1,
            chapter: 1,
            status: "Geplant".into(),
            dm_notes: String::new(),
            linked_location_id: None,
            reminder: String::new(),
            mood: String::new(),
        }
    }

    pub fn from_model(s: &StoryScene) -> Self {
        Self {
            id: Some(s.id),
            title: s.title.clone(),
            description: s.description.clone(),
            act: s.act,
            chapter: s.chapter,
            status: s.status.clone(),
            dm_notes: s.dm_notes.clone(),
            linked_location_id: s.linked_location_id,
            reminder: s.reminder.clone(),
            mood: s.mood.clone(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct QuestForm {
    pub id: Option<i64>,
    pub title: String,
    pub description: String,
    pub status: String,
    pub reward: String,
    pub priority: String,
    pub deadline_days: i64,
    pub has_deadline: bool,
}

impl QuestForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            title: String::new(),
            description: String::new(),
            status: "Aktiv".into(),
            reward: String::new(),
            priority: "Normal".into(),
            deadline_days: 0,
            has_deadline: false,
        }
    }

    pub fn from_model(q: &Quest) -> Self {
        Self {
            id: Some(q.id),
            title: q.title.clone(),
            description: q.description.clone(),
            status: q.status.clone(),
            reward: q.reward.clone(),
            priority: q.priority.clone(),
            deadline_days: q.deadline_minutes.map_or(0, |m| m / (24 * 60) + 1),
            has_deadline: q.deadline_minutes.is_some(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct FactionForm {
    pub id: Option<i64>,
    pub name: String,
    pub description: String,
    pub alignment: String,
    pub goals: String,
    pub secrets: String,
    pub reputation: i64,
    pub bekannt: bool,
}

impl FactionForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            name: String::new(),
            description: String::new(),
            alignment: "Unbekannt".into(),
            goals: String::new(),
            secrets: String::new(),
            reputation: 0,
            bekannt: false,
        }
    }

    pub fn from_model(f: &Faction) -> Self {
        Self {
            id: Some(f.id),
            name: f.name.clone(),
            description: f.description.clone(),
            alignment: f.alignment.clone(),
            goals: f.goals.clone(),
            secrets: f.secrets.clone(),
            reputation: f.reputation,
            bekannt: f.bekannt,
        }
    }
}

#[derive(Debug, Clone)]
pub struct ClueForm {
    pub id: Option<i64>,
    pub title: String,
    pub text: String,
    pub revealed: bool,
    pub linked_scene_id: Option<i64>,
    pub linked_location_id: Option<i64>,
    pub notes: String,
}

impl ClueForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            title: String::new(),
            text: String::new(),
            revealed: false,
            linked_scene_id: None,
            linked_location_id: None,
            notes: String::new(),
        }
    }

    pub fn from_model(c: &Clue) -> Self {
        Self {
            id: Some(c.id),
            title: c.title.clone(),
            text: c.text.clone(),
            revealed: c.revealed,
            linked_scene_id: c.linked_scene_id,
            linked_location_id: c.linked_location_id,
            notes: c.notes.clone(),
        }
    }
}

pub fn show_story_tab(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut state.sub, StorySubTab::Scenes, t("subScenes"));
        ui.selectable_value(&mut state.sub, StorySubTab::Hooks, t("kompPlotHooks"));
        ui.selectable_value(&mut state.sub, StorySubTab::Quests, t("kompQuests"));
        ui.selectable_value(&mut state.sub, StorySubTab::Factions, t("storySubFactions"));
        ui.selectable_value(&mut state.sub, StorySubTab::Clues, t("cluesTitle"));
        ui.selectable_value(&mut state.sub, StorySubTab::Net, t("storySubNet"));
    });
    ui.separator();

    match state.sub {
        StorySubTab::Scenes => show_scenes_view(ui, state, db, colors, notify),
        StorySubTab::Hooks => show_hooks_view(ui, state, db, colors, notify),
        StorySubTab::Quests => show_quests_view(ui, state, db, colors, notify),
        StorySubTab::Factions => show_factions_view(ui, state, db, colors, notify),
        StorySubTab::Clues => show_clues_view(ui, state, db, colors, notify),
        StorySubTab::Net => show_net_view(ui, db, colors),
    }
}

fn show_scenes_view(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let scenes = db.get_all_story_scenes().unwrap_or_default();
    let locations = db.get_all_locations().unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = scenes.len().to_string();
            ui.label(egui::RichText::new(t_params("scenesCount", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_scene = Some(SceneForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("scenes_list_scroll")
            .show(&mut cols[0], |ui| {
                let mut move_swap: Option<(usize, usize)> = None;
                for (idx, sc) in scenes.iter().enumerate() {
                    let is_sel = state.selected_scene.as_ref().and_then(|s| s.id) == Some(sc.id);
                    ui.horizontal(|ui| {
                        if ui.add_enabled(idx > 0, egui::Button::new("^").small()).clicked() {
                            move_swap = Some((idx, idx - 1));
                        }
                        if ui
                            .add_enabled(idx + 1 < scenes.len(), egui::Button::new("v").small())
                            .clicked()
                        {
                            move_swap = Some((idx, idx + 1));
                        }
                        let lbl = format!(
                            "A{}.K{} — {} [{}]",
                            sc.act,
                            sc.chapter,
                            sc.title,
                            t(enum_key(&sc.status))
                        );
                        if ui.selectable_label(is_sel, lbl).clicked() {
                            state.selected_scene = Some(SceneForm::from_model(sc));
                        }
                    });
                }
                if let Some((a, b)) = move_swap {
                    let mut ids: Vec<i64> = scenes.iter().map(|s| s.id).collect();
                    ids.swap(a, b);
                    let _ = db.reorder_scenes(&ids);
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("scene_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_scene.take() else {
                    ui.label(egui::RichText::new(t("scenePick")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        if form.title.trim().is_empty() {
                            notify("Titel erforderlich.".into(), false);
                        } else {
                            let mut m = Map::new();
                            m.insert("title".into(), Value::String(form.title.trim().to_string()));
                            m.insert("description".into(), Value::String(form.description.clone()));
                            m.insert("act".into(), Value::from(form.act));
                            m.insert("chapter".into(), Value::from(form.chapter));
                            m.insert("status".into(), Value::String(form.status.clone()));
                            m.insert("dm_notes".into(), Value::String(form.dm_notes.clone()));
                            m.insert(
                                "linked_location_id".into(),
                                form.linked_location_id.map(Value::from).unwrap_or(Value::Null),
                            );
                            m.insert("reminder".into(), Value::String(form.reminder.clone()));
                            m.insert("mood".into(), Value::String(form.mood.clone()));
                            let res = match form.id {
                                Some(id) => db.update_scene(id, &m).map(|_| id),
                                None => db.create_scene(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Szene gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_scene(id);
                            keep = false;
                        }
                });

                egui::Grid::new("scene_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("questTitle")));
                    ui.add(egui::TextEdit::singleline(&mut form.title).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("uiActChapterLabel")));
                    ui.horizontal(|ui| {
                        ui.add(egui::DragValue::new(&mut form.act).range(1..=99));
                        ui.label("/");
                        ui.add(egui::DragValue::new(&mut form.chapter).range(1..=99));
                    });
                    ui.end_row();
                    ui.label(format!("{}:", t("sceneStatus")));
                    egui::ComboBox::from_id_salt("scene_status_cb")
                        .selected_text(t(enum_key(&form.status)))
                        .show_ui(ui, |ui| {
                            for &st in SCENE_STATUSES {
                                ui.selectable_value(&mut form.status, st.into(), t(enum_key(st)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("sceneMood")));
                    let mood_sel = if form.mood.is_empty() {
                        t("moodNone")
                    } else {
                        t(&format!("mood_{}", form.mood))
                    };
                    egui::ComboBox::from_id_salt("scene_mood_cb")
                        .selected_text(mood_sel)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.mood, String::new(), t("moodNone"));
                            for &st in STIMMUNGEN {
                                ui.selectable_value(&mut form.mood, st.into(), t(&format!("mood_{st}")));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("sceneOrt")));
                    let no_loc = t("sceneNoLocation");
                    let loc_lbl = form
                        .linked_location_id
                        .and_then(|lid| locations.iter().find(|l| l.id == lid))
                        .map_or(no_loc.as_str(), |l| l.name.as_str())
                        .to_string();
                    egui::ComboBox::from_id_salt("scene_loc_cb")
                        .selected_text(loc_lbl)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.linked_location_id, None, &no_loc);
                            for l in &locations {
                                ui.selectable_value(&mut form.linked_location_id, Some(l.id), &l.name);
                            }
                        });
                    ui.end_row();
                });

                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(3).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("sceneReminder")));
                ui.add(egui::TextEdit::singleline(&mut form.reminder).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("storyDM")));
                ui.add(egui::TextEdit::multiline(&mut form.dm_notes).desired_rows(3).desired_width(f32::INFINITY));

                if keep {
                    state.selected_scene = Some(form);
                }
            });
    });
}

fn show_hooks_view(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.new_hook_text)
                .hint_text(t("sceneAddHook"))
                .desired_width(280.0),
        );
        if ui.button(t("add")).clicked() && !state.new_hook_text.trim().is_empty() {
            match db.create_plot_hook(state.new_hook_text.trim()) {
                Ok(_) => state.new_hook_text.clear(),
                Err(e) => notify(e.to_string(), false),
            }
        }
        ui.checkbox(&mut state.hook_filter_open_only, t("kompOpen"));
    });
    ui.separator();

    let hooks: Vec<PlotHook> = db
        .get_all_plot_hooks(state.hook_filter_open_only.then_some(false))
        .unwrap_or_default();

    if hooks.is_empty() {
        ui.label(egui::RichText::new(t("noHooks")).color(colors.text_muted));
        return;
    }

    egui::ScrollArea::vertical()
        .id_salt("hooks_scroll")
        .show(ui, |ui| {
            let mut swap_op = None;
            for (idx, h) in hooks.iter().enumerate() {
                ui.horizontal(|ui| {
                    let prefix = if h.resolved { "[x] " } else { "[ ] " };
                    ui.label(format!("{prefix}{}", h.description));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button(t("delete")).clicked() {
                            let _ = db.delete_plot_hook(h.id);
                        }
                        if !h.resolved && ui.small_button(t("uiResolveShort")).clicked() {
                            let _ = db.resolve_plot_hook(h.id);
                        }
                        if idx + 1 < hooks.len() && ui.small_button("v").clicked() {
                            swap_op = Some((idx, idx + 1));
                        }
                        if idx > 0 && ui.small_button("^").clicked() {
                            swap_op = Some((idx, idx - 1));
                        }
                    });
                });
            }
            if let Some((a, b)) = swap_op {
                let mut ids: Vec<i64> = hooks.iter().map(|h| h.id).collect();
                ids.swap(a, b);
                let _ = db.reorder_plot_hooks(&ids);
            }
        });
}

fn show_quests_view(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let quests = db.get_all_quests().unwrap_or_default();
    let kal = db
        .get_meta(KALENDER_META_KEY)
        .ok()
        .flatten()
        .map(|s| lese_kalender(Some(&s)))
        .unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = quests.len().to_string();
            ui.label(egui::RichText::new(t_params("questsCount", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_quest = Some(QuestForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("quests_list_scroll")
            .show(&mut cols[0], |ui| {
                for q in &quests {
                    let is_sel = state.selected_quest.as_ref().and_then(|s| s.id) == Some(q.id);
                    let frist = q
                        .deadline_minutes
                        .map(|m| {
                            let z = zeit_teile(m);
                            let ueber = kal.enabled && kal.minuten > m;
                            if ueber {
                                format!(" ! Tag {} ({})", z.tag, z.uhrzeit)
                            } else {
                                format!(" · Frist Tag {}", z.tag)
                            }
                        })
                        .unwrap_or_default();
                    let lbl = format!("[{}] {} ({}){frist}", q.priority, q.title, q.status);
                    if ui.selectable_label(is_sel, lbl).clicked() {
                        state.selected_quest = Some(QuestForm::from_model(q));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("quest_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_quest.take() else {
                    ui.label(egui::RichText::new(t("questPick")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        if form.title.trim().is_empty() {
                            notify("Titel erforderlich.".into(), false);
                        } else {
                            let mut m = Map::new();
                            m.insert("title".into(), Value::String(form.title.trim().to_string()));
                            m.insert("description".into(), Value::String(form.description.clone()));
                            m.insert("status".into(), Value::String(form.status.clone()));
                            m.insert("reward".into(), Value::String(form.reward.clone()));
                            m.insert("priority".into(), Value::String(form.priority.clone()));
                            let dl = if form.has_deadline && form.deadline_days > 0 {
                                Value::from((form.deadline_days - 1) * 24 * 60 + 20 * 60)
                            } else {
                                Value::Null
                            };
                            m.insert("deadline_minutes".into(), dl);
                            let res = match form.id {
                                Some(id) => db.update_quest(id, &m).map(|_| id),
                                None => db.create_quest(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Quest gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_quest(id);
                            keep = false;
                        }
                });

                egui::Grid::new("quest_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("questTitle")));
                    ui.add(egui::TextEdit::singleline(&mut form.title).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("questStatus")));
                    egui::ComboBox::from_id_salt("quest_status_cb")
                        .selected_text(t(enum_key(&form.status)))
                        .show_ui(ui, |ui| {
                            for &s in QUEST_STATUSES {
                                ui.selectable_value(&mut form.status, s.into(), t(enum_key(s)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("questPriority")));
                    egui::ComboBox::from_id_salt("quest_prio_cb")
                        .selected_text(t(enum_key(&form.priority)))
                        .show_ui(ui, |ui| {
                            for &p in QUEST_PRIORITIES {
                                ui.selectable_value(&mut form.priority, p.into(), t(enum_key(p)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("questRewardLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.reward).desired_width(220.0));
                    ui.end_row();
                });

                ui.horizontal(|ui| {
                    ui.checkbox(&mut form.has_deadline, t("deadlineLabel"));
                    if form.has_deadline {
                        if form.deadline_days < 1 {
                            form.deadline_days = 1;
                        }
                        ui.add(egui::DragValue::new(&mut form.deadline_days).range(1..=9999));
                    }
                });
                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(4).desired_width(f32::INFINITY));

                if keep {
                    state.selected_quest = Some(form);
                }
            });
    });
}

fn show_factions_view(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let factions = db.get_all_factions().unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = factions.len().to_string();
            ui.label(egui::RichText::new(t_params("factionsCount", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_faction = Some(FactionForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("factions_list_scroll")
            .show(&mut cols[0], |ui| {
                for f in &factions {
                    let is_sel = state.selected_faction.as_ref().and_then(|s| s.id) == Some(f.id);
                    let badge = if f.bekannt { "• " } else { "" };
                    let lbl = format!("{badge}{} (Ansehen {:+})", f.name, f.reputation);
                    if ui.selectable_label(is_sel, lbl).clicked() {
                        state.selected_faction = Some(FactionForm::from_model(f));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("faction_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_faction.take() else {
                    ui.label(egui::RichText::new(t("factionPick")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        if form.name.trim().is_empty() {
                            notify("Name erforderlich.".into(), false);
                        } else {
                            let mut m = Map::new();
                            m.insert("name".into(), Value::String(form.name.trim().to_string()));
                            m.insert("description".into(), Value::String(form.description.clone()));
                            m.insert("alignment".into(), Value::String(form.alignment.clone()));
                            m.insert("goals".into(), Value::String(form.goals.clone()));
                            m.insert("secrets".into(), Value::String(form.secrets.clone()));
                            m.insert("reputation".into(), Value::from(klemme_ansehen(form.reputation)));
                            m.insert("bekannt".into(), Value::from(if form.bekannt { 1 } else { 0 }));
                            let res = match form.id {
                                Some(id) => db.update_faction(id, &m).map(|_| id),
                                None => db.create_faction(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Fraktion gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_faction(id);
                            keep = false;
                        }
                });

                ui.checkbox(&mut form.bekannt, t("knownToPlayers"));
                egui::Grid::new("faction_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("nameRequiredLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.name).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("factionAlignment")));
                    egui::ComboBox::from_id_salt("fac_align_cb")
                        .selected_text(t(enum_key(&form.alignment)))
                        .show_ui(ui, |ui| {
                            for &a in FACTION_ALIGNMENTS {
                                ui.selectable_value(&mut form.alignment, a.into(), t(enum_key(a)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("uiReputationRange")));
                    ui.horizontal(|ui| {
                        if ui.small_button("−").clicked() {
                            form.reputation = klemme_ansehen(form.reputation - 1);
                        }
                        ui.label(format!("{:+} ({})", form.reputation, t(&ansehen_key(form.reputation))));
                        if ui.small_button("+").clicked() {
                            form.reputation = klemme_ansehen(form.reputation + 1);
                        }
                    });
                    ui.end_row();
                });

                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("kompGoals")));
                ui.add(egui::TextEdit::multiline(&mut form.goals).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("kompSecrets")));
                ui.add(egui::TextEdit::multiline(&mut form.secrets).desired_rows(2).desired_width(f32::INFINITY));

                if keep {
                    state.selected_faction = Some(form);
                }
            });
    });
}

fn show_clues_view(
    ui: &mut egui::Ui,
    state: &mut StoryTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let clues = db.get_all_clues().unwrap_or_default();
    let scenes = db.get_all_story_scenes().unwrap_or_default();
    let locations = db.get_all_locations().unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = clues.len().to_string();
            ui.label(egui::RichText::new(t_params("cluesTab", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_clue = Some(ClueForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("clues_list_scroll")
            .show(&mut cols[0], |ui| {
                for c in &clues {
                    let is_sel = state.selected_clue.as_ref().and_then(|s| s.id) == Some(c.id);
                    let badge = if c.revealed { "[+] " } else { "[-] " };
                    if ui.selectable_label(is_sel, format!("{badge}{}", c.title)).clicked() {
                        state.selected_clue = Some(ClueForm::from_model(c));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("clue_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_clue.take() else {
                    ui.label(egui::RichText::new(t("cluePick")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        let mut m = Map::new();
                        m.insert("title".into(), Value::String(form.title.trim().to_string()));
                        m.insert("text".into(), Value::String(form.text.clone()));
                        m.insert("revealed".into(), Value::Bool(form.revealed));
                        m.insert(
                            "linked_scene_id".into(),
                            form.linked_scene_id.map(Value::from).unwrap_or(Value::Null),
                        );
                        m.insert(
                            "linked_location_id".into(),
                            form.linked_location_id.map(Value::from).unwrap_or(Value::Null),
                        );
                        m.insert("notes".into(), Value::String(form.notes.clone()));
                        let res = match form.id {
                            Some(id) => db.update_clue(id, &m).map(|_| id),
                            None => db.create_clue(&m),
                        };
                        match res {
                            Ok(id) => {
                                form.id = Some(id);
                                notify("Hinweis gespeichert.".into(), true);
                            }
                            Err(e) => notify(e.to_string(), false),
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_clue(id);
                            keep = false;
                        }
                });

                ui.checkbox(&mut form.revealed, t("clueRevealed"));
                ui.horizontal(|ui| {
                    ui.label(format!("{}:", t("questTitle")));
                    ui.add(egui::TextEdit::singleline(&mut form.title).desired_width(220.0));
                });
                ui.horizontal(|ui| {
                    let no_sc = format!("— {} —", t("clueScene"));
                    let sc_lbl = form
                        .linked_scene_id
                        .and_then(|sid| scenes.iter().find(|s| s.id == sid))
                        .map_or(no_sc.as_str(), |s| s.title.as_str())
                        .to_string();
                    egui::ComboBox::from_id_salt("clue_scene_cb")
                        .selected_text(sc_lbl)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.linked_scene_id, None, &no_sc);
                            for s in &scenes {
                                ui.selectable_value(&mut form.linked_scene_id, Some(s.id), &s.title);
                            }
                        });

                    let no_loc = t("sceneNoLocation");
                    let loc_lbl = form
                        .linked_location_id
                        .and_then(|lid| locations.iter().find(|l| l.id == lid))
                        .map_or(no_loc.as_str(), |l| l.name.as_str())
                        .to_string();
                    egui::ComboBox::from_id_salt("clue_loc_cb")
                        .selected_text(loc_lbl)
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.linked_location_id, None, &no_loc);
                            for l in &locations {
                                ui.selectable_value(&mut form.linked_location_id, Some(l.id), &l.name);
                            }
                        });
                });
                ui.label(format!("{}:", t("kompContent")));
                ui.add(egui::TextEdit::multiline(&mut form.text).desired_rows(3).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("storyDM")));
                ui.add(egui::TextEdit::multiline(&mut form.notes).desired_rows(2).desired_width(f32::INFINITY));

                if keep {
                    state.selected_clue = Some(form);
                }
            });
    });
}

fn show_net_view(ui: &mut egui::Ui, db: &KampagneDb, colors: &ThemeColors) {
    let chars: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let npcs: Vec<Npc> = db.get_all_npcs().unwrap_or_default();
    let locations: Vec<Location> = db.get_all_locations().unwrap_or_default();
    let factions: Vec<Faction> = db.get_all_factions().unwrap_or_default();
    let scenes: Vec<StoryScene> = db.get_all_story_scenes().unwrap_or_default();

    let n_chars: Vec<NetzCharakter<'_>> = chars
        .iter()
        .map(|c| NetzCharakter {
            id: c.id,
            name: &c.name,
            relationships: &c.relationships,
        })
        .collect();
    let n_npcs: Vec<NetzNpc<'_>> = npcs
        .iter()
        .map(|n| NetzNpc {
            id: n.id,
            name: &n.name,
            faction: &n.faction,
            location_id: n.location_id,
            relationships: &n.relationships,
        })
        .collect();
    let n_locs: Vec<NetzOrt<'_>> = locations
        .iter()
        .map(|l| NetzOrt {
            id: l.id,
            name: &l.name,
            linked_npc_ids: &l.linked_npc_ids,
        })
        .collect();
    let n_facs: Vec<NetzFraktion<'_>> = factions
        .iter()
        .map(|f| NetzFraktion {
            id: f.id,
            name: &f.name,
            related_npc_ids: &f.related_npc_ids,
        })
        .collect();
    let n_scenes: Vec<NetzSzene<'_>> = scenes
        .iter()
        .map(|s| NetzSzene {
            id: s.id,
            title: &s.title,
            linked_npc_ids: &s.linked_npc_ids,
            linked_location_id: s.linked_location_id,
        })
        .collect();

    let graph = baue_netz(&NetzDaten {
        characters: &n_chars,
        npcs: &n_npcs,
        locations: &n_locs,
        factions: &n_facs,
        scenes: &n_scenes,
    });
    if graph.knoten.is_empty() {
        ui.label(egui::RichText::new(t("netzEmpty")).color(colors.text_muted));
        return;
    }

    let avail = ui.available_size();
    let w = avail.x.max(320.0);
    let h = (avail.y - 20.0).max(320.0);
    let layout = layout_netz(
        &graph.knoten,
        &graph.kanten,
        LayoutOptionen {
            breite: f64::from(w),
            hoehe: f64::from(h),
            ..Default::default()
        },
    );

    let (rect, _) = ui.allocate_exact_size(egui::vec2(w, h), egui::Sense::hover());
    let painter = ui.painter_at(rect);
    painter.rect_filled(rect, 8.0, colors.bg_subtle);

    let pos_of = |id: &str| -> Option<egui::Pos2> {
        layout
            .get(id)
            .map(|p| egui::pos2(rect.left() + p.x as f32, rect.top() + p.y as f32))
    };

    for (a_id, b_id) in &graph.kanten {
        if let (Some(a), Some(b)) = (pos_of(a_id), pos_of(b_id)) {
            painter.line_segment([a, b], egui::Stroke::new(1.2, colors.border_strong));
        }
    }

    for knoten in &graph.knoten {
        if let Some(p) = pos_of(&knoten.id) {
            let col = knoten_farbe(knoten, colors);
            painter.circle_filled(p, 8.0, col);
            painter.text(
                p + egui::vec2(0.0, 14.0),
                egui::Align2::CENTER_TOP,
                &knoten.name,
                egui::FontId::proportional(11.0),
                colors.text,
            );
        }
    }
    let _ = json!(null);
}

fn knoten_farbe(k: &NetzKnoten, colors: &ThemeColors) -> egui::Color32 {
    match k.typ {
        schirmwerk_core::beziehungsnetz::KnotenTyp::Character => colors.success,
        schirmwerk_core::beziehungsnetz::KnotenTyp::Npc => colors.accent,
        schirmwerk_core::beziehungsnetz::KnotenTyp::Location => colors.warning,
        schirmwerk_core::beziehungsnetz::KnotenTyp::Faction => colors.danger,
        schirmwerk_core::beziehungsnetz::KnotenTyp::Scene => colors.accent_soft,
    }
}
