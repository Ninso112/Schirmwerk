//! Würfel-Tab: Sofortwürfe (W100, W10), Proben mit kritischen Bereichen & Patzerfolge,
//! Formelwürfel, Gruppenprobe, Zufallstabellen, Namensgenerator und Würfel-Log.

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::db::models::{Character, DiceLogEntry, RandomTable};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::dice::{
    alle_skill_namen, evaluate_w100_detailed, gruppenprobe, kritische_bereiche, roll_die,
    roll_formula, GruppenprobeCharakter, GruppenprobeErgebnis, ProbeKind, RollResult,
    W100Evaluation,
};
use schirmwerk_core::i18n::{enum_key, t, t_params};
use schirmwerk_core::namen::{erzeuge_name, KULTUREN};
use schirmwerk_core::patzer::{patzer_folge, PatzerTabelle};
use schirmwerk_core::random_tables::{eintraege_aus_text, tabellen_log_eintrag, wuerfle_tabelle};

use crate::theme::ThemeColors;

#[derive(Debug)]
pub struct DiceTabState {
    pub skill_value: i64,
    pub begabung: bool,
    pub last_roll: Option<(u32, u32)>, // (sides, value)
    pub last_eval: Option<W100Evaluation>,
    pub last_patzer: Option<String>,
    pub formula_input: String,
    pub formula_result: Option<RollResult>,
    pub formula_error: Option<String>,

    // Gruppenprobe
    pub group_skill: String,
    pub group_results: Vec<GruppenprobeErgebnis>,

    // Zufallstabellen
    pub selected_table_id: Option<i64>,
    pub table_roll_result: Option<(String, String)>, // (table_name, entry)
    pub editing_table: Option<TableEditorState>,

    // Namensgenerator
    pub kultur_idx: usize,
    pub generated_names: Vec<String>,

    // Würfel-Log Filter
    pub log_filter_char: String,
}

#[derive(Debug, Default)]
pub struct TableEditorState {
    pub id: Option<i64>,
    pub name: String,
    pub entries_text: String,
}

impl Default for DiceTabState {
    fn default() -> Self {
        Self {
            skill_value: 50,
            begabung: false,
            last_roll: None,
            last_eval: None,
            last_patzer: None,
            formula_input: String::new(),
            formula_result: None,
            formula_error: None,
            group_skill: String::new(),
            group_results: Vec::new(),
            selected_table_id: None,
            table_roll_result: None,
            editing_table: None,
            kultur_idx: 0,
            generated_names: Vec::new(),
            log_filter_char: String::new(),
        }
    }
}

pub fn show_dice_tab(
    ui: &mut egui::Ui,
    state: &mut DiceTabState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    ui.label(egui::RichText::new(t("diceSubtitle")).color(colors.text_muted));
    ui.add_space(8.0);

    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    let characters: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let tables: Vec<RandomTable> = db.get_all_random_tables().unwrap_or_default();
    let dice_log: Vec<DiceLogEntry> = db
        .list_dice_log(
            (!state.log_filter_char.trim().is_empty()).then_some(state.log_filter_char.trim()),
            30,
        )
        .unwrap_or_default();

    egui::ScrollArea::vertical()
        .id_salt("dice_tab_scroll")
        .show(ui, |ui| {
            // Erste Zeile: Sofortwurf + Probe + Ergebnis
            ui.columns(3, |cols| {
                // Karte 1: Sofortwurf
                card_frame(colors).show(&mut cols[0], |ui| {
                    ui.label(egui::RichText::new(t("diceInstantTitle")).strong());
                    ui.add_space(6.0);
                    ui.horizontal(|ui| {
                        if ui.button("  W100  ").clicked()
                            && let Ok(val) = roll_die(100) {
                                let clamped = state.skill_value.clamp(1, 100);
                                let eval = evaluate_w100_detailed(val as i64, clamped, state.begabung);
                                state.last_patzer = if eval.kind == ProbeKind::CriticalFailure {
                                    let refs: Vec<PatzerTabelle<'_>> = tables
                                        .iter()
                                        .map(|tb| PatzerTabelle {
                                            name: &tb.name,
                                            entries: &tb.entries,
                                        })
                                        .collect();
                                    Some(patzer_folge(None, &refs))
                                } else {
                                    None
                                };
                                let _ = db.append_dice_log(
                                    "",
                                    "",
                                    Some(clamped),
                                    val as i64,
                                    "W100",
                                    eval.kind.log_text(),
                                    false,
                                );
                                state.last_roll = Some((100, val));
                                state.last_eval = Some(eval);
                            }
                        if ui.button("  W10  ").clicked()
                            && let Ok(val) = roll_die(10) {
                                state.last_roll = Some((10, val));
                                state.last_eval = None;
                                state.last_patzer = None;
                                let _ = db.append_dice_log(
                                    "",
                                    "",
                                    None,
                                    val as i64,
                                    "W10",
                                    &format!("W10: {val}"),
                                    false,
                                );
                            }
                    });
                });

                // Karte 2: Proben-Wert
                card_frame(colors).show(&mut cols[1], |ui| {
                    ui.label(egui::RichText::new(t("diceProbeTitle")).strong());
                    ui.label(egui::RichText::new(t("diceProbeSubtitle")).small().color(colors.text_muted));
                    ui.add_space(4.0);
                    ui.horizontal(|ui| {
                        ui.label(t("diceSkillValue"));
                        ui.add(egui::DragValue::new(&mut state.skill_value).range(1..=100));
                    });
                    ui.checkbox(&mut state.begabung, t("diceBegabung"));
                    let clamped = state.skill_value.clamp(1, 100);
                    let ber = kritische_bereiche(clamped, state.begabung);
                    let hint = if state.begabung {
                        t_params("diceHintBegabung", &[("misserfolg", &ber.misserfolg_ab.to_string())])
                    } else {
                        t_params(
                            "diceHint",
                            &[
                                ("erfolg", &ber.erfolg_bis.to_string()),
                                ("misserfolg", &ber.misserfolg_ab.to_string()),
                            ],
                        )
                    };
                    ui.label(egui::RichText::new(hint).small().color(colors.text_muted));
                });

                // Karte 3: Ergebnis
                card_frame(colors).show(&mut cols[2], |ui| {
                    ui.label(egui::RichText::new(t("diceResultTitle")).strong());
                    ui.add_space(4.0);
                    if let Some((sides, val)) = state.last_roll {
                        let color = match state.last_eval.as_ref().map(|e| e.kind) {
                            Some(ProbeKind::CriticalSuccess) | Some(ProbeKind::Success) => colors.success,
                            Some(ProbeKind::CriticalFailure) | Some(ProbeKind::Failure) => colors.danger,
                            None => colors.accent,
                        };
                        ui.label(
                            egui::RichText::new(format!("{val}"))
                                .size(34.0)
                                .strong()
                                .color(color),
                        );
                        ui.label(egui::RichText::new(format!("W{sides}")).small().color(colors.text_muted));
                        if let Some(ref ev) = state.last_eval {
                            ui.label(egui::RichText::new(ev.label).strong().color(color));
                            ui.label(egui::RichText::new(&ev.detail).small().color(colors.text_muted));
                        }
                        if let Some(ref folge) = state.last_patzer {
                            ui.colored_label(
                                colors.danger,
                                t_params("fumbleConsequence", &[("folge", folge)]),
                            );
                        }
                    } else {
                        ui.label(egui::RichText::new("—").size(30.0).color(colors.text_muted));
                        ui.label(egui::RichText::new(t("diceUseW100")).small().color(colors.text_muted));
                    }
                });
            });

            ui.add_space(10.0);

            // Zweite Zeile: Formelwürfel + Gruppenprobe
            ui.columns(2, |cols| {
                // Formelwürfel
                card_frame(colors).show(&mut cols[0], |ui| {
                    ui.label(egui::RichText::new(t("diceFormulaTitle")).strong());
                    ui.label(egui::RichText::new(t("diceFormulaSubtitle")).small().color(colors.text_muted));
                    ui.add_space(4.0);
                    let mut trigger = false;
                    ui.horizontal(|ui| {
                        let resp = ui.add(
                            egui::TextEdit::singleline(&mut state.formula_input)
                                .hint_text("3W6+5")
                                .desired_width(180.0),
                        );
                        if resp.lost_focus() && ui.input(|i| i.key_pressed(egui::Key::Enter)) {
                            trigger = true;
                        }
                        if ui.button(t("diceRollButton")).clicked() {
                            trigger = true;
                        }
                    });
                    if trigger && !state.formula_input.trim().is_empty() {
                        match roll_formula(state.formula_input.trim()) {
                            Ok(res) => {
                                let _ = db.append_dice_log(
                                    "",
                                    "",
                                    None,
                                    res.total,
                                    &res.formula,
                                    &format!("Summe {}", res.total),
                                    true,
                                );
                                state.formula_error = None;
                                state.formula_result = Some(res);
                            }
                            Err(_) => {
                                state.formula_error = Some(t("diceFormulaInvalid"));
                                state.formula_result = None;
                            }
                        }
                    }
                    if let Some(ref err) = state.formula_error {
                        ui.colored_label(colors.danger, err);
                    }
                    if let Some(ref res) = state.formula_result {
                        let parts: Vec<String> = res
                            .results
                            .iter()
                            .map(|r| format!("W{}={}", r.sides, r.roll))
                            .collect();
                        let mod_txt = if res.modifier > 0 {
                            format!(" +{}", res.modifier)
                        } else if res.modifier < 0 {
                            format!(" {}", res.modifier)
                        } else {
                            String::new()
                        };
                        ui.label(
                            egui::RichText::new(format!("{} {mod_txt} = {}", parts.join(" + "), res.total))
                                .strong()
                                .color(colors.accent),
                        );
                    }
                });

                // Gruppenprobe
                card_frame(colors).show(&mut cols[1], |ui| {
                    ui.label(egui::RichText::new(t("groupCheckTitle")).strong());
                    ui.label(egui::RichText::new(t("groupCheckSubtitle")).small().color(colors.text_muted));
                    ui.add_space(4.0);

                    let bekannte_skills = alle_skill_namen(characters.iter().map(|c| &c.skills));
                    ui.horizontal_wrapped(|ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut state.group_skill)
                                .hint_text(t("groupCheckPlaceholder"))
                                .desired_width(140.0),
                        );
                        egui::ComboBox::from_id_salt("group_skill_pick")
                            .selected_text(t("diceSuggestion"))
                            .width(105.0)
                            .show_ui(ui, |ui| {
                                for beg in ["Handeln", "Wissen", "Soziales"] {
                                    if ui
                                        .selectable_label(state.group_skill == beg, t(enum_key(beg)))
                                        .clicked()
                                    {
                                        state.group_skill = beg.to_string();
                                    }
                                }
                                ui.separator();
                                for sk in &bekannte_skills {
                                    if ui.selectable_label(state.group_skill == *sk, sk).clicked() {
                                        state.group_skill = sk.clone();
                                    }
                                }
                            });
                        let can_roll = !state.group_skill.trim().is_empty() && !characters.is_empty();
                        if ui
                            .add_enabled(can_roll, egui::Button::new(t("groupCheckRoll")))
                            .clicked()
                        {
                            let gp_chars: Vec<GruppenprobeCharakter<'_>> = characters
                                .iter()
                                .filter(|c| c.is_player_character)
                                .map(|c| GruppenprobeCharakter {
                                    id: c.id,
                                    name: &c.name,
                                    skills: &c.skills,
                                    begabungen: &c.begabungen,
                                })
                                .collect();
                            let ergebnisse = gruppenprobe(&gp_chars, state.group_skill.trim(), || {
                                roll_die(100).unwrap_or(50) as i64
                            });
                            for r in &ergebnisse {
                                if let (Some(wert), Some(wurf), Some(kind)) = (r.wert, r.wurf, r.kind) {
                                    let _ = db.append_dice_log(
                                        &r.name,
                                        state.group_skill.trim(),
                                        Some(wert),
                                        wurf,
                                        "W100",
                                        kind.log_text(),
                                        false,
                                    );
                                }
                            }
                            state.group_results = ergebnisse;
                        }
                    });

                    for r in &state.group_results {
                        ui.horizontal(|ui| {
                            ui.label(egui::RichText::new(&r.name).strong());
                            if let (Some(wert), Some(wurf), Some(kind)) = (r.wert, r.wurf, r.kind) {
                                let c = match kind {
                                    ProbeKind::CriticalSuccess | ProbeKind::Success => colors.success,
                                    ProbeKind::CriticalFailure | ProbeKind::Failure => colors.danger,
                                };
                                ui.colored_label(c, format!("{wurf} / {wert} — {}", kind.log_text()));
                            } else {
                                ui.label(egui::RichText::new(t("groupCheckNoSkill")).small().color(colors.text_muted));
                            }
                        });
                    }
                });
            });

            ui.add_space(10.0);

            // Dritte Zeile: Zufallstabellen + Namensgenerator
            ui.columns(2, |cols| {
                // Zufallstabellen
                card_frame(colors).show(&mut cols[0], |ui| {
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new(t("randomTablesTitle")).strong());
                        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                            if ui.small_button(t("randomTableNew")).clicked() {
                                state.editing_table = Some(TableEditorState::default());
                            }
                        });
                    });
                    ui.label(egui::RichText::new(t("randomTablesSubtitle")).small().color(colors.text_muted));
                    ui.add_space(4.0);

                    if let Some(mut ed) = state.editing_table.take() {
                        let mut keep = true;
                        ui.horizontal(|ui| {
                            ui.label(t("randomTableName"));
                            ui.add(egui::TextEdit::singleline(&mut ed.name).desired_width(200.0));
                        });
                        ui.add(
                            egui::TextEdit::multiline(&mut ed.entries_text)
                                .hint_text(t("randomTableEntriesPlaceholder"))
                                .desired_rows(5)
                                .desired_width(f32::INFINITY),
                        );
                        ui.horizontal(|ui| {
                            if ui.button(t("save")).clicked() {
                                let name = ed.name.trim();
                                if name.is_empty() {
                                    notify(t("randomTableNameMissing"), false);
                                } else {
                                    let entries = eintraege_aus_text(&ed.entries_text);
                                    let res = if let Some(tid) = ed.id {
                                        let mut data = Map::new();
                                        data.insert("name".into(), Value::String(name.to_string()));
                                        data.insert("entries".into(), json!(entries));
                                        db.update_random_table(tid, &data).map(|_| ())
                                    } else {
                                        db.create_random_table(name, &entries).map(|_| ())
                                    };
                                    match res {
                                        Ok(()) => keep = false,
                                        Err(e) => notify(e.to_string(), false),
                                    }
                                }
                            }
                            if ui.button(t("cancel")).clicked() {
                                keep = false;
                            }
                        });
                        if keep {
                            state.editing_table = Some(ed);
                        }
                    } else if tables.is_empty() {
                        ui.label(egui::RichText::new(t("randomTablesNone")).color(colors.text_muted));
                    } else {
                        if state.selected_table_id.is_none() {
                            state.selected_table_id = tables.first().map(|tb| tb.id);
                        }
                        let current = tables
                            .iter()
                            .find(|tb| Some(tb.id) == state.selected_table_id)
                            .or_else(|| tables.first());
                        if let Some(curr) = current {
                            ui.horizontal(|ui| {
                                egui::ComboBox::from_id_salt("random_table_select")
                                    .selected_text(&curr.name)
                                    .show_ui(ui, |ui| {
                                        for tb in &tables {
                                            ui.selectable_value(
                                                &mut state.selected_table_id,
                                                Some(tb.id),
                                                format!("{} ({})", tb.name, tb.entries.len()),
                                            );
                                        }
                                    });
                                if ui.button(t("diceRollButton")).clicked() {
                                    if let Some(wurf) = wuerfle_tabelle(curr.entries.iter().map(|s| Some(s.as_str()))) {
                                        let log = tabellen_log_eintrag(&curr.name, &wurf);
                                        let _ = db.append_dice_log(
                                            "",
                                            &curr.name,
                                            None,
                                            log.roll_result as i64,
                                            &log.formula,
                                            &log.outcome,
                                            log.hidden,
                                        );
                                        state.table_roll_result = Some((curr.name.clone(), wurf.text));
                                    } else {
                                        notify(t("randomTableEmpty"), false);
                                    }
                                }
                                if ui.small_button(t("edit")).clicked() {
                                    state.editing_table = Some(TableEditorState {
                                        id: Some(curr.id),
                                        name: curr.name.clone(),
                                        entries_text: curr.entries.join("\n"),
                                    });
                                }
                                if ui.small_button(t("delete")).clicked() {
                                    let _ = db.delete_random_table(curr.id);
                                    state.selected_table_id = None;
                                }
                            });
                            if let Some((ref tname, ref eintrag)) = state.table_roll_result {
                                ui.add_space(4.0);
                                ui.label(
                                    egui::RichText::new(format!("{tname}: {eintrag}"))
                                        .strong()
                                        .color(colors.accent),
                                );
                            }
                        }
                    }
                });

                // Namensgenerator
                card_frame(colors).show(&mut cols[1], |ui| {
                    ui.label(egui::RichText::new(t("namesTitle")).strong());
                    ui.add_space(4.0);
                    ui.horizontal_wrapped(|ui| {
                        let kultur = KULTUREN.get(state.kultur_idx).copied().unwrap_or(KULTUREN[0]);
                        egui::ComboBox::from_id_salt("name_kultur_combo")
                            .width(150.0)
                            .selected_text(t(&format!("culture_{kultur}")))
                            .show_ui(ui, |ui| {
                                for (idx, k) in KULTUREN.iter().enumerate() {
                                    ui.selectable_value(&mut state.kultur_idx, idx, t(&format!("culture_{k}")));
                                }
                            });
                        if ui.button(t("diceRollButton")).clicked() {
                            let kultur_id = KULTUREN.get(state.kultur_idx).copied().unwrap_or("mittelalter");
                            let mut liste = Vec::new();
                            for _ in 0..5 {
                                liste.push(erzeuge_name(kultur_id));
                            }
                            state.generated_names = liste;
                        }
                    });
                    if !state.generated_names.is_empty() {
                        ui.add_space(4.0);
                        ui.horizontal_wrapped(|ui| {
                            for name in &state.generated_names {
                                if ui
                                    .small_button(name)
                                    .on_hover_text(t("namesCopyTitle"))
                                    .clicked()
                                {
                                    ui.ctx().copy_text(name.clone());
                                    notify(t_params("namesCopied", &[("name", name)]), true);
                                }
                            }
                        });
                    }
                });
            });

            ui.add_space(10.0);

            // Vierte Zeile: Würfel-Log
            card_frame(colors).show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new(t("diceLogCardTitle")).strong());
                    ui.add(
                        egui::TextEdit::singleline(&mut state.log_filter_char)
                            .hint_text(t("uiFilterCharacter"))
                            .desired_width(160.0),
                    );
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.small_button(t("diceClear")).clicked() {
                            let _ = db.clear_dice_log();
                        }
                    });
                });
                ui.separator();
                if dice_log.is_empty() {
                    ui.label(egui::RichText::new(t("noRolls")).color(colors.text_muted));
                } else {
                    for entry in &dice_log {
                        ui.horizontal(|ui| {
                            if !entry.character_name.is_empty() {
                                ui.label(egui::RichText::new(&entry.character_name).strong());
                            }
                            if !entry.skill_name.is_empty() {
                                ui.label(format!("({})", entry.skill_name));
                            }
                            ui.label(
                                egui::RichText::new(format!("{} -> {}", entry.formula, entry.roll_result))
                                    .color(colors.accent),
                            );
                            if let Some(sv) = entry.skill_value {
                                ui.label(egui::RichText::new(format!("gegen {sv}")).small().color(colors.text_muted));
                            }
                            ui.label(&entry.outcome);
                        });
                    }
                }
            });
        });
}

fn card_frame(colors: &ThemeColors) -> egui::Frame {
    egui::Frame::new()
        .fill(colors.bg_elevated)
        .stroke(egui::Stroke::new(1.0, colors.border_subtle))
        .corner_radius(8)
        .inner_margin(egui::Margin::same(12))
}
