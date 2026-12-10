//! Befehlspalette (`Strg+P`) & Schnellnotiz-Dialog (`Strg+N`).

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::db::{global_search, BestiaryDb, KampagneDb};
use schirmwerk_core::dice::roll_formula;
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::pinnwand::{ist_angeheftet, lese_pins, PINNWAND_META_KEY, PIN_TYPEN};
use schirmwerk_core::random_tables::{tabellen_log_eintrag, wuerfle_tabelle};
use schirmwerk_core::regelwerk_text::RegelwerkText;
use schirmwerk_core::session_recap::SCHNELLNOTIZ_ORDNER;
use schirmwerk_core::spotlight::{lese_spotlight, schreibe_spotlight, zaehle, SPOTLIGHT_META_KEY};
use schirmwerk_core::zeit::jetzt_iso_utc;

use crate::app::AppTab;
use crate::dialogs::search::SprungZiel;
use crate::pinnwand::toggle_pin_in_db;
use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct CommandPaletteState {
    pub open: bool,
    pub query: String,
    pub focus_requested: bool,
    pub selected_idx: usize,
    pub rules_results: Option<(String, Vec<String>)>,
}

#[derive(Debug, Default)]
pub struct QuickNoteState {
    pub open: bool,
    pub focus_requested: bool,
    pub title: String,
    pub content: String,
}

pub enum PaletteAction {
    SwitchTab(AppTab),
    OpenSearch,
    OpenCombat,
    OpenCampaign,
    OpenSettings,
    OpenAbendAbschluss,
    TogglePlayerWindow,
    TogglePinnwand,
    ToggleChat,
    ToggleXCard,
    OpenQuickNote,
    Jump(SprungZiel),
    Toast(String, bool),
}

type PaletteCallback = Box<dyn FnOnce(&KampagneDb, &RegelwerkText) -> Option<PaletteAction>>;
type FixedPaletteEntry = (&'static str, &'static str, fn() -> PaletteAction);

struct PaletteItem {
    title: String,
    keywords: String,
    action: PaletteCallback,
}

pub fn show_command_palette(
    ctx: &egui::Context,
    state: &mut CommandPaletteState,
    db: Option<&KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    colors: &ThemeColors,
) -> Option<PaletteAction> {
    if !state.open {
        return None;
    }

    let mut triggered: Option<PaletteAction> = None;
    let mut open = state.open;

    if ctx.input(|i| i.key_pressed(egui::Key::Escape)) {
        state.open = false;
        return None;
    }

    egui::Window::new(t("paletteTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(540.0)
        .anchor(egui::Align2::CENTER_TOP, [0.0, 72.0])
        .show(ctx, |ui| {
            let input_resp = ui.add(
                egui::TextEdit::singleline(&mut state.query)
                    .hint_text(t("palettePlaceholder"))
                    .desired_width(f32::INFINITY),
            );
            if state.focus_requested {
                input_resp.request_focus();
                state.focus_requested = false;
            }
            if input_resp.changed() {
                state.selected_idx = 0;
                state.rules_results = None;
            }

            if let Some((ref rq, ref hits)) = state.rules_results {
                ui.separator();
                ui.label(
                    egui::RichText::new(format!("Regelwerk-Treffer für „{rq}“:"))
                        .strong()
                        .color(colors.accent),
                );
                egui::ScrollArea::vertical()
                    .id_salt("palette_rules_scroll")
                    .max_height(260.0)
                    .show(ui, |ui| {
                        if hits.is_empty() {
                            ui.label(egui::RichText::new(t("noResults")).color(colors.text_muted));
                        } else {
                            for h in hits {
                                ui.label(h);
                                ui.separator();
                            }
                        }
                    });
                return;
            }

            let mut items = build_palette_items(&state.query, db, bestiary);
            let max_idx = items.len().saturating_sub(1);
            if state.selected_idx > max_idx {
                state.selected_idx = max_idx;
            }

            if ctx.input(|i| i.key_pressed(egui::Key::ArrowDown)) {
                state.selected_idx = (state.selected_idx + 1).min(max_idx);
            } else if ctx.input(|i| i.key_pressed(egui::Key::ArrowUp)) {
                state.selected_idx = state.selected_idx.saturating_sub(1);
            }

            let enter_pressed = ctx.input(|i| i.key_pressed(egui::Key::Enter));

            ui.separator();
            let mut run_index: Option<usize> = None;

            egui::ScrollArea::vertical()
                .id_salt("palette_items_scroll")
                .max_height(300.0)
                .show(ui, |ui| {
                    if items.is_empty() {
                        ui.label(egui::RichText::new(t("noResults")).color(colors.text_muted));
                    }
                    for (idx, item) in items.iter().enumerate() {
                        let selected = idx == state.selected_idx;
                        let resp = ui.selectable_label(selected, &item.title);
                        if resp.hovered() {
                            state.selected_idx = idx;
                        }
                        if resp.clicked() {
                            run_index = Some(idx);
                        }
                    }
                });

            if enter_pressed && !items.is_empty() && run_index.is_none() {
                run_index = Some(state.selected_idx);
            }

            if let Some(idx) = run_index {
                let item = items.swap_remove(idx);
                if let Some(db_ref) = db {
                    if let Some(act) = (item.action)(db_ref, rules) {
                        triggered = Some(act);
                        state.open = false;
                    } else if let Some(q) = item.keywords.strip_prefix("__RULES__:") {
                        let (ok, treffer) = rules.suche(q, 5, 300);
                        state.rules_results = Some((
                            q.to_string(),
                            if ok {
                                treffer.into_iter().map(|r| r.ausschnitt).collect()
                            } else {
                                vec!["Kein Regelwerk.pdf geladen.".into()]
                            },
                        ));
                    }
                }
            }
        });

    if !open {
        state.open = false;
    }
    triggered
}

fn build_palette_items(
    raw_query: &str,
    db: Option<&KampagneDb>,
    bestiary: Option<&BestiaryDb>,
) -> Vec<PaletteItem> {
    let q = raw_query.trim();
    let mut all: Vec<PaletteItem> = Vec::new();

    // Würfelformel direkt ausführen
    if (q.contains('w') || q.contains('W') || q.contains('d') || q.contains('D'))
        && roll_formula(q).is_ok()
    {
        let formel = q.to_string();
        all.push(PaletteItem {
            title: t_params("paletteRollFormula", &[("formel", &formel)]),
            keywords: formel.clone(),
            action: Box::new(move |db, _| match roll_formula(&formel) {
                Ok(w) => {
                    let _ = db.append_dice_log(
                        "",
                        "",
                        None,
                        w.total,
                        &w.formula,
                        &format!("Summe {}", w.total),
                        true,
                    );
                    Some(PaletteAction::Toast(
                        format!("{} = {}", w.formula, w.total),
                        true,
                    ))
                }
                Err(e) => Some(PaletteAction::Toast(e.to_string(), false)),
            }),
        });
    }

    // Standard-Tabs & Aktionen
    for tab in AppTab::ALL {
        let label = t(tab.i18n_key());
        all.push(PaletteItem {
            title: t_params("paletteGoTo", &[("name", &label)]),
            keywords: format!("tab {label}"),
            action: Box::new(move |_, _| Some(PaletteAction::SwitchTab(tab))),
        });
    }

    let fixed: [FixedPaletteEntry; 10] = [
        ("paletteSearch", "suche search ctrl+f", || PaletteAction::OpenSearch),
        ("paletteCombat", "kampf combat tracker", || PaletteAction::OpenCombat),
        ("paletteCloseEvening", "abend sitzung ende steigerung backup evening", || {
            PaletteAction::OpenAbendAbschluss
        }),
        ("paletteQuickNote", "notiz quick note ctrl+n", || PaletteAction::OpenQuickNote),
        ("paletteToggleXCard", "x-karte x-card sicherheit pause", || PaletteAction::ToggleXCard),
        ("palettePinboard", "pinnwand pinboard spickzettel", || PaletteAction::TogglePinnwand),
        ("paletteChat", "chat ki ai assistent", || PaletteAction::ToggleChat),
        ("palettePlayerView", "spielerfenster player view", || {
            PaletteAction::TogglePlayerWindow
        }),
        ("paletteCampaign", "kampagne campaign backup import kompendium", || {
            PaletteAction::OpenCampaign
        }),
        ("paletteSettings", "settings einstellungen api modell theme", || {
            PaletteAction::OpenSettings
        }),
    ];
    for (title_key, kw, mk) in fixed {
        let title = t(title_key);
        all.push(PaletteItem {
            keywords: format!("{kw} {title}"),
            title,
            action: Box::new(move |_, _| Some(mk())),
        });
    }

    if let Some(db) = db {
        // Zufallstabellen würfeln
        for tab in db.get_all_random_tables().unwrap_or_default() {
            let name = tab.name.clone();
            let entries = tab.entries.clone();
            all.push(PaletteItem {
                title: t_params("paletteRollTable", &[("name", &name)]),
                keywords: format!("zufallstabelle random table {name}"),
                action: Box::new(move |db, _| {
                    if let Some(wurf) = wuerfle_tabelle(entries.iter().map(|s| Some(s.as_str()))) {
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
                        Some(PaletteAction::Toast(format!("{name}: {}", wurf.text), true))
                    } else {
                        Some(PaletteAction::Toast(t("randomTableEmpty"), false))
                    }
                }),
            });
        }

        // Spotlight erhöhen
        for ch in db
            .get_all_characters()
            .unwrap_or_default()
            .into_iter()
            .filter(|c| c.is_player_character)
        {
            let cid = ch.id;
            let cname = ch.name.clone();
            all.push(PaletteItem {
                title: t_params("paletteSpotlight", &[("name", &cname)]),
                keywords: format!("spotlight zaehler {cname}"),
                action: Box::new(move |db, _| {
                    let s = lese_spotlight(
                        db.get_meta(SPOTLIGHT_META_KEY).ok().flatten().as_deref(),
                    );
                    let next = zaehle(&s, cid, &jetzt_iso_utc());
                    let _ = db.set_meta(SPOTLIGHT_META_KEY, &schreibe_spotlight(&next));
                    Some(PaletteAction::Toast(format!("Spotlight: {cname} +1"), true))
                }),
            });
        }

        // Handouts zeigen
        for h in db.get_all_handouts().unwrap_or_default() {
            let htitle = h.title.clone();
            let htext = h.text.clone();
            let himg = h.image_path.clone();
            all.push(PaletteItem {
                title: t_params("paletteShowHandout", &[("name", &htitle)]),
                keywords: format!("handout spieler zeigen {htitle}"),
                action: Box::new(move |db, _| {
                    let name_c = htitle.clone();
                    let payload = json!({
                        "title": htitle,
                        "text": htext,
                        "imagePath": himg,
                        "at": 1,
                    });
                    let _ = db.set_meta("playerHandout", &payload.to_string());
                    Some(PaletteAction::Toast(
                        t_params("handoutShown", &[("name", &name_c)]),
                        true,
                    ))
                }),
            });
        }

        // Aktive Karte wechseln
        for m in db.list_maps().unwrap_or_default() {
            let mid = m.id;
            let mname = m.name.clone();
            all.push(PaletteItem {
                title: t_params("paletteShowMap", &[("name", &mname)]),
                keywords: format!("karte map spieler {mname}"),
                action: Box::new(move |db, _| {
                    let _ = db.set_meta("activeMapId", &mid.to_string());
                    Some(PaletteAction::Toast(
                        t_params("paletteMapShown", &[("name", &mname)]),
                        true,
                    ))
                }),
            });
        }
    }

    // Filtern nach Suchwörtern (wie filterePalette in palette.js)
    let words: Vec<String> = q.to_lowercase().split_whitespace().map(str::to_string).collect();
    let mut filtered: Vec<(usize, PaletteItem)> = if words.is_empty() {
        all.into_iter().take(12).map(|it| (0, it)).collect()
    } else {
        all.into_iter()
            .filter_map(|it| {
                let text = format!("{} {}", it.title, it.keywords).to_lowercase();
                if words.iter().all(|w| text.contains(w.as_str())) {
                    let starts = words
                        .iter()
                        .filter(|w| {
                            text.starts_with(w.as_str())
                                || text.contains(&format!(" {}", w.as_str()))
                        })
                        .count();
                    Some((starts, it))
                } else {
                    None
                }
            })
            .collect()
    };
    filtered.sort_by_key(|a| std::cmp::Reverse(a.0));
    let mut out: Vec<PaletteItem> = filtered.into_iter().take(10).map(|(_, it)| it).collect();

    // Ab 2 Zeichen: FTS5-Treffer + Pin-Toggle + Regelwerk-Suche anhängen
    if q.chars().count() >= 2 {
        if let Some(db) = db {
            let pins = lese_pins(
                db.get_meta(PINNWAND_META_KEY).ok().flatten().as_deref(),
            );
            let hits = global_search(Some(db.conn()), bestiary, q);
            for r in hits.into_iter().take(5) {
                    let rtype = r.entity_type.clone();
                    let rid = r.id;
                    let rtitle = r.title.clone();
                    out.push(PaletteItem {
                        title: t_params(
                            "paletteOpen",
                            &[("name", &rtitle), ("typ", &r.type_label)],
                        ),
                        keywords: q.to_string(),
                        action: Box::new(move |_, _| {
                            Some(PaletteAction::Jump(SprungZiel {
                                entity_type: rtype,
                                id: rid,
                            }))
                        }),
                    });

                    if PIN_TYPEN.contains(&r.entity_type.as_str()) {
                        let p_type = r.entity_type.clone();
                        let p_id = r.id;
                        let p_name = r.title.clone();
                        let key = if ist_angeheftet(&pins, &p_type, p_id) {
                            "paletteUnpin"
                        } else {
                            "palettePin"
                        };
                        out.push(PaletteItem {
                            title: t_params(key, &[("name", &p_name)]),
                            keywords: format!("{q} pinnwand pin"),
                            action: Box::new(move |db, _| {
                                let pinned = toggle_pin_in_db(db, &p_type, p_id);
                                Some(PaletteAction::Toast(
                                    if pinned {
                                        format!("„{p_name}“ an Pinnwand geheftet.")
                                    } else {
                                        format!("„{p_name}“ von Pinnwand gelöst.")
                                    },
                                    true,
                                ))
                            }),
                        });
                    }
            }
        }

        let rq = q.to_string();
        out.push(PaletteItem {
            title: t_params("paletteSearchRules", &[("q", &rq)]),
            keywords: format!("__RULES__:{rq}"),
            action: Box::new(|_, _| None),
        });
    }

    out
}

pub fn show_quick_note_dialog(
    ctx: &egui::Context,
    state: &mut QuickNoteState,
    db: Option<&mut KampagneDb>,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.open {
        return;
    }
    let mut open = state.open;
    egui::Window::new(t("quickNoteTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(420.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let r_title = ui.add(
                egui::TextEdit::singleline(&mut state.title)
                    .hint_text(t("uiQuickNoteTitlePlaceholder"))
                    .desired_width(f32::INFINITY),
            );
            if state.focus_requested {
                r_title.request_focus();
                state.focus_requested = false;
            }
            ui.add_space(4.0);
            ui.add(
                egui::TextEdit::multiline(&mut state.content)
                    .hint_text(t("uiQuickNoteBodyPlaceholder"))
                    .desired_rows(5)
                    .desired_width(f32::INFINITY),
            );
            ui.add_space(6.0);
            ui.horizontal(|ui| {
                let can_save = !state.content.trim().is_empty() || !state.title.trim().is_empty();
                if ui
                    .add_enabled(can_save, egui::Button::new(t("save")))
                    .clicked()
                    && let Some(db_ref) = db {
                        let fallback_title: String = state.content.trim().chars().take(40).collect();
                        let title = if state.title.trim().is_empty() {
                            fallback_title
                        } else {
                            state.title.trim().to_string()
                        };
                        let mut data = Map::new();
                        data.insert("title".into(), Value::String(title));
                        data.insert(
                            "content".into(),
                            Value::String(state.content.trim().to_string()),
                        );
                        data.insert(
                            "folder".into(),
                            Value::String(SCHNELLNOTIZ_ORDNER.to_string()),
                        );
                        data.insert("tags".into(), json!([]));
                        match db_ref.create_note(&data) {
                            Ok(_) => {
                                notify("Schnellnotiz gespeichert.".into(), true);
                                state.title.clear();
                                state.content.clear();
                                state.open = false;
                            }
                            Err(e) => notify(e.to_string(), false),
                        }
                    }
                if ui.button(t("cancel")).clicked() {
                    state.open = false;
                }
            });
        });
    if !open {
        state.open = false;
    }
}
