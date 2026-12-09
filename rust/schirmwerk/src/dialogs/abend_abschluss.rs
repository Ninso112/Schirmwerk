//! „Abend abschließen“-Assistent:
//! 1. Charakter-Steigerung  2. Sitzungsprotokoll  3. Spotlight
//! 4. Geistesblitze erneuern  5. Rückblick exportieren  6. Backup anlegen.

use std::collections::BTreeMap;

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::db::models::Character;
use schirmwerk_core::db::{CampaignManager, KampagneDb};
use schirmwerk_core::i18n::{get_locale, t, t_params, t_with};
use schirmwerk_core::rueckblick::{baue_rueckblick, RueckblickChronik, RueckblickDaten, RueckblickHinweis};
use schirmwerk_core::session_recap::{
    abend_entwurf, RecapChangelogEintrag, RecapChronikEintrag, RecapSitzung, RecapWurfEintrag,
    SitzungsEntwurf,
};
use schirmwerk_core::spotlight::{
    auswertung, lese_spotlight, schreibe_spotlight, SpotlightCharakter, SPOTLIGHT_META_KEY,
};
use schirmwerk_core::steigerung::{
    steigere_skill, steigerungs_kandidaten, CharakterSteigerung, SteigerungsCharakter,
    WurfProtokoll, MAX_SKILL,
};
use schirmwerk_core::zeit::heute_lokal;
use schirmwerk_core::ziele::ZielCharakter;

use crate::dialogs::kompendium_export::save_kapitel_as;
use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct AbendAbschlussState {
    pub open: bool,
    pub entwurf: Option<SitzungsEntwurf>,
    pub seit: Option<String>,
    pub rueckblick_text: String,
    pub steigerung_open: bool,
    pub steigerung_kandidaten: Vec<CharakterSteigerung>,
    pub steigerung_punkte: BTreeMap<String, i64>,
    pub erledigt_steigerung: bool,
    pub erledigt_protokoll: bool,
    pub erledigt_spotlight: bool,
    pub erledigt_geistesblitz: bool,
    pub erledigt_rueckblick: bool,
    pub erledigt_sicherung: bool,
}

impl AbendAbschlussState {
    pub fn open_for(&mut self, db: &KampagneDb) {
        let sessions = db.get_all_sessions().unwrap_or_default();
        let changelog = db.list_changelog(1000).unwrap_or_default();
        let chronik = db.get_all_chronicle().unwrap_or_default();
        let wuerfe = db.list_dice_log(None, 1000).unwrap_or_default();

        let rec_sess: Vec<RecapSitzung> = sessions
            .iter()
            .map(|s| RecapSitzung {
                session_number: s.session_number.unwrap_or(0),
                players_present: s.players_present.clone(),
                created_at: s.created_at.clone(),
            })
            .collect();
        let rec_cl: Vec<RecapChangelogEintrag> = changelog
            .iter()
            .map(|c| RecapChangelogEintrag {
                id: c.id,
                entity_type: c.entity_type.clone().unwrap_or_default(),
                action: c.action.clone().unwrap_or_default(),
                old_value: c.old_value.clone(),
                new_value: c.new_value.clone(),
                source: Some(c.source.clone()),
                timestamp: Some(c.timestamp.clone()),
            })
            .collect();
        let rec_ch: Vec<RecapChronikEintrag> = chronik
            .iter()
            .map(|c| RecapChronikEintrag {
                text: c.text.clone(),
                created_at: c.created_at.clone(),
            })
            .collect();
        let rec_wu: Vec<RecapWurfEintrag> = wuerfe
            .iter()
            .map(|w| RecapWurfEintrag {
                outcome: w.outcome.clone(),
                timestamp: w.timestamp.clone(),
            })
            .collect();

        let loc = get_locale();
        let ui_t = |key: &str, params: &[(&str, &str)]| t_with(key, params, loc);
        let entwurf = abend_entwurf(&rec_sess, &rec_cl, &rec_ch, &rec_wu, &ui_t, None);
        let seit = sessions
            .iter()
            .map(|s| s.created_at.clone())
            .filter(|s| !s.is_empty())
            .max();

        *self = Self {
            open: true,
            entwurf: Some(entwurf),
            seit,
            ..Default::default()
        };
    }

    fn load_steigerung(&mut self, db: &KampagneDb) {
        let chars: Vec<Character> = db
            .get_all_characters()
            .unwrap_or_default()
            .into_iter()
            .filter(|c| c.is_player_character)
            .collect();
        let wuerfe = db.list_dice_log(None, 1000).unwrap_or_default();
        let prot: Vec<WurfProtokoll<'_>> = wuerfe
            .iter()
            .map(|w| WurfProtokoll {
                character_name: &w.character_name,
                skill_name: &w.skill_name,
                outcome: &w.outcome,
                timestamp: &w.timestamp,
            })
            .collect();
        let st_chars: Vec<SteigerungsCharakter<'_>> = chars
            .iter()
            .map(|c| SteigerungsCharakter {
                id: c.id,
                name: &c.name,
                skills: &c.skills,
            })
            .collect();
        self.steigerung_kandidaten =
            steigerungs_kandidaten(&prot, &st_chars, self.seit.as_deref());
        self.steigerung_punkte.clear();
        self.steigerung_open = true;
    }
}

pub fn show_abend_abschluss_dialog(
    ctx: &egui::Context,
    state: &mut AbendAbschlussState,
    mut db: Option<&mut KampagneDb>,
    fm: &CampaignManager,
    active_campaign: &str,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.open {
        return;
    }

    let mut open = state.open;

    egui::Window::new(t("eveningTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(640.0)
        .default_height(560.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let Some(ref mut db_ref) = db else {
                ui.colored_label(colors.danger, "Keine Kampagnendatenbank geöffnet.");
                return;
            };

            let chars: Vec<Character> = db_ref
                .get_all_characters()
                .unwrap_or_default()
                .into_iter()
                .filter(|c| c.is_player_character)
                .collect();

            egui::ScrollArea::vertical()
                .id_salt("abend_abschluss_scroll")
                .max_height(480.0)
                .show(ui, |ui| {
                    // Schritt 1: Steigerung
                    step_box(
                        ui,
                        1,
                        &t("eveningStepAdvance"),
                        state.erledigt_steigerung,
                        colors,
                        |ui| {
                            ui.label(
                                egui::RichText::new(t("eveningAdvanceHint"))
                                    .small()
                                    .color(colors.text_muted),
                            );
                            if ui
                                .add_enabled(
                                    !state.erledigt_protokoll,
                                    egui::Button::new(t("advanceButton")),
                                )
                                .clicked()
                            {
                                state.load_steigerung(db_ref);
                            }
                        },
                    );

                    // Schritt 2: Sitzungsprotokoll
                    step_box(
                        ui,
                        2,
                        &t("eveningStepLog"),
                        state.erledigt_protokoll,
                        colors,
                        |ui| {
                            if let Some(ref mut ent) = state.entwurf {
                                ui.add_enabled(
                                    !state.erledigt_protokoll,
                                    egui::TextEdit::multiline(&mut ent.summary)
                                        .desired_rows(6)
                                        .desired_width(f32::INFINITY),
                                );
                                ui.add_enabled(
                                    !state.erledigt_protokoll,
                                    egui::TextEdit::singleline(&mut ent.cliffhanger)
                                        .hint_text(t("eveningCliffhanger"))
                                        .desired_width(f32::INFINITY),
                                );
                                let lbl = t_params(
                                    "eveningSaveSession",
                                    &[("n", &ent.session_number.to_string())],
                                );
                                if ui
                                    .add_enabled(
                                        !state.erledigt_protokoll,
                                        egui::Button::new(lbl),
                                    )
                                    .clicked()
                                {
                                    let mut data = Map::new();
                                    data.insert(
                                        "session_number".into(),
                                        json!(ent.session_number),
                                    );
                                    data.insert("date".into(), Value::String(ent.date.clone()));
                                    data.insert(
                                        "players_present".into(),
                                        json!(ent.players_present),
                                    );
                                    data.insert(
                                        "summary".into(),
                                        Value::String(ent.summary.clone()),
                                    );
                                    data.insert(
                                        "decisions".into(),
                                        Value::String(ent.decisions.clone()),
                                    );
                                    data.insert(
                                        "cliffhanger".into(),
                                        Value::String(ent.cliffhanger.clone()),
                                    );
                                    data.insert("linked_scene_ids".into(), json!([]));
                                    match db_ref.create_session(&data) {
                                        Ok(_) => {
                                            state.erledigt_protokoll = true;
                                            notify("Sitzungsprotokoll gespeichert.".into(), true);
                                        }
                                        Err(e) => notify(e.to_string(), false),
                                    }
                                }
                            }
                        },
                    );

                    // Schritt 3: Spotlight
                    step_box(
                        ui,
                        3,
                        &t("spotlightTitle"),
                        state.erledigt_spotlight,
                        colors,
                        |ui| {
                            let spot = lese_spotlight(
                                db_ref
                                    .get_meta(SPOTLIGHT_META_KEY)
                                    .ok()
                                    .flatten()
                                    .as_deref(),
                            );
                            let sc: Vec<SpotlightCharakter<'_>> = chars
                                .iter()
                                .map(|c| SpotlightCharakter {
                                    id: c.id,
                                    name: &c.name,
                                })
                                .collect();
                            let eval = auswertung(&spot, &sc);
                            let info = if eval.zeilen.iter().any(|z| z.n > 0) {
                                let parts: Vec<String> = eval
                                    .zeilen
                                    .iter()
                                    .map(|z| format!("{}: {}", z.name, z.n))
                                    .collect();
                                if eval.zu_kurz.is_empty() {
                                    parts.join(" · ")
                                } else {
                                    format!(
                                        "{} — {}",
                                        parts.join(" · "),
                                        t_params(
                                            "spotlightShort",
                                            &[("namen", &eval.zu_kurz.join(", "))]
                                        )
                                    )
                                }
                            } else {
                                t("spotlightNone")
                            };
                            ui.label(
                                egui::RichText::new(info)
                                    .small()
                                    .color(colors.text_muted),
                            );
                            if ui
                                .add_enabled(
                                    !state.erledigt_spotlight,
                                    egui::Button::new(t("spotlightReset")),
                                )
                                .clicked()
                            {
                                let _ = db_ref.set_meta(
                                    SPOTLIGHT_META_KEY,
                                    &schreibe_spotlight(&Default::default()),
                                );
                                state.erledigt_spotlight = true;
                            }
                        },
                    );

                    // Schritt 4: Geistesblitzpunkte erneuern
                    step_box(
                        ui,
                        4,
                        &t("eveningStepGbp"),
                        state.erledigt_geistesblitz,
                        colors,
                        |ui| {
                            ui.label(
                                egui::RichText::new(t("eveningGbpHint"))
                                    .small()
                                    .color(colors.text_muted),
                            );
                            if ui
                                .add_enabled(
                                    !state.erledigt_geistesblitz && !chars.is_empty(),
                                    egui::Button::new(t("eveningGbpReset")),
                                )
                                .clicked()
                            {
                                let mut ok = true;
                                for c in &chars {
                                    let mut patch = Map::new();
                                    patch.insert("geistesblitz_verbraucht".into(), json!({}));
                                    if db_ref.update_character(c.id, &patch).is_err() {
                                        ok = false;
                                    }
                                }
                                if ok {
                                    state.erledigt_geistesblitz = true;
                                    notify("Geistesblitzpunkte erneuert.".into(), true);
                                } else {
                                    notify("Fehler beim Zurücksetzen.".into(), false);
                                }
                            }
                        },
                    );

                    // Schritt 5: Rückblick für die Gruppe
                    step_box(
                        ui,
                        5,
                        &t("recapStep"),
                        state.erledigt_rueckblick,
                        colors,
                        |ui| {
                            ui.label(
                                egui::RichText::new(t("recapStepHint"))
                                    .small()
                                    .color(colors.text_muted),
                            );
                            ui.add(
                                egui::TextEdit::multiline(&mut state.rueckblick_text)
                                    .hint_text(t("recapTextPlaceholder"))
                                    .desired_rows(4)
                                    .desired_width(f32::INFINITY),
                            );
                            ui.horizontal(|ui| {
                                let sum = state
                                    .entwurf
                                    .as_ref()
                                    .map(|e| e.summary.clone())
                                    .unwrap_or_default();
                                if ui
                                    .add_enabled(
                                        !sum.is_empty(),
                                        egui::Button::new(t("recapTakeLog")),
                                    )
                                    .clicked()
                                {
                                    state.rueckblick_text = sum;
                                }
                                if ui.button(t("recapMarkdown")).clicked() {
                                    if export_rueckblick(db_ref, state, &chars, false, notify) {
                                        state.erledigt_rueckblick = true;
                                    }
                                }
                                if ui.button(t("recapPrint")).clicked() {
                                    if export_rueckblick(db_ref, state, &chars, true, notify) {
                                        state.erledigt_rueckblick = true;
                                    }
                                }
                            });
                        },
                    );

                    // Schritt 6: Backup
                    step_box(
                        ui,
                        6,
                        &t("eveningStepBackup"),
                        state.erledigt_sicherung,
                        colors,
                        |ui| {
                            if ui
                                .add_enabled(
                                    !state.erledigt_sicherung,
                                    egui::Button::new(t("backupNow")),
                                )
                                .clicked()
                            {
                                match fm.create_backup(active_campaign, Some(db_ref.conn())) {
                                    Ok(Some(p)) => {
                                        fm.prune_backups(active_campaign, 10);
                                        state.erledigt_sicherung = true;
                                        notify(
                                            t_params(
                                                "backupCreated",
                                                &[("path", &p.display().to_string())],
                                            ),
                                            true,
                                        );
                                    }
                                    Ok(None) => notify("Keine Datenbankdatei vorhanden.".into(), false),
                                    Err(e) => notify(e.to_string(), false),
                                }
                            }
                        },
                    );
                });

            ui.separator();
            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                if ui.button(t("eveningDone")).clicked() {
                    state.open = false;
                }
            });
        });

    if !open {
        state.open = false;
    }

    show_steigerung_modal(ctx, state, db, colors, notify);
}

fn step_box(
    ui: &mut egui::Ui,
    num: usize,
    title: &str,
    done: bool,
    colors: &ThemeColors,
    body: impl FnOnce(&mut egui::Ui),
) {
    let badge = if done { "✓".into() } else { num.to_string() };
    let tint = if done { colors.success } else { colors.accent };
    egui::Frame::new()
        .fill(colors.bg)
        .stroke(egui::Stroke::new(1.0, colors.border_subtle))
        .corner_radius(6)
        .inner_margin(egui::Margin::same(10))
        .show(ui, |ui| {
            ui.set_min_width(ui.available_width());
            ui.label(egui::RichText::new(format!("{badge}. {title}")).strong().color(tint));
            ui.add_space(4.0);
            body(ui);
        });
    ui.add_space(6.0);
}

fn export_rueckblick(
    db: &KampagneDb,
    state: &AbendAbschlussState,
    chars: &[Character],
    html: bool,
    notify: &mut dyn FnMut(String, bool),
) -> bool {
    let hinweise_raw = db.get_all_clues().unwrap_or_default();
    let chronik_raw = db.get_all_chronicle().unwrap_or_default();

    let hinweise: Vec<RueckblickHinweis<'_>> = hinweise_raw
        .iter()
        .map(|h| RueckblickHinweis {
            title: &h.title,
            text: &h.text,
            revealed: h.revealed,
            revealed_at: h.revealed_at.as_deref().unwrap_or(""),
        })
        .collect();
    let chronik: Vec<RueckblickChronik<'_>> = chronik_raw
        .iter()
        .map(|c| RueckblickChronik {
            text: &c.text,
            world_minutes: c.world_minutes,
            created_at: &c.created_at,
        })
        .collect();
    let z_chars: Vec<ZielCharakter<'_>> = chars
        .iter()
        .map(|c| ZielCharakter {
            name: &c.name,
            is_player_character: true,
            ziele: &c.ziele,
        })
        .collect();
    let cliff = state
        .entwurf
        .as_ref()
        .map(|e| e.cliffhanger.as_str())
        .unwrap_or("");
    let daten = RueckblickDaten {
        text: &state.rueckblick_text,
        cliffhanger: cliff,
        hinweise: &hinweise,
        chronik: &chronik,
        charaktere: &z_chars,
        seit: state.seit.as_deref(),
    };
    let loc = get_locale();
    let ui_t = |key: &str, params: &[(&str, &str)]| t_with(key, params, loc);
    let kapitel = baue_rueckblick(&daten, &ui_t);
    let n_str = state
        .entwurf
        .as_ref()
        .map(|e| e.session_number.to_string())
        .unwrap_or_default();
    let titel = t_params("recapTitle", &[("n", &n_str)]);
    let stand = state
        .entwurf
        .as_ref()
        .map(|e| e.date.clone())
        .unwrap_or_else(heute_lokal);

    match save_kapitel_as(&titel, &stand, &kapitel, html) {
        Ok(Some(path)) => {
            notify(format!("Rückblick gespeichert: {path}"), true);
            true
        }
        Ok(None) => false,
        Err(e) => {
            notify(e, false);
            false
        }
    }
}

fn show_steigerung_modal(
    ctx: &egui::Context,
    state: &mut AbendAbschlussState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.steigerung_open {
        return;
    }
    let mut open = state.steigerung_open;
    let mut apply = false;

    egui::Window::new(t("advanceTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(580.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.label(
                egui::RichText::new(t_params(
                    "advanceRule",
                    &[("max", &MAX_SKILL.to_string())],
                ))
                .small()
                .color(colors.text_muted),
            );
            ui.separator();
            if state.steigerung_kandidaten.is_empty() {
                ui.label(
                    egui::RichText::new(t("advanceEmpty")).color(colors.text_muted),
                );
            } else {
                egui::ScrollArea::vertical()
                    .id_salt("steigerung_scroll")
                    .max_height(320.0)
                    .show(ui, |ui| {
                        for k in &state.steigerung_kandidaten {
                            ui.label(egui::RichText::new(&k.name).strong().color(colors.accent));
                            egui::Grid::new(("st_grid", k.id))
                                .num_columns(6)
                                .striped(true)
                                .show(ui, |ui| {
                                    ui.label(t("advanceSkill"));
                                    ui.label(t("advanceValue"));
                                    ui.label(t("advanceChecks"));
                                    ui.label(t("advanceSuccesses"));
                                    ui.label(t("advanceCrits"));
                                    ui.label(t("advancePoints"));
                                    ui.end_row();
                                    for s in &k.skills {
                                        ui.label(&s.skill);
                                        ui.label(
                                            s.wert
                                                .map(|w| w.to_string())
                                                .unwrap_or_else(|| "—".into()),
                                        );
                                        ui.label(s.proben.to_string());
                                        ui.label(s.erfolge.to_string());
                                        let crit_txt = format!(
                                            "{}{}",
                                            if s.kritisch > 0 {
                                                format!("★ {}", s.kritisch)
                                            } else {
                                                String::new()
                                            },
                                            if s.patzer > 0 {
                                                format!(" ✗ {}", s.patzer)
                                            } else {
                                                String::new()
                                            }
                                        );
                                        ui.label(crit_txt);
                                        if s.wert.is_some() {
                                            let key = format!("{}|{}", k.id, s.skill);
                                            let val = state.steigerung_punkte.entry(key).or_insert(0);
                                            ui.add(egui::DragValue::new(val).range(0..=50));
                                        } else {
                                            ui.label("—");
                                        }
                                        ui.end_row();
                                    }
                                });
                            ui.add_space(6.0);
                        }
                    });
            }
            ui.separator();
            ui.horizontal(|ui| {
                if ui.button(t("save")).clicked() {
                    apply = true;
                }
                if ui.button(t("close")).clicked() {
                    state.steigerung_open = false;
                }
            });
        });

    if !open {
        state.steigerung_open = false;
    }

    if apply {
        if let Some(db_ref) = db {
            let frisch = db_ref.get_all_characters().unwrap_or_default();
            let mut count = 0usize;
            for k in &state.steigerung_kandidaten {
                let Some(ch) = frisch.iter().find(|c| c.id == k.id) else {
                    continue;
                };
                let mut skills = ch.skills.clone();
                let mut changed = false;
                for s in &k.skills {
                    let p = state
                        .steigerung_punkte
                        .get(&format!("{}|{}", k.id, s.skill))
                        .copied()
                        .unwrap_or(0);
                    if p > 0 && s.wert.is_some() {
                        skills = steigere_skill(&skills, &s.skill, p);
                        changed = true;
                        count += 1;
                    }
                }
                if changed {
                    let mut patch = Map::new();
                    patch.insert("skills".into(), json!(skills));
                    let _ = db_ref.update_character(ch.id, &patch);
                }
            }
            state.erledigt_steigerung = true;
            state.steigerung_open = false;
            notify(
                t_params("advanceDone", &[("n", &count.to_string())]),
                true,
            );
        }
    }
}
