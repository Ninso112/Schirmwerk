//! Log-Tab: Sitzungen (mit Entwurf aus Protokoll), Notizen, Chronik, Vorbereitung
//! (Konsistenzprüfung & vergessene NSCs) sowie Änderungsprotokoll (Undo/Redo).

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::db::models::{ChangelogEntry, Note, Session};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::kalender::{lese_kalender, zeit_teile, KALENDER_META_KEY};
use schirmwerk_core::konsistenz::{
    pruefe_konsistenz, KonsHinweis, KonsHook, KonsNpc, KonsOrt, KonsQuest, KonsSzene,
    KonsistenzDaten,
};
use schirmwerk_core::session_recap::{
    abend_entwurf, RecapChangelogEintrag, RecapChronikEintrag, RecapSitzung, RecapWurfEintrag,
};
use schirmwerk_core::vorbereitung::{vergessene_npcs, PrepNpc, PrepSitzung, PrepSzene};
use schirmwerk_core::zeit::{format_lokal, heute_lokal};

use crate::theme::ThemeColors;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum LogSubTab {
    #[default]
    Sessions,
    Notes,
    Chronicle,
    Prep,
    Changelog,
}

#[derive(Debug, Default)]
pub struct LogTabState {
    pub sub: LogSubTab,
    pub selected_session: Option<SessionForm>,
    pub selected_note: Option<NoteForm>,
    pub new_chronicle_text: String,
    pub new_chronicle_use_cal: bool,
}

#[derive(Debug, Clone)]
pub struct SessionForm {
    pub id: Option<i64>,
    pub session_number: i64,
    pub date: String,
    pub players_present: String,
    pub summary: String,
    pub decisions: String,
    pub cliffhanger: String,
}

impl SessionForm {
    pub fn empty(next_nr: i64) -> Self {
        Self {
            id: None,
            session_number: next_nr,
            date: heute_lokal(),
            players_present: String::new(),
            summary: String::new(),
            decisions: String::new(),
            cliffhanger: String::new(),
        }
    }

    pub fn from_model(s: &Session) -> Self {
        Self {
            id: Some(s.id),
            session_number: s.session_number.unwrap_or(1),
            date: s.date.clone().unwrap_or_default(),
            players_present: s.players_present.join(", "),
            summary: s.summary.clone(),
            decisions: s.decisions.clone(),
            cliffhanger: s.cliffhanger.clone(),
        }
    }
}

#[derive(Debug, Clone)]
pub struct NoteForm {
    pub id: Option<i64>,
    pub folder: String,
    pub title: String,
    pub content: String,
    pub tags: String,
}

impl NoteForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            folder: "Allgemein".into(),
            title: String::new(),
            content: String::new(),
            tags: String::new(),
        }
    }

    pub fn from_model(n: &Note) -> Self {
        Self {
            id: Some(n.id),
            folder: n.folder.clone(),
            title: n.title.clone(),
            content: n.content.clone(),
            tags: n.tags.join(", "),
        }
    }
}

pub fn show_log_tab(
    ui: &mut egui::Ui,
    state: &mut LogTabState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut state.sub, LogSubTab::Sessions, t("tabSessions"));
        ui.selectable_value(&mut state.sub, LogSubTab::Notes, t("tabNotes"));
        ui.selectable_value(&mut state.sub, LogSubTab::Chronicle, t("chronikTitle"));
        ui.selectable_value(&mut state.sub, LogSubTab::Prep, t("tabPrep"));
        ui.selectable_value(&mut state.sub, LogSubTab::Changelog, t("changelogTitle"));
    });
    ui.separator();

    match state.sub {
        LogSubTab::Sessions => show_sessions_view(ui, state, db, colors, notify),
        LogSubTab::Notes => show_notes_view(ui, state, db, colors, notify),
        LogSubTab::Chronicle => show_chronicle_view(ui, state, db, colors, notify),
        LogSubTab::Prep => show_prep_view(ui, db, colors),
        LogSubTab::Changelog => show_changelog_view(ui, db, colors, notify),
    }
}

fn show_sessions_view(
    ui: &mut egui::Ui,
    state: &mut LogTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let sessions = db.get_all_sessions().unwrap_or_default();
    let changelog = db.list_changelog(500).unwrap_or_default();
    let chronicle = db.get_all_chronicle().unwrap_or_default();
    let wuerfe = db.list_dice_log(None, 500).unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = sessions.len().to_string();
            ui.label(egui::RichText::new(t_params("sessionsCount", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                let next_nr = sessions
                    .iter()
                    .filter_map(|s| s.session_number)
                    .max()
                    .unwrap_or(0)
                    + 1;
                state.selected_session = Some(SessionForm::empty(next_nr));
            }
            if ui
                .small_button(t("sessionFromLog"))
                .on_hover_text(t("sessionFromLogTitle"))
                .clicked()
            {
                let r_sess: Vec<RecapSitzung> = sessions
                    .iter()
                    .map(|s| RecapSitzung {
                        session_number: s.session_number.unwrap_or(0),
                        created_at: s.created_at.clone(),
                        players_present: s.players_present.clone(),
                    })
                    .collect();
                let r_log: Vec<RecapChangelogEintrag> = changelog
                    .iter()
                    .map(|e| RecapChangelogEintrag {
                        id: e.id,
                        timestamp: Some(e.timestamp.clone()),
                        entity_type: e.entity_type.clone().unwrap_or_default(),
                        action: e.action.clone().unwrap_or_default(),
                        old_value: e.old_value.clone(),
                        new_value: e.new_value.clone(),
                        source: Some(e.source.clone()),
                    })
                    .collect();
                let r_chron: Vec<RecapChronikEintrag> = chronicle
                    .iter()
                    .map(|c| RecapChronikEintrag {
                        created_at: c.created_at.clone(),
                        text: c.text.clone(),
                    })
                    .collect();
                let r_wuerfe: Vec<RecapWurfEintrag> = wuerfe
                    .iter()
                    .map(|w| RecapWurfEintrag {
                        timestamp: w.timestamp.clone(),
                        outcome: w.outcome.clone(),
                    })
                    .collect();
                let entwurf = abend_entwurf(
                    &r_sess,
                    &r_log,
                    &r_chron,
                    &r_wuerfe,
                    &|k, p| t_params(k, p),
                    None,
                );
                state.selected_session = Some(SessionForm {
                    id: None,
                    session_number: entwurf.session_number,
                    date: entwurf.date,
                    players_present: entwurf.players_present.join(", "),
                    summary: entwurf.summary,
                    decisions: entwurf.decisions,
                    cliffhanger: entwurf.cliffhanger,
                });
            }
        });

        egui::ScrollArea::vertical()
            .id_salt("sessions_list_scroll")
            .show(&mut cols[0], |ui| {
                for s in &sessions {
                    let is_sel = state.selected_session.as_ref().and_then(|f| f.id) == Some(s.id);
                    let lbl = format!(
                        "#{} ({})",
                        s.session_number.unwrap_or(0),
                        s.date.as_deref().unwrap_or("")
                    );
                    if ui.selectable_label(is_sel, lbl).clicked() {
                        state.selected_session = Some(SessionForm::from_model(s));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("session_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_session.take() else {
                    ui.label(egui::RichText::new(t("pickSession")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        let players: Vec<String> = form
                            .players_present
                            .split(',')
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                            .map(str::to_string)
                            .collect();
                        let mut m = Map::new();
                        m.insert("session_number".into(), Value::from(form.session_number));
                        m.insert("date".into(), Value::String(form.date.clone()));
                        m.insert("players_present".into(), json!(players));
                        m.insert("summary".into(), Value::String(form.summary.clone()));
                        m.insert("decisions".into(), Value::String(form.decisions.clone()));
                        m.insert("cliffhanger".into(), Value::String(form.cliffhanger.clone()));
                        let res = match form.id {
                            Some(id) => db.update_session(id, &m).map(|_| id),
                            None => db.create_session(&m),
                        };
                        match res {
                            Ok(id) => {
                                form.id = Some(id);
                                notify("Sitzung gespeichert.".into(), true);
                            }
                            Err(e) => notify(e.to_string(), false),
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_session(id);
                            keep = false;
                        }
                });

                egui::Grid::new("sess_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("uiSessionNumberShort")));
                    ui.add(egui::DragValue::new(&mut form.session_number).range(1..=9999));
                    ui.end_row();
                    ui.label(format!("{}:", t("sessionDate")));
                    ui.add(egui::TextEdit::singleline(&mut form.date).desired_width(140.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("uiSessionPresentShort")));
                    ui.add(egui::TextEdit::singleline(&mut form.players_present).desired_width(220.0));
                    ui.end_row();
                });

                ui.label(format!("{}:", t("sessionSummary")));
                ui.add(egui::TextEdit::multiline(&mut form.summary).desired_rows(5).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("sessionDecisions")));
                ui.add(egui::TextEdit::multiline(&mut form.decisions).desired_rows(3).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("sessionCliffhanger")));
                ui.add(egui::TextEdit::multiline(&mut form.cliffhanger).desired_rows(2).desired_width(f32::INFINITY));

                if keep {
                    state.selected_session = Some(form);
                }
            });
    });
}

fn show_notes_view(
    ui: &mut egui::Ui,
    state: &mut LogTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let notes = db.get_all_notes().unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            ui.label(egui::RichText::new(format!("{} ({})", t("tabNotes"), notes.len())).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_note = Some(NoteForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("notes_list_scroll")
            .show(&mut cols[0], |ui| {
                for n in &notes {
                    let is_sel = state.selected_note.as_ref().and_then(|f| f.id) == Some(n.id);
                    if ui
                        .selectable_label(is_sel, format!("[{}] {}", n.folder, n.title))
                        .clicked()
                    {
                        state.selected_note = Some(NoteForm::from_model(n));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("note_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_note.take() else {
                    ui.label(egui::RichText::new(t("pickNote")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        if form.title.trim().is_empty() {
                            notify("Titel erforderlich.".into(), false);
                        } else {
                            let tags: Vec<String> = form
                                .tags
                                .split(',')
                                .map(str::trim)
                                .filter(|s| !s.is_empty())
                                .map(str::to_string)
                                .collect();
                            let mut m = Map::new();
                            m.insert("folder".into(), Value::String(form.folder.clone()));
                            m.insert("title".into(), Value::String(form.title.trim().to_string()));
                            m.insert("content".into(), Value::String(form.content.clone()));
                            m.insert("tags".into(), json!(tags));
                            let res = match form.id {
                                Some(id) => db.update_note(id, &m).map(|_| id),
                                None => db.create_note(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Notiz gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_note(id);
                            keep = false;
                        }
                });
                egui::Grid::new("note_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("questTitle")));
                    ui.add(egui::TextEdit::singleline(&mut form.title).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("feld_folder")));
                    ui.add(egui::TextEdit::singleline(&mut form.folder).desired_width(160.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("itemTags")));
                    ui.add(egui::TextEdit::singleline(&mut form.tags).desired_width(220.0));
                    ui.end_row();
                });
                ui.label(format!("{}:", t("kompContent")));
                ui.add(
                    egui::TextEdit::multiline(&mut form.content)
                        .desired_rows(10)
                        .desired_width(f32::INFINITY),
                );
                if keep {
                    state.selected_note = Some(form);
                }
            });
    });
}

fn show_chronicle_view(
    ui: &mut egui::Ui,
    state: &mut LogTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let kal = db
        .get_meta(KALENDER_META_KEY)
        .ok()
        .flatten()
        .map(|s| lese_kalender(Some(&s)))
        .unwrap_or_default();

    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.new_chronicle_text)
                .hint_text(t("chronikPlaceholder"))
                .desired_width(320.0),
        );
        if kal.enabled {
            ui.checkbox(&mut state.new_chronicle_use_cal, t("kalTitle"));
        }
        if ui.button(t("add")).clicked() && !state.new_chronicle_text.trim().is_empty() {
            let wm = if kal.enabled && state.new_chronicle_use_cal {
                Some(kal.minuten)
            } else {
                None
            };
            match db.create_chronicle_entry(&state.new_chronicle_text, wm) {
                Ok(_) => state.new_chronicle_text.clear(),
                Err(e) => notify(e.to_string(), false),
            }
        }
    });
    ui.separator();

    let entries = db.get_all_chronicle().unwrap_or_default();
    egui::ScrollArea::vertical()
        .id_salt("chronicle_scroll")
        .show(ui, |ui| {
            for e in &entries {
                ui.horizontal(|ui| {
                    if let Some(m) = e.world_minutes {
                        let z = zeit_teile(m);
                        ui.label(
                            egui::RichText::new(format!("[Tag {}, {}]", z.tag, z.uhrzeit))
                                .small()
                                .color(colors.accent),
                        );
                    }
                    ui.label(&e.text);
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button(t("delete")).clicked() {
                            let _ = db.delete_chronicle_entry(e.id);
                        }
                    });
                });
            }
        });
}

fn show_prep_view(ui: &mut egui::Ui, db: &KampagneDb, colors: &ThemeColors) {
    let szenen = db.get_all_story_scenes().unwrap_or_default();
    let npcs = db.get_all_npcs().unwrap_or_default();
    let orte = db.get_all_locations().unwrap_or_default();
    let quests = db.get_all_quests().unwrap_or_default();
    let hinweise = db.get_all_clues().unwrap_or_default();
    let hooks = db.get_all_plot_hooks(None).unwrap_or_default();
    let sessions = db.get_all_sessions().unwrap_or_default();
    let kal = db
        .get_meta(KALENDER_META_KEY)
        .ok()
        .flatten()
        .map(|s| lese_kalender(Some(&s)))
        .unwrap_or_default();

    let k_szenen: Vec<KonsSzene<'_>> = szenen
        .iter()
        .map(|s| KonsSzene {
            id: s.id,
            title: &s.title,
            status: &s.status,
            linked_npc_ids: &s.linked_npc_ids,
            linked_location_id: s.linked_location_id,
        })
        .collect();
    let k_npcs: Vec<KonsNpc<'_>> = npcs
        .iter()
        .map(|n| KonsNpc {
            id: n.id,
            name: &n.name,
            hp_current: n.hp_current,
            hp_max: n.hp_max,
            location_id: n.location_id,
        })
        .collect();
    let k_orte: Vec<KonsOrt> = orte.iter().map(|o| KonsOrt { id: o.id }).collect();
    let k_quests: Vec<KonsQuest<'_>> = quests
        .iter()
        .map(|q| KonsQuest {
            title: &q.title,
            status: &q.status,
            deadline_minutes: q.deadline_minutes,
        })
        .collect();
    let k_hinweise: Vec<KonsHinweis<'_>> = hinweise
        .iter()
        .map(|c| KonsHinweis {
            title: &c.title,
            revealed: c.revealed,
            linked_scene_id: c.linked_scene_id,
            linked_location_id: c.linked_location_id,
        })
        .collect();
    let k_hooks: Vec<KonsHook<'_>> = hooks
        .iter()
        .map(|h| KonsHook {
            description: &h.description,
            resolved: h.resolved,
            linked_scene_ids: &h.linked_scene_ids,
        })
        .collect();

    let befunde = pruefe_konsistenz(&KonsistenzDaten {
        szenen: &k_szenen,
        npcs: &k_npcs,
        orte: &k_orte,
        quests: &k_quests,
        hinweise: &k_hinweise,
        hooks: &k_hooks,
        kalender: kal.enabled.then_some(&kal),
    });

    let p_npcs: Vec<PrepNpc<'_>> = npcs
        .iter()
        .map(|n| PrepNpc {
            id: n.id,
            name: &n.name,
            category: &n.category,
            hp_current: n.hp_current,
            hp_max: n.hp_max,
            updated_at: &n.updated_at,
        })
        .collect();
    let p_szenen: Vec<PrepSzene<'_>> = szenen
        .iter()
        .map(|s| PrepSzene {
            status: &s.status,
            linked_npc_ids: &s.linked_npc_ids,
        })
        .collect();
    let p_sessions: Vec<PrepSitzung<'_>> = sessions
        .iter()
        .map(|s| PrepSitzung {
            created_at: &s.created_at,
            cliffhanger: &s.cliffhanger,
        })
        .collect();
    let vergessen = vergessene_npcs(&p_npcs, &p_szenen, &p_sessions, 3);

    egui::ScrollArea::vertical()
        .id_salt("prep_scroll")
        .show(ui, |ui| {
            ui.label(egui::RichText::new(t("uiConsistencyTitle")).strong().color(colors.accent));
            if befunde.is_empty() {
                ui.colored_label(colors.success, t("consistencyNone"));
            } else {
                for b in &befunde {
                    let params: Vec<(&str, &str)> =
                        b.params.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
                    ui.colored_label(colors.warning, format!("• {}", t_params(&b.key, &params)));
                }
            }

            ui.add_space(10.0);
            ui.label(
                egui::RichText::new(t("uiForgottenNpcsTitle"))
                    .strong()
                    .color(colors.accent),
            );
            if vergessen.is_empty() {
                ui.label(egui::RichText::new(t("uiForgottenNpcsEmpty")).color(colors.text_muted));
            } else {
                for n in vergessen {
                    ui.label(format!("• {}", n.name));
                }
            }
        });
}

fn show_changelog_view(
    ui: &mut egui::Ui,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let entries: Vec<ChangelogEntry> = db.list_changelog(100).unwrap_or_default();
    if entries.is_empty() {
        ui.label(egui::RichText::new(t("historyEmpty")).color(colors.text_muted));
        return;
    }

    egui::ScrollArea::vertical()
        .id_salt("changelog_scroll")
        .show(ui, |ui| {
            for e in &entries {
                ui.horizontal(|ui| {
                    let zeit = format_lokal(&e.timestamp);
                    let et = e.entity_type.as_deref().unwrap_or("?");
                    let act = e.action.as_deref().unwrap_or("?");
                    let id_str = e.entity_id.map_or("?".into(), |i| i.to_string());
                    ui.label(
                        egui::RichText::new(format!("[{zeit}]"))
                            .small()
                            .color(colors.text_muted),
                    );
                    ui.label(format!("{et} #{id_str} ({act})"));
                    ui.label(egui::RichText::new(&e.source).small().color(colors.accent));
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button(t("uiRedo")).clicked() {
                            match db.redo_changelog_entry(e.id) {
                                Ok(r) if r.ok => notify("Wiederhergestellt.".into(), true),
                                Ok(r) => notify(r.message.unwrap_or_default(), false),
                                Err(err) => notify(err.to_string(), false),
                            }
                        }
                        if ui.small_button(t("uiUndoShort")).clicked() {
                            match db.undo_changelog_entry(e.id) {
                                Ok(r) if r.ok => notify("Rückgängig gemacht.".into(), true),
                                Ok(r) => notify(r.message.unwrap_or_default(), false),
                                Err(err) => notify(err.to_string(), false),
                            }
                        }
                    });
                });
            }
        });
}
