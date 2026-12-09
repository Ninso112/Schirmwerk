//! Pinnwand-Seitenleiste: angeheftete Einträge als Spickzettel mit Direktsprung,
//! Handout-Weitergabe an Spieler und Zufallstabellen-Würfel.

use std::collections::BTreeMap;

use eframe::egui;

use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::pinnwand::{
    ist_angeheftet, lese_pins, schreibe_pins, umschalten, Pin, PINNWAND_META_KEY,
};
use schirmwerk_core::random_tables::{tabellen_log_eintrag, wuerfle_tabelle};

use crate::dialogs::search::SprungZiel;
use crate::theme::ThemeColors;

#[derive(Default)]
pub struct PinnwandState {
    pub open: bool,
    pub roll_results: BTreeMap<i64, String>,
}

#[derive(Default)]
pub struct PinnwandActions {
    pub jump: Option<SprungZiel>,
    pub toast: Option<(String, bool)>,
}

pub fn toggle_pin_in_db(db: &KampagneDb, typ: &str, id: i64) -> bool {
    let raw = db.get_meta(PINNWAND_META_KEY).ok().flatten();
    let pins = lese_pins(raw.as_deref());
    let next = umschalten(&pins, typ, id);
    let now_pinned = ist_angeheftet(&next, typ, id);
    let _ = db.set_meta(PINNWAND_META_KEY, &schreibe_pins(&next));
    now_pinned
}

pub fn show_pinnwand_panel(
    ui: &mut egui::Ui,
    state: &mut PinnwandState,
    db: Option<&KampagneDb>,
    colors: &ThemeColors,
) -> PinnwandActions {
    let mut actions = PinnwandActions::default();
    if !state.open {
        return actions;
    }

    egui::Panel::right("pinnwand_side_panel")
        .resizable(true)
        .default_size(250.0)
        .size_range(200.0..=380.0)
        .frame(
            egui::Frame::new()
                .fill(colors.bg_elevated)
                .inner_margin(egui::Margin::same(10))
                .stroke(egui::Stroke::new(1.0, colors.border_subtle)),
        )
        .show(ui, |ui| {
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(t("pinboardTitle"))
                        .strong()
                        .color(colors.accent),
                );
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    if ui.small_button("✕").clicked() {
                        state.open = false;
                    }
                });
            });
            ui.separator();

            let Some(db) = db else {
                ui.label(egui::RichText::new("Keine Kampagne.").color(colors.text_muted));
                return;
            };

            let raw = db.get_meta(PINNWAND_META_KEY).ok().flatten();
            let pins = lese_pins(raw.as_deref());
            if pins.is_empty() {
                ui.label(egui::RichText::new(t("pinboardEmpty")).color(colors.text_muted));
                return;
            }

            let mut remove_pin: Option<Pin> = None;

            egui::ScrollArea::vertical()
                .id_salt("pinnwand_scroll")
                .show(ui, |ui| {
                    for pin in &pins {
                        let card = load_pin_card(db, pin);
                        let Some((title, lines, extra)) = card else {
                            continue;
                        };
                        egui::Frame::new()
                            .fill(colors.bg)
                            .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                            .corner_radius(6)
                            .inner_margin(egui::Margin::same(8))
                            .show(ui, |ui| {
                                ui.set_min_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    if ui
                                        .link(
                                            egui::RichText::new(if title.trim().is_empty() {
                                                "—"
                                            } else {
                                                title.as_str()
                                            })
                                            .strong(),
                                        )
                                        .clicked()
                                    {
                                        actions.jump = Some(SprungZiel {
                                            entity_type: pin.typ.clone(),
                                            id: pin.id,
                                        });
                                    }
                                    ui.with_layout(
                                        egui::Layout::right_to_left(egui::Align::Center),
                                        |ui| {
                                            if ui
                                                .small_button("×")
                                                .on_hover_text(t("pinRemoveTitle"))
                                                .clicked()
                                            {
                                                remove_pin = Some(pin.clone());
                                            }
                                        },
                                    );
                                });
                                for l in lines {
                                    let preview: String = l.chars().take(160).collect();
                                    let dots = if l.chars().count() > 160 { "…" } else { "" };
                                    ui.label(
                                        egui::RichText::new(format!("{preview}{dots}"))
                                            .small()
                                            .color(colors.text_muted),
                                    );
                                }
                                match extra {
                                    Some(PinExtra::Handout {
                                        title,
                                        text,
                                        image_path,
                                    }) => {
                                        if ui.small_button(t("handoutShow")).clicked() {
                                            let payload = serde_json::json!({
                                                "title": title,
                                                "text": text,
                                                "imagePath": image_path,
                                                "at": 1,
                                            });
                                            let _ = db
                                                .set_meta("playerHandout", &payload.to_string());
                                            actions.toast = Some((
                                                t_params("handoutShown", &[("name", &title)]),
                                                true,
                                            ));
                                        }
                                    }
                                    Some(PinExtra::RandomTable { name, entries }) => {
                                        ui.horizontal(|ui| {
                                            if ui.small_button(t("diceRollButton")).clicked() {
                                                if let Some(wurf) = wuerfle_tabelle(
                                                    entries.iter().map(|s| Some(s.as_str())),
                                                ) {
                                                    let log = tabellen_log_eintrag(&name, &wurf);
                                                    let _ = db.append_dice_log(
                                                        "",
                                                        "",
                                                        None,
                                                        log.roll_result as i64,
                                                        &log.formula,
                                                        &log.outcome,
                                                        log.hidden,
                                                    );
                                                    state
                                                        .roll_results
                                                        .insert(pin.id, wurf.text);
                                                }
                                            }
                                            if let Some(res) = state.roll_results.get(&pin.id) {
                                                ui.label(
                                                    egui::RichText::new(res)
                                                        .small()
                                                        .color(colors.accent),
                                                );
                                            }
                                        });
                                    }
                                    None => {}
                                }
                            });
                        ui.add_space(6.0);
                    }
                });

            if let Some(p) = remove_pin {
                let next = umschalten(&pins, &p.typ, p.id);
                let _ = db.set_meta(PINNWAND_META_KEY, &schreibe_pins(&next));
            }
        });

    actions
}

enum PinExtra {
    Handout {
        title: String,
        text: String,
        image_path: String,
    },
    RandomTable {
        name: String,
        entries: Vec<String>,
    },
}

fn load_pin_card(db: &KampagneDb, pin: &Pin) -> Option<(String, Vec<String>, Option<PinExtra>)> {
    let keep_nonempty = |items: Vec<String>| -> Vec<String> {
        items
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .collect()
    };
    match pin.typ.as_str() {
        "characters" => {
            let c = db.get_all_characters().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((
                c.name,
                keep_nonempty(vec![
                    c.profession,
                    format!("LP {}/{}", c.hp_current, c.hp_max),
                ]),
                None,
            ))
        }
        "npcs" => {
            let n = db.get_all_npcs().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((
                n.name,
                keep_nonempty(vec![
                    n.role,
                    format!("LP {}/{}", n.hp_current, n.hp_max),
                    n.description,
                ]),
                None,
            ))
        }
        "locations" => {
            let l = db.get_all_locations().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((
                l.name,
                keep_nonempty(vec![l.loc_type, l.description, l.secrets]),
                None,
            ))
        }
        "story_scenes" => {
            let s = db.get_all_story_scenes().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((
                s.title,
                keep_nonempty(vec![s.status, s.description, s.dm_notes]),
                None,
            ))
        }
        "quests" => {
            let q = db.get_all_quests().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((q.title, keep_nonempty(vec![q.status, q.description]), None))
        }
        "factions" => {
            let f = db.get_all_factions().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((f.name, keep_nonempty(vec![f.alignment, f.goals]), None))
        }
        "items" => {
            let i = db.get_all_items().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((i.name, keep_nonempty(vec![i.category, i.effect]), None))
        }
        "notes" => {
            let n = db.get_all_notes().ok()?.into_iter().find(|x| x.id == pin.id)?;
            Some((n.title, keep_nonempty(vec![n.content]), None))
        }
        "clues" => {
            let c = db.get_all_clues().ok()?.into_iter().find(|x| x.id == pin.id)?;
            let status = if c.revealed {
                t("clueRevealed")
            } else {
                t("clueHidden")
            };
            Some((c.title, keep_nonempty(vec![status, c.text]), None))
        }
        "handouts" => {
            let h = db.get_all_handouts().ok()?.into_iter().find(|x| x.id == pin.id)?;
            let extra = PinExtra::Handout {
                title: h.title.clone(),
                text: h.text.clone(),
                image_path: h.image_path.clone(),
            };
            Some((h.title, keep_nonempty(vec![h.text]), Some(extra)))
        }
        "random_tables" => {
            let tab = db.get_all_random_tables().ok()?.into_iter().find(|x| x.id == pin.id)?;
            let info = t_params("pinboardEntries", &[("n", &tab.entries.len().to_string())]);
            let extra = PinExtra::RandomTable {
                name: tab.name.clone(),
                entries: tab.entries.clone(),
            };
            Some((tab.name, vec![info], Some(extra)))
        }
        _ => None,
    }
}
