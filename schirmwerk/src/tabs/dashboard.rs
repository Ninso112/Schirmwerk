//! Dashboard-Tab: Letzte Sitzung (+ KI-"Was bisher geschah"), Aktive Quests,
//! Offene Plot-Hooks, Nächste Szene, Fraktionen & Ansehen, Spotlight, Sicherheit
//! (Lines & Veils + X-Karte) und Spielwelt-Kalender mit Fristen-Überwachung.

use eframe::egui;

use schirmwerk_core::ansehen::{ansehen_key, klemme_ansehen};
use schirmwerk_core::constants::{QUEST_STATUS_ACTIVE, SCENE_STATUS_ACTIVE, SCENE_STATUS_PLANNED};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::i18n::{get_locale, t, t_params, t_with};
use schirmwerk_core::kalender::{
    beschreibe_zeit, lese_kalender, naechste_frist, naechster_morgen, schreibe_kalender,
    setze_zeit, verstrichene_fristen, vorstellen, zeit_text, Kalender, QuestFrist,
    KALENDER_META_KEY,
};
use schirmwerk_core::sicherheit::{lese_sicherheit, schreibe_sicherheit, SICHERHEIT_META_KEY};
use schirmwerk_core::spotlight::{
    auswertung, lese_spotlight, schreibe_spotlight, zaehle, SpotlightCharakter, SPOTLIGHT_META_KEY,
};
use schirmwerk_core::zeit::jetzt_iso_utc;
use schirmwerk_core::ziele::{stagnierende_ziele, ZielCharakter};

use crate::dialogs::search::SprungZiel;
use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct DashboardTabState {
    pub safety_campaign: String,
    pub lines_draft: String,
    pub veils_draft: String,
    pub kalender_campaign: String,
    pub wetter_draft: String,
    pub zeit_eingabe: String,
    pub edit_zeit_open: bool,
}

#[derive(Default)]
pub struct DashboardActions {
    pub jump: Option<SprungZiel>,
    pub ask_ai: Option<String>,
    pub open_evening_close: bool,
}

fn recap_prompt(last_session_num: Option<i64>) -> String {
    let n = last_session_num
        .map(|s| s.to_string())
        .unwrap_or_else(|| "?".into());
    format!(
        "Fasse die wichtigsten Ereignisse bis einschließlich Sitzung {n} als kurzes \"Was bisher geschah\" für die Spielenden zusammen (ohne SL-Geheimnisse oder der Gruppe unbekannte NSCs zu verraten)."
    )
}

pub fn show_dashboard_tab(
    ui: &mut egui::Ui,
    state: &mut DashboardTabState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) -> DashboardActions {
    let mut actions = DashboardActions::default();

    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return actions;
    };

    ui.horizontal(|ui| {
        ui.label(
            egui::RichText::new(t_params("headerCampaignTitle", &[("name", db.name())]))
                .color(colors.text_muted),
        );
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.button(t("eveningTitle")).clicked() {
                actions.open_evening_close = true;
            }
        });
    });
    ui.add_space(6.0);

    // Entwürfe mit aktiver Kampagne synchronisieren
    let camp_name = db.name().to_string();
    let mut sicherheit = lese_sicherheit(
        db.get_meta(SICHERHEIT_META_KEY).ok().flatten().as_deref(),
    );
    if state.safety_campaign != camp_name {
        state.safety_campaign = camp_name.clone();
        state.lines_draft = sicherheit.lines.clone();
        state.veils_draft = sicherheit.veils.clone();
    }

    let mut kalender = lese_kalender(db.get_meta(KALENDER_META_KEY).ok().flatten().as_deref());
    if state.kalender_campaign != camp_name {
        state.kalender_campaign = camp_name.clone();
        state.wetter_draft = kalender.wetter.clone();
    }

    let sessions = db.get_all_sessions().unwrap_or_default();
    let quests = db.get_all_quests().unwrap_or_default();
    let hooks = db.get_all_plot_hooks(Some(false)).unwrap_or_default();
    let scenes = db.get_all_story_scenes().unwrap_or_default();
    let factions = db.get_all_factions().unwrap_or_default();
    let characters = db.get_all_characters().unwrap_or_default();

    let last_session = sessions.first();
    let active_quests: Vec<_> = quests
        .iter()
        .filter(|q| q.status == QUEST_STATUS_ACTIVE)
        .take(5)
        .collect();
    let next_scene = scenes
        .iter()
        .find(|s| s.status == SCENE_STATUS_ACTIVE)
        .or_else(|| scenes.iter().find(|s| s.status == SCENE_STATUS_PLANNED));

    let loc = get_locale();
    let ui_t = |key: &str, params: &[(&str, &str)]| t_with(key, params, loc);

    egui::ScrollArea::vertical()
        .id_salt("dashboard_main_scroll")
        .show(ui, |ui| {
            let avail_w = ui.available_width();
            let cols = if avail_w >= 880.0 {
                3
            } else if avail_w >= 520.0 {
                2
            } else {
                1
            };
            let card_w = ((avail_w - (cols as f32 - 1.0) * 12.0) / cols as f32).max(240.0);

            egui::Grid::new("dashboard_cards_grid")
                .num_columns(cols)
                .spacing([12.0, 12.0])
                .show(ui, |ui| {
                    let mut cell = 0usize;
                    let mut step_row = |ui: &mut egui::Ui| {
                        cell += 1;
                        if cell.is_multiple_of(cols) {
                            ui.end_row();
                        }
                    };
                    // 1. Letzte Sitzung
                    card_frame(ui, card_w, colors, &t("dashboardLastSession"), |ui| {
                        if let Some(s) = last_session {
                            let snum = s
                                .session_number
                                .map(|n| n.to_string())
                                .unwrap_or_else(|| "?".into());
                            ui.label(
                                egui::RichText::new(format!(
                                    "{} · {}",
                                    t_params("sessionTitle", &[("n", &snum)]),
                                    s.date.as_deref().unwrap_or("?")
                                ))
                                .small()
                                .color(colors.text_muted),
                            );
                            if !s.summary.trim().is_empty() {
                                let preview: String = s.summary.chars().take(180).collect();
                                let dots = if s.summary.chars().count() > 180 { "…" } else { "" };
                                ui.label(format!("{preview}{dots}"));
                            }
                            if !s.cliffhanger.trim().is_empty() {
                                ui.label(
                                    egui::RichText::new(format!(
                                        "{} {}",
                                        t("cliffhangerLabel"),
                                        s.cliffhanger
                                    ))
                                    .color(colors.accent),
                                );
                            }
                            ui.add_space(4.0);
                            if ui
                                .small_button(t("recapPlayers"))
                                .on_hover_text(t("recapPlayersTitle"))
                                .clicked()
                            {
                                actions.ask_ai = Some(recap_prompt(s.session_number));
                            }
                        } else {
                            ui.label(
                                egui::RichText::new(t("noSessionsYet")).color(colors.text_muted),
                            );
                        }
                    });
                    step_row(ui);

                    // 2. Aktive Quests
                    card_frame(ui, card_w, colors, &t("dashboardActiveQuests"), |ui| {
                        if active_quests.is_empty() {
                            ui.label(
                                egui::RichText::new(t("dashboardNoQuests")).color(colors.text_muted),
                            );
                        } else {
                            for q in &active_quests {
                                ui.horizontal(|ui| {
                                    ui.label(
                                        egui::RichText::new(format!("[{}]", q.priority))
                                            .small()
                                            .color(colors.accent),
                                    );
                                    if ui.link(&q.title).clicked() {
                                        actions.jump = Some(SprungZiel {
                                            entity_type: "quests".into(),
                                            id: q.id,
                                        });
                                    }
                                });
                            }
                        }
                    });
                    step_row(ui);

                    // 3. Offene Plot-Hooks
                    card_frame(ui, card_w, colors, &t("dashboardOpenHooks"), |ui| {
                        if hooks.is_empty() {
                            ui.label(
                                egui::RichText::new(t("dashboardNoHooks")).color(colors.text_muted),
                            );
                        } else {
                            for h in hooks.iter().take(5) {
                                if ui.link(format!("• {}", h.description)).clicked() {
                                    actions.jump = Some(SprungZiel {
                                        entity_type: "plot_hooks".into(),
                                        id: h.id,
                                    });
                                }
                            }
                        }
                    });
                    step_row(ui);

                    // 4. Nächste / Aktive Szene
                    card_frame(ui, card_w, colors, &t("dashboardNextScene"), |ui| {
                        if let Some(sc) = next_scene {
                            ui.label(
                                egui::RichText::new(format!(
                                    "{} · {}",
                                    t_params(
                                        "actChapter",
                                        &[
                                            ("act", &sc.act.to_string()),
                                            ("chapter", &sc.chapter.to_string())
                                        ]
                                    ),
                                    sc.status
                                ))
                                .small()
                                .color(colors.text_muted),
                            );
                            if ui.link(egui::RichText::new(&sc.title).strong()).clicked() {
                                actions.jump = Some(SprungZiel {
                                    entity_type: "story_scenes".into(),
                                    id: sc.id,
                                });
                            }
                            if !sc.description.trim().is_empty() {
                                let preview: String = sc.description.chars().take(150).collect();
                                let dots = if sc.description.chars().count() > 150 { "…" } else { "" };
                                ui.label(format!("{preview}{dots}"));
                            }
                        } else {
                            ui.label(
                                egui::RichText::new(t("noNextScene")).color(colors.text_muted),
                            );
                        }
                    });
                    step_row(ui);

                    // 5. Fraktionen & Ansehen
                    card_frame(ui, card_w, colors, &t("reputationTitle"), |ui| {
                        if factions.is_empty() {
                            ui.label(
                                egui::RichText::new(t("noFactions")).color(colors.text_muted),
                            );
                        } else {
                            for f in &factions {
                                let rep = klemme_ansehen(f.reputation);
                                let sign = if rep > 0 { "+" } else { "" };
                                let rep_col = if rep <= -2 {
                                    colors.danger
                                } else if rep >= 2 {
                                    colors.success
                                } else {
                                    colors.text
                                };
                                ui.horizontal(|ui| {
                                    if ui.link(&f.name).clicked() {
                                        actions.jump = Some(SprungZiel {
                                            entity_type: "factions".into(),
                                            id: f.id,
                                        });
                                    }
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            ui.label(
                                                egui::RichText::new(format!(
                                                    "{sign}{rep} ({})",
                                                    t(&ansehen_key(rep))
                                                ))
                                                .small()
                                                .color(rep_col),
                                            );
                                        },
                                    );
                                });
                            }
                        }
                    });
                    step_row(ui);

                    // 6. Spotlight-Zähler
                    let pcs: Vec<_> = characters
                        .iter()
                        .filter(|c| c.is_player_character)
                        .collect();
                    card_frame(ui, card_w, colors, &t("spotlightTitle"), |ui| {
                        if pcs.is_empty() {
                            ui.label(
                                egui::RichText::new(t("spotlightNone")).color(colors.text_muted),
                            );
                        } else {
                            let mut spot = lese_spotlight(
                                db.get_meta(SPOTLIGHT_META_KEY).ok().flatten().as_deref(),
                            );
                            let spot_chars: Vec<SpotlightCharakter<'_>> = pcs
                                .iter()
                                .map(|c| SpotlightCharakter {
                                    id: c.id,
                                    name: &c.name,
                                })
                                .collect();
                            let eval = auswertung(&spot, &spot_chars);

                            ui.label(
                                egui::RichText::new(t("spotlightHint"))
                                    .small()
                                    .color(colors.text_muted),
                            );
                            for z in &eval.zeilen {
                                ui.horizontal(|ui| {
                                    if ui
                                        .small_button(format!("{} ({})", z.name, z.n))
                                        .on_hover_text(t_params(
                                            "spotlightCount",
                                            &[("name", &z.name)],
                                        ))
                                        .clicked()
                                    {
                                        spot = zaehle(&spot, z.id, &jetzt_iso_utc());
                                        let _ = db.set_meta(
                                            SPOTLIGHT_META_KEY,
                                            &schreibe_spotlight(&spot),
                                        );
                                    }
                                    if z.n > 0 {
                                        let bar = egui::ProgressBar::new(z.anteil as f32)
                                            .desired_width(80.0);
                                        ui.add(bar);
                                    }
                                });
                            }

                            let sess_dates: Vec<&str> =
                                sessions.iter().map(|s| s.created_at.as_str()).collect();
                            let z_chars: Vec<ZielCharakter<'_>> = pcs
                                .iter()
                                .map(|c| ZielCharakter {
                                    name: &c.name,
                                    is_player_character: true,
                                    ziele: &c.ziele,
                                })
                                .collect();
                            for st in stagnierende_ziele(&z_chars, &sess_dates, 3) {
                                ui.colored_label(
                                    colors.accent,
                                    t_params(
                                        "goalStale",
                                        &[
                                            ("name", &st.name),
                                            ("ziel", &st.ziel.text),
                                            ("n", &st.abende.to_string()),
                                        ],
                                    ),
                                );
                            }

                            ui.horizontal(|ui| {
                                let fazit = if eval.zu_kurz.is_empty() {
                                    t("spotlightNone")
                                } else {
                                    t_params(
                                        "spotlightShort",
                                        &[("namen", &eval.zu_kurz.join(", "))],
                                    )
                                };
                                ui.label(egui::RichText::new(fazit).small().color(colors.text_muted));
                                if ui.small_button(t("spotlightReset")).clicked() {
                                    let _ = db.set_meta(
                                        SPOTLIGHT_META_KEY,
                                        &schreibe_spotlight(&Default::default()),
                                    );
                                }
                            });
                        }
                    });
                    step_row(ui);

                    // 7. Sicherheits-Tools (Lines & Veils + X-Karte)
                    card_frame(ui, card_w, colors, &t("safetyTitle"), |ui| {
                        ui.label(
                            egui::RichText::new(t("safetyHint"))
                                .small()
                                .color(colors.text_muted),
                        );
                        ui.label(egui::RichText::new(t("safetyLines")).small());
                        let r_lines = ui.add(
                            egui::TextEdit::multiline(&mut state.lines_draft)
                                .hint_text(t("safetyLinesPlaceholder"))
                                .desired_rows(2)
                                .desired_width(f32::INFINITY),
                        );
                        if r_lines.lost_focus() && state.lines_draft != sicherheit.lines {
                            sicherheit.lines = state.lines_draft.clone();
                            let _ = db.set_meta(
                                SICHERHEIT_META_KEY,
                                &schreibe_sicherheit(&sicherheit),
                            );
                        }

                        ui.label(egui::RichText::new(t("safetyVeils")).small());
                        let r_veils = ui.add(
                            egui::TextEdit::multiline(&mut state.veils_draft)
                                .hint_text(t("safetyVeilsPlaceholder"))
                                .desired_rows(2)
                                .desired_width(f32::INFINITY),
                        );
                        if r_veils.lost_focus() && state.veils_draft != sicherheit.veils {
                            sicherheit.veils = state.veils_draft.clone();
                            let _ = db.set_meta(
                                SICHERHEIT_META_KEY,
                                &schreibe_sicherheit(&sicherheit),
                            );
                        }

                        ui.add_space(4.0);
                        let x_lbl = if sicherheit.x_karte {
                            t("safetyXClear")
                        } else {
                            t("safetyXShow")
                        };
                        let x_btn = egui::Button::new(
                            egui::RichText::new(x_lbl).color(if sicherheit.x_karte {
                                colors.danger
                            } else {
                                colors.text
                            }),
                        );
                        if ui
                            .add(x_btn)
                            .on_hover_text(t("safetyXTitle"))
                            .clicked()
                        {
                            sicherheit.x_karte = !sicherheit.x_karte;
                            let _ = db.set_meta(
                                SICHERHEIT_META_KEY,
                                &schreibe_sicherheit(&sicherheit),
                            );
                            notify(
                                if sicherheit.x_karte {
                                    "X-Karte ausgelöst — Pause im Spielerfenster.".into()
                                } else {
                                    "X-Karte zurückgesetzt.".into()
                                },
                                true,
                            );
                        }
                    });

                    // 8. Spielwelt-Kalender
                    card_frame(ui, card_w, colors, &t("kalTitle"), |ui| {
                        let mut changed = false;
                        if ui
                            .checkbox(&mut kalender.enabled, t("kalEnable"))
                            .changed()
                        {
                            changed = true;
                        }
                        if kalender.enabled {
                            ui.label(
                                egui::RichText::new(beschreibe_zeit(&kalender, &ui_t))
                                    .strong()
                                    .color(colors.accent),
                            );
                            ui.horizontal(|ui| {
                                ui.label(egui::RichText::new(t("kalWeather")).small());
                                let r_w = ui.add(
                                    egui::TextEdit::singleline(&mut state.wetter_draft)
                                        .hint_text(t("kalWeatherPlaceholder"))
                                        .desired_width(140.0),
                                );
                                if r_w.lost_focus() && state.wetter_draft != kalender.wetter {
                                    kalender.wetter = state.wetter_draft.clone();
                                    changed = true;
                                }
                            });
                            ui.horizontal_wrapped(|ui| {
                                for (lbl, delta) in
                                    [("+15m", 15i64), ("+1h", 60), ("+4h", 240)]
                                {
                                    if ui.small_button(lbl).clicked() {
                                        kalender = vorstellen(&kalender, delta);
                                        changed = true;
                                    }
                                }
                                if ui.small_button(t("kalNextMorning")).clicked() {
                                    kalender = naechster_morgen(&kalender);
                                    changed = true;
                                }
                                if ui.small_button(t("kalSet")).clicked() {
                                    state.edit_zeit_open = !state.edit_zeit_open;
                                    state.zeit_eingabe = String::new();
                                }
                            });

                            if state.edit_zeit_open {
                                ui.horizontal(|ui| {
                                    ui.add(
                                        egui::TextEdit::singleline(&mut state.zeit_eingabe)
                                            .hint_text(t("uiCalendarSetPlaceholder"))
                                            .desired_width(150.0),
                                    );
                                    if ui.small_button(t("ok")).clicked() {
                                        if let Some(neu) =
                                            setze_zeit(&kalender, &state.zeit_eingabe)
                                        {
                                            kalender = neu;
                                            changed = true;
                                            state.edit_zeit_open = false;
                                        } else {
                                            notify("Zeitformat ungültig.".into(), false);
                                        }
                                    }
                                });
                            }

                            // Fristen prüfen
                            let frist_inputs: Vec<QuestFrist<'_>> = quests
                                .iter()
                                .filter(|q| q.deadline_minutes.is_some())
                                .map(|q| QuestFrist {
                                    id: q.id,
                                    title: &q.title,
                                    status: &q.status,
                                    deadline_minutes: q.deadline_minutes,
                                })
                                .collect();
                            for v in verstrichene_fristen(&frist_inputs, 0, kalender.minuten) {
                                ui.colored_label(
                                    colors.danger,
                                    format!(
                                        "! {}: {} ({})",
                                        t("deadlineTitle"),
                                        v.title,
                                        zeit_text(v.deadline_minutes.unwrap_or(0), &ui_t)
                                    ),
                                );
                            }
                            if let Some(nxt) = naechste_frist(&frist_inputs, kalender.minuten) {
                                let d = nxt.deadline_minutes.unwrap_or(0);
                                let std_rem = ((d - kalender.minuten).max(0) as f64 / 60.0).ceil() as i64;
                                ui.label(
                                    egui::RichText::new(format!(
                                        "• {}",
                                        t_params(
                                            "deadlineNext",
                                            &[
                                                ("titel", nxt.title),
                                                ("zeit", &zeit_text(d, &ui_t)),
                                                ("stunden", &std_rem.to_string()),
                                            ],
                                        )
                                    ))
                                    .small()
                                    .color(colors.text_muted),
                                );
                            }
                        } else {
                            let _ = &Kalender::default();
                        }
                        if changed {
                            let _ =
                                db.set_meta(KALENDER_META_KEY, &schreibe_kalender(&kalender));
                        }
                    });
                });
        });

    actions
}

fn card_frame(
    ui: &mut egui::Ui,
    width: f32,
    colors: &ThemeColors,
    title: &str,
    add_contents: impl FnOnce(&mut egui::Ui),
) {
    egui::Frame::new()
        .fill(colors.bg_elevated)
        .stroke(egui::Stroke::new(1.0, colors.border_subtle))
        .corner_radius(8)
        .inner_margin(egui::Margin::same(12))
        .show(ui, |ui| {
            ui.vertical(|ui| {
                ui.set_width((width - 24.0).max(200.0));
                ui.label(egui::RichText::new(title).strong().color(colors.accent));
                ui.separator();
                add_contents(ui);
            });
        });
}
