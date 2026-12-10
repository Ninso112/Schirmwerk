//! Charaktere-Tab: Übersichtskarten, Charakterbogen nach HTBAH-Regelwerk,
//! Charakter-Assistent (400 Punkte), Steigerung aus Würfel-Log und Ruhmeshalle.

use std::collections::{BTreeMap, HashMap};

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::beziehungsnetz::{Beziehung, BeziehungsTyp};
use schirmwerk_core::constants::{Begabung, SKILL_CATEGORIES};
use schirmwerk_core::db::models::{Character, Faction, HallOfFameEntry, Item, Location, Npc};
use schirmwerk_core::db::{
    delete_ruhmeshalle, get_all_ruhmeshalle, hole_zurueck, verabschiede, KampagneDb,
    RuhmeshalleInput,
};
use schirmwerk_core::dice::{evaluate_w100_detailed, roll_die};
use schirmwerk_core::i18n::{enum_key, t, t_params};
use schirmwerk_core::inventory::{finde_im_katalog, inventar_ergaenzen, KatalogEintragRef};
use schirmwerk_core::portraits::{data_url_zu_bytes, png_zu_data_url, PORTRAIT_HOEHE};
use schirmwerk_core::regelwerk::{
    berechne_charakter, geistesblitz_max, geistesblitz_rest, BegabungWerte, CharakterEntwurf,
    FaehigkeitEntwurf, SkillKategorien, VorNachteil, VorNachteilArt, START_LP,
};
use schirmwerk_core::steigerung::{
    steigerungs_kandidaten, steigere_skill, SteigerungsCharakter, WurfProtokoll, MAX_SKILL,
};
use schirmwerk_core::zeit::heute_lokal;
use schirmwerk_core::ziele::{neues_ziel, PersoenlichesZiel};

use crate::theme::ThemeColors;

#[derive(Default)]
pub struct CharactersTabState {
    pub selected: Option<CharacterForm>,
    pub assistent: Option<AssistentState>,
    pub steigerung_open: bool,
    pub farewell_dialog: Option<FarewellState>,
    pub delete_confirm: Option<i64>,
    pub last_probe: Option<String>,
    pub portrait_textures: HashMap<String, egui::TextureHandle>,
}

#[derive(Debug, Clone)]
pub struct CharacterForm {
    pub id: Option<i64>,
    pub name: String,
    pub age: String,
    pub profession: String,
    pub background: String,
    pub hp_current: i64,
    pub hp_max: i64,
    pub skills: SkillKategorien,
    pub inventory: Vec<String>,
    pub relationships: Vec<Beziehung>,
    pub notes: String,
    pub is_player_character: bool,
    pub begabungen: BegabungWerte,
    pub geistesblitz_verbraucht: BegabungWerte,
    pub vor_nachteile: Vec<VorNachteil>,
    pub ziele: Vec<PersoenlichesZiel>,

    // Eingabefelder im Bogen
    pub new_skill_cat: String,
    pub new_skill_name: String,
    pub new_item: String,
    pub new_ziel: String,
    pub new_perk_art: VorNachteilArt,
    pub new_perk_text: String,
    pub new_perk_punkte: i64,
    pub new_rel_typ: BeziehungsTyp,
    pub new_rel_id: i64,
    pub new_rel_text: String,
}

impl CharacterForm {
    pub fn empty() -> Self {
        let mut skills = BTreeMap::new();
        for cat in SKILL_CATEGORIES {
            skills.insert((*cat).to_string(), BTreeMap::new());
        }
        Self {
            id: None,
            name: String::new(),
            age: String::new(),
            profession: String::new(),
            background: String::new(),
            hp_current: START_LP,
            hp_max: START_LP,
            skills,
            inventory: Vec::new(),
            relationships: Vec::new(),
            notes: String::new(),
            is_player_character: true,
            begabungen: BTreeMap::new(),
            geistesblitz_verbraucht: BTreeMap::new(),
            vor_nachteile: Vec::new(),
            ziele: Vec::new(),
            new_skill_cat: "Handeln".to_string(),
            new_skill_name: String::new(),
            new_item: String::new(),
            new_ziel: String::new(),
            new_perk_art: VorNachteilArt::Vorteil,
            new_perk_text: String::new(),
            new_perk_punkte: 10,
            new_rel_typ: BeziehungsTyp::Npc,
            new_rel_id: 0,
            new_rel_text: String::new(),
        }
    }

    pub fn from_model(c: &Character) -> Self {
        let mut skills = c.skills.clone();
        for cat in SKILL_CATEGORIES {
            skills.entry((*cat).to_string()).or_default();
        }
        Self {
            id: Some(c.id),
            name: c.name.clone(),
            age: c.age.map_or_else(String::new, |a| a.to_string()),
            profession: c.profession.clone(),
            background: c.background.clone(),
            hp_current: c.hp_current,
            hp_max: c.hp_max,
            skills,
            inventory: c.inventory.clone(),
            relationships: c.relationships.clone(),
            notes: c.notes.clone(),
            is_player_character: c.is_player_character,
            begabungen: c.begabungen.clone(),
            geistesblitz_verbraucht: c.geistesblitz_verbraucht.clone(),
            vor_nachteile: c.vor_nachteile.clone(),
            ziele: c.ziele.clone(),
            new_skill_cat: "Handeln".to_string(),
            new_skill_name: String::new(),
            new_item: String::new(),
            new_ziel: String::new(),
            new_perk_art: VorNachteilArt::Vorteil,
            new_perk_text: String::new(),
            new_perk_punkte: 10,
            new_rel_typ: BeziehungsTyp::Npc,
            new_rel_id: 0,
            new_rel_text: String::new(),
        }
    }

    pub fn to_db_map(&self) -> Map<String, Value> {
        let mut m = Map::new();
        m.insert("name".into(), Value::String(self.name.trim().to_string()));
        if let Ok(a) = self.age.trim().parse::<i64>() {
            m.insert("age".into(), Value::from(a));
        } else {
            m.insert("age".into(), Value::Null);
        }
        m.insert("profession".into(), Value::String(self.profession.clone()));
        m.insert("background".into(), Value::String(self.background.clone()));
        m.insert("hp_current".into(), Value::from(self.hp_current));
        m.insert("hp_max".into(), Value::from(self.hp_max));
        m.insert("skills".into(), json!(self.skills));
        m.insert("inventory".into(), json!(self.inventory));
        m.insert("relationships".into(), json!(self.relationships));
        m.insert("notes".into(), Value::String(self.notes.clone()));
        m.insert(
            "is_player_character".into(),
            Value::from(if self.is_player_character { 1 } else { 0 }),
        );
        m.insert("begabungen".into(), json!(self.begabungen));
        m.insert(
            "geistesblitz_verbraucht".into(),
            json!(self.geistesblitz_verbraucht),
        );
        m.insert("vor_nachteile".into(), json!(self.vor_nachteile));
        m.insert("ziele".into(), json!(self.ziele));
        m
    }
}

#[derive(Debug)]
pub struct AssistentState {
    pub name: String,
    pub profession: String,
    pub background: String,
    pub entwurf: CharakterEntwurf,
    pub new_skill_beg: Begabung,
    pub new_skill_name: String,
    pub new_skill_punkte: i64,
    pub new_skill_ohne_bonus: bool,
    pub new_vn_art: VorNachteilArt,
    pub new_vn_text: String,
    pub new_vn_punkte: i64,
}

impl Default for AssistentState {
    fn default() -> Self {
        Self::new()
    }
}

impl AssistentState {
    pub fn new() -> Self {
        Self {
            name: String::new(),
            profession: String::new(),
            background: String::new(),
            entwurf: CharakterEntwurf::default(),
            new_skill_beg: Begabung::Handeln,
            new_skill_name: String::new(),
            new_skill_punkte: 40,
            new_skill_ohne_bonus: false,
            new_vn_art: VorNachteilArt::Vorteil,
            new_vn_text: String::new(),
            new_vn_punkte: 20,
        }
    }
}

#[derive(Debug)]
pub struct FarewellState {
    pub character_id: i64,
    pub name: String,
    pub art: String,
    pub datum: String,
    pub letzte_worte: String,
    pub taten: String,
}

pub fn show_characters_tab(
    ui: &mut egui::Ui,
    state: &mut CharactersTabState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    // --- Modale Unterdialoge ---
    let ctx = ui.ctx().clone();
    show_assistent_window(&ctx, state, db, colors, notify);
    show_steigerung_window(&ctx, state, db, colors, notify);
    show_farewell_window(&ctx, state, db, colors, notify);

    if state.selected.is_some() {
        show_character_sheet(ui, state, db, colors, notify);
    } else {
        show_character_overview(ui, state, db, colors, notify);
    }
}

fn show_character_overview(
    ui: &mut egui::Ui,
    state: &mut CharactersTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let characters: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let hall: Vec<HallOfFameEntry> = get_all_ruhmeshalle(db).unwrap_or_default();

    ui.horizontal(|ui| {
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.button(t("charNewButton")).clicked() {
                state.selected = Some(CharacterForm::empty());
            }
            if ui
                .button(t("wizButton"))
                .on_hover_text(t("wizButtonTitle"))
                .clicked()
            {
                state.assistent = Some(AssistentState::new());
            }
            if ui
                .add_enabled(!characters.is_empty(), egui::Button::new(t("advanceButton")))
                .on_hover_text(t("advanceButtonTitle"))
                .clicked()
            {
                state.steigerung_open = true;
            }
        });
    });
    ui.add_space(6.0);

    egui::ScrollArea::vertical()
        .id_salt("char_overview_scroll")
        .show(ui, |ui| {
            if characters.is_empty() {
                ui.label(egui::RichText::new(t("charEmpty")).color(colors.text_muted));
            } else {
                let avail = ui.available_width();
                let num_cols = if avail >= 860.0 {
                    3
                } else if avail >= 520.0 {
                    2
                } else {
                    1
                };
                let gap = 12.0;
                let card_w = ((avail - gap * (num_cols as f32 - 1.0)) / num_cols as f32).max(220.0);
                let inner_w = (card_w - 26.0).max(180.0);

                egui::Grid::new("char_cards_grid")
                    .num_columns(num_cols)
                    .spacing([gap, gap])
                    .show(ui, |ui| {
                        for (idx, c) in characters.iter().enumerate() {
                            let pct = if c.hp_max > 0 {
                                (c.hp_current as f32 / c.hp_max as f32).clamp(0.0, 1.0)
                            } else {
                                0.0
                            };
                            let bar_color = if pct > 0.5 {
                                colors.success
                            } else if pct > 0.25 {
                                colors.warning
                            } else {
                                colors.danger
                            };

                            let resp = egui::Frame::new()
                                .fill(colors.bg_elevated)
                                .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                                .corner_radius(8)
                                .inner_margin(egui::Margin::same(12))
                                .show(ui, |ui| {
                                    ui.vertical(|ui| {
                                        ui.set_width(inner_w);
                                        ui.horizontal(|ui| {
                                            if let Some(tex) =
                                                get_or_load_portrait(ui.ctx(), state, db, "character", c.id)
                                            {
                                                ui.add(
                                                    egui::Image::new(&tex)
                                                        .fit_to_exact_size(egui::vec2(42.0, 42.0))
                                                        .corner_radius(6),
                                                );
                                            }
                                            ui.vertical(|ui| {
                                                ui.label(egui::RichText::new(&c.name).strong().size(15.0));
                                                if !c.profession.is_empty() {
                                                    ui.label(
                                                        egui::RichText::new(&c.profession)
                                                            .small()
                                                            .color(colors.text_muted),
                                                    );
                                                }
                                            });
                                        });
                                        ui.add_space(4.0);
                                        ui.add(
                                            egui::ProgressBar::new(pct)
                                                .fill(bar_color)
                                                .desired_width(inner_w)
                                                .text(format!(
                                                    "{} {} / {}",
                                                    t("kompHp"),
                                                    c.hp_current,
                                                    c.hp_max
                                                )),
                                        );
                                        let top = top_skills(&c.skills, 3);
                                        if !top.is_empty() {
                                            ui.add_space(4.0);
                                            for (sk, val) in top {
                                                ui.horizontal(|ui| {
                                                    ui.label(egui::RichText::new(sk).small());
                                                    ui.with_layout(
                                                        egui::Layout::right_to_left(egui::Align::Center),
                                                        |ui| {
                                                            ui.label(
                                                                egui::RichText::new(val.to_string())
                                                                    .small()
                                                                    .color(colors.accent),
                                                            );
                                                        },
                                                    );
                                                });
                                            }
                                        }
                                        ui.add_space(4.0);
                                        if ui.small_button(t("edit")).clicked() {
                                            state.selected = Some(CharacterForm::from_model(c));
                                        }
                                    });
                                });
                            if resp.response.clicked() {
                                state.selected = Some(CharacterForm::from_model(c));
                            }
                            if (idx + 1) % num_cols == 0 {
                                ui.end_row();
                            }
                        }
                    });
            }

            // --- Ruhmeshalle ---
            if !hall.is_empty() {
                ui.add_space(16.0);
                ui.separator();
                ui.label(egui::RichText::new(t("hallTitleShort")).heading().color(colors.accent));
                ui.add_space(6.0);
                for h in &hall {
                    egui::Frame::new()
                        .fill(colors.bg_elevated)
                        .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                        .corner_radius(6)
                        .inner_margin(egui::Margin::same(10))
                        .show(ui, |ui| {
                            ui.horizontal(|ui| {
                                let art_label = if h.art == "ruhestand" {
                                    t("hallKind_ruhestand")
                                } else {
                                    t("hallKind_tot")
                                };
                                ui.label(egui::RichText::new(&h.name).strong());
                                ui.label(
                                    egui::RichText::new(format!("({art_label} · {})", h.datum))
                                        .small()
                                        .color(colors.text_muted),
                                );
                                ui.with_layout(
                                    egui::Layout::right_to_left(egui::Align::Center),
                                    |ui| {
                                        if ui.small_button(t("delete")).clicked() {
                                            let _ = delete_ruhmeshalle(db, h.id);
                                        }
                                        if ui.small_button(t("hallRestore")).clicked() {
                                            match hole_zurueck(db, h.id) {
                                                Ok(_) => notify(
                                                    format!("„{}“ zurückgeholt.", h.name),
                                                    true,
                                                ),
                                                Err(e) => notify(e.to_string(), false),
                                            }
                                        }
                                    },
                                );
                            });
                            if !h.letzte_worte.is_empty() {
                                ui.label(
                                    egui::RichText::new(format!("„{}“", h.letzte_worte))
                                        .italics()
                                        .small(),
                                );
                            }
                            if !h.taten.is_empty() {
                                ui.label(egui::RichText::new(&h.taten).small().color(colors.text_muted));
                            }
                        });
                    ui.add_space(4.0);
                }
            }
        });
}

fn show_character_sheet(
    ui: &mut egui::Ui,
    state: &mut CharactersTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let katalog: Vec<Item> = db.get_all_items().unwrap_or_default();
    let all_chars: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let all_npcs: Vec<Npc> = db.get_all_npcs().unwrap_or_default();
    let all_factions: Vec<Faction> = db.get_all_factions().unwrap_or_default();
    let all_locations: Vec<Location> = db.get_all_locations().unwrap_or_default();

    let Some(mut form) = state.selected.take() else {
        return;
    };
    let mut keep_open = true;

    // Kopfleiste
    ui.horizontal(|ui| {
        if ui.button(t("backOverview")).clicked() {
            keep_open = false;
        }
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if let Some(cid) = form.id {
                if ui.button(t("delete")).clicked() {
                    state.delete_confirm = Some(cid);
                }
                if ui.button(t("uiHallOpenButton")).clicked() {
                    state.farewell_dialog = Some(FarewellState {
                        character_id: cid,
                        name: form.name.clone(),
                        art: "tot".into(),
                        datum: heute_lokal(),
                        letzte_worte: String::new(),
                        taten: String::new(),
                    });
                }
            }
            if ui.button(t("save")).clicked() {
                if form.name.trim().is_empty() {
                    notify(t("charNameRequired"), false);
                } else {
                    let data = form.to_db_map();
                    let res = match form.id {
                        Some(cid) => db.update_character(cid, &data).map(|_| cid),
                        None => db.create_character(&data),
                    };
                    match res {
                        Ok(cid) => {
                            form.id = Some(cid);
                            notify("Charakter gespeichert.".to_string(), true);
                        }
                        Err(e) => notify(e.to_string(), false),
                    }
                }
            }
        });
    });

    if let Some(cid) = state.delete_confirm {
        ui.horizontal(|ui| {
            ui.colored_label(colors.danger, "Charakter wirklich löschen?");
            if ui.button(t("yes")).clicked() {
                let _ = db.delete_character(cid);
                state.delete_confirm = None;
                keep_open = false;
            }
            if ui.button(t("cancel")).clicked() {
                state.delete_confirm = None;
            }
        });
    }

    if let Some(ref probe_msg) = state.last_probe {
        ui.label(egui::RichText::new(probe_msg).strong().color(colors.accent));
    }

    ui.separator();

    egui::ScrollArea::vertical()
        .id_salt("char_sheet_scroll")
        .show(ui, |ui| {
            // Stammdaten + Porträt + LP
            ui.columns(2, |cols| {
                cols[0].group(|ui| {
                    ui.horizontal(|ui| {
                        if let Some(cid) = form.id {
                            if let Some(tex) =
                                get_or_load_portrait(ui.ctx(), state, db, "character", cid)
                            {
                                ui.add(
                                    egui::Image::new(&tex)
                                        .fit_to_exact_size(egui::vec2(72.0, 72.0))
                                        .corner_radius(6),
                                );
                            }
                            ui.vertical(|ui| {
                                if ui.small_button(t("portraitChoose")).clicked()
                                    && let Some(path) = rfd::FileDialog::new()
                                        .add_filter(t("fileFilterImages"), &["png", "jpg", "jpeg", "webp"])
                                        .pick_file()
                                    {
                                        match encode_portrait(&path) {
                                            Ok(url) => {
                                                if db.set_portrait("character", cid, &url).is_ok() {
                                                    state.portrait_textures.remove(&format!("character:{cid}"));
                                                }
                                            }
                                            Err(e) => notify(e, false),
                                        }
                                    }
                                if ui.small_button(t("uiPortraitRemove")).clicked() {
                                    let _ = db.delete_portrait("character", cid);
                                    state.portrait_textures.remove(&format!("character:{cid}"));
                                }
                            });
                        }
                    });
                    egui::Grid::new("char_base_grid").num_columns(2).show(ui, |ui| {
                        ui.label(format!("{}:", t("nameRequiredLabel")));
                        ui.add(egui::TextEdit::singleline(&mut form.name).desired_width(220.0));
                        ui.end_row();
                        ui.label(format!("{}:", t("charProfessionLabel")));
                        ui.add(egui::TextEdit::singleline(&mut form.profession).desired_width(220.0));
                        ui.end_row();
                        ui.label(format!("{}:", t("charAgeLabel")));
                        ui.add(egui::TextEdit::singleline(&mut form.age).desired_width(80.0));
                        ui.end_row();
                    });
                    ui.checkbox(&mut form.is_player_character, t("netzCharacters"));
                });

                cols[1].group(|ui| {
                    ui.label(egui::RichText::new(t("lifePoints")).strong());
                    ui.horizontal(|ui| {
                        ui.label(format!("{}:", t("current")));
                        if ui.small_button("−5").clicked() {
                            form.hp_current = (form.hp_current - 5).max(0);
                        }
                        if ui.small_button("−1").clicked() {
                            form.hp_current = (form.hp_current - 1).max(0);
                        }
                        ui.add(egui::DragValue::new(&mut form.hp_current).range(0..=form.hp_max.max(1000)));
                        if ui.small_button("+1").clicked() {
                            form.hp_current = (form.hp_current + 1).min(form.hp_max);
                        }
                        if ui.small_button("+5").clicked() {
                            form.hp_current = (form.hp_current + 5).min(form.hp_max);
                        }
                        ui.label("/");
                        ui.label(format!("{}:", t("max")));
                        ui.add(egui::DragValue::new(&mut form.hp_max).range(1..=1000));
                    });
                    ui.add_space(6.0);
                    ui.label(egui::RichText::new(t("background")).strong());
                    ui.add(
                        egui::TextEdit::multiline(&mut form.background)
                            .desired_rows(3)
                            .desired_width(f32::INFINITY),
                    );
                });
            });

            ui.add_space(8.0);

            // Begabungen, Geistesblitze, Vor-/Nachteile
            ui.group(|ui| {
                ui.label(egui::RichText::new(t("charTalents")).strong());
                let gb_max = geistesblitz_max(&form.begabungen);
                let gb_rest = geistesblitz_rest(&form.begabungen, &form.geistesblitz_verbraucht);
                ui.columns(3, |cols| {
                    for (idx, beg) in Begabung::ALLE.iter().enumerate() {
                        let key = beg.as_str();
                        let val = form.begabungen.entry(key.to_string()).or_insert(0);
                        cols[idx].horizontal(|ui| {
                            ui.label(t(enum_key(key)));
                            ui.add(egui::DragValue::new(val).range(0..=100));
                            let rest = gb_rest.get(key).copied().unwrap_or(0);
                            let max = gb_max.get(key).copied().unwrap_or(0);
                            ui.label(format!("GB: {rest}/{max}"));
                            if ui.add_enabled(rest > 0, egui::Button::new("−").small()).clicked() {
                                let v = form.geistesblitz_verbraucht.entry(key.to_string()).or_insert(0);
                                *v = (*v + 1).min(max);
                            }
                            if ui.add_enabled(rest < max, egui::Button::new("+").small()).clicked() {
                                let v = form.geistesblitz_verbraucht.entry(key.to_string()).or_insert(0);
                                *v = (*v - 1).max(0);
                            }
                        });
                    }
                });

                ui.add_space(4.0);
                ui.label(egui::RichText::new(t("charPerks")).strong());
                let mut remove_vn = None;
                for (i, vn) in form.vor_nachteile.iter().enumerate() {
                    ui.horizontal(|ui| {
                        let kind = if vn.art == VorNachteilArt::Nachteil {
                            "Nachteil"
                        } else {
                            "Vorteil"
                        };
                        ui.label(format!("{kind}: {} ({} Pkt.)", vn.text, vn.punkte));
                        if ui.small_button("×").clicked() {
                            remove_vn = Some(i);
                        }
                    });
                }
                if let Some(i) = remove_vn {
                    form.vor_nachteile.remove(i);
                }
                ui.horizontal(|ui| {
                    let adv = t("charAdvantage");
                    let dis = t("charDisadvantage");
                    egui::ComboBox::from_id_salt("char_vn_art")
                        .selected_text(if form.new_perk_art == VorNachteilArt::Nachteil {
                            &dis
                        } else {
                            &adv
                        })
                        .show_ui(ui, |ui| {
                            ui.selectable_value(&mut form.new_perk_art, VorNachteilArt::Vorteil, &adv);
                            ui.selectable_value(&mut form.new_perk_art, VorNachteilArt::Nachteil, &dis);
                        });
                    ui.add(
                        egui::TextEdit::singleline(&mut form.new_perk_text)
                            .hint_text(t("charPerkText"))
                            .desired_width(180.0),
                    );
                    ui.add(egui::DragValue::new(&mut form.new_perk_punkte).range(0..=200));
                    if ui.small_button(t("add")).clicked() && !form.new_perk_text.trim().is_empty() {
                        form.vor_nachteile.push(VorNachteil {
                            art: form.new_perk_art,
                            text: form.new_perk_text.trim().to_string(),
                            punkte: form.new_perk_punkte,
                        });
                        form.new_perk_text.clear();
                    }
                });
            });

            ui.add_space(8.0);

            // Skills in 3 Spalten mit Direkt-Probe
            ui.group(|ui| {
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new(t("skills")).strong());
                    egui::ComboBox::from_id_salt("new_skill_cat")
                        .selected_text(&form.new_skill_cat)
                        .show_ui(ui, |ui| {
                            for cat in SKILL_CATEGORIES {
                                ui.selectable_value(&mut form.new_skill_cat, (*cat).to_string(), *cat);
                            }
                        });
                    ui.add(
                        egui::TextEdit::singleline(&mut form.new_skill_name)
                            .hint_text(t("placeholderSkill"))
                            .desired_width(150.0),
                    );
                    if ui.small_button(t("add")).clicked() && !form.new_skill_name.trim().is_empty() {
                        form.skills
                            .entry(form.new_skill_cat.clone())
                            .or_default()
                            .insert(form.new_skill_name.trim().to_string(), 50);
                        form.new_skill_name.clear();
                    }
                });

                ui.columns(3, |cols| {
                    for (idx, cat) in SKILL_CATEGORIES.iter().enumerate() {
                        cols[idx].label(egui::RichText::new(*cat).strong().color(colors.accent));
                        let mut to_remove = None;
                        if let Some(map) = form.skills.get_mut(*cat) {
                            for (sk_name, sk_val) in map.iter_mut() {
                                cols[idx].horizontal(|ui| {
                                    ui.label(sk_name);
                                    ui.add(egui::DragValue::new(sk_val).range(0..=100));
                                    if ui.small_button("W100").on_hover_text(t("uiRollCheck")).clicked()
                                        && let Ok(roll) = roll_die(100) {
                                            let ev = evaluate_w100_detailed(roll as i64, *sk_val, false);
                                            let _ = db.append_dice_log(
                                                &form.name,
                                                sk_name,
                                                Some(*sk_val),
                                                roll as i64,
                                                "W100",
                                                ev.kind.log_text(),
                                                false,
                                            );
                                            state.last_probe = Some(format!(
                                                "{} — {sk_name} ({sk_val}): {roll} -> {}",
                                                form.name,
                                                ev.kind.log_text()
                                            ));
                                        }
                                    if ui.small_button("×").clicked() {
                                        to_remove = Some(sk_name.clone());
                                    }
                                });
                            }
                            if let Some(k) = to_remove {
                                map.remove(&k);
                            }
                        }
                    }
                });
            });

            ui.add_space(8.0);

            // Inventar, Ziele, Beziehungen, Notizen
            ui.columns(2, |cols| {
                // Inventar
                cols[0].group(|ui| {
                    ui.label(egui::RichText::new(t("inventory")).strong());
                    let kat_refs: Vec<KatalogEintragRef<'_>> = katalog
                        .iter()
                        .map(|i| KatalogEintragRef {
                            id: i.id,
                            name: &i.name,
                        })
                        .collect();
                    let mut rem_inv = None;
                    for (idx, item) in form.inventory.iter().enumerate() {
                        ui.horizontal(|ui| {
                            let bekannt = finde_im_katalog(item, &kat_refs).is_some();
                            let prefix = if bekannt { "• " } else { "" };
                            ui.label(format!("{prefix}{item}"));
                            if ui.small_button("×").clicked() {
                                rem_inv = Some(idx);
                            }
                        });
                    }
                    if let Some(idx) = rem_inv {
                        form.inventory.remove(idx);
                    }
                    ui.horizontal(|ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut form.new_item)
                                .hint_text(t("placeholderItem"))
                                .desired_width(160.0),
                        );
                        if !katalog.is_empty() {
                            egui::ComboBox::from_id_salt("char_inv_kat")
                                .selected_text("Katalog…")
                                .width(100.0)
                                .show_ui(ui, |ui| {
                                    for item in &katalog {
                                        if ui.selectable_label(false, &item.name).clicked() {
                                            form.inventory =
                                                inventar_ergaenzen(&form.inventory, &item.name);
                                        }
                                    }
                                });
                        }
                        if ui.small_button(t("add")).clicked() {
                            form.inventory = inventar_ergaenzen(&form.inventory, &form.new_item);
                            form.new_item.clear();
                        }
                    });
                });

                // Persönliche Ziele
                cols[1].group(|ui| {
                    ui.label(egui::RichText::new(t("goalsTitle")).strong());
                    let mut rem_ziel = None;
                    for (idx, z) in form.ziele.iter_mut().enumerate() {
                        ui.horizontal(|ui| {
                            ui.label(&z.text);
                            ui.label(format!("{}/{}", z.erreicht, z.schritte));
                            if ui.small_button("−").clicked() && z.erreicht > 0 {
                                z.erreicht -= 1;
                            }
                            if ui.small_button("+").clicked() && z.erreicht < z.schritte {
                                z.erreicht += 1;
                            }
                            if ui.small_button("×").clicked() {
                                rem_ziel = Some(idx);
                            }
                        });
                    }
                    if let Some(idx) = rem_ziel {
                        form.ziele.remove(idx);
                    }
                    ui.horizontal(|ui| {
                        ui.add(
                            egui::TextEdit::singleline(&mut form.new_ziel)
                                .hint_text(t("goalNew"))
                                .desired_width(200.0),
                        );
                        if ui.small_button(t("add")).clicked() && !form.new_ziel.trim().is_empty() {
                            form.ziele.push(neues_ziel(&form.new_ziel, None));
                            form.new_ziel.clear();
                        }
                    });
                });
            });

            ui.add_space(8.0);

            // Beziehungen + Notizen
            ui.columns(2, |cols| {
                cols[0].group(|ui| {
                    ui.label(egui::RichText::new(t("charRelations")).strong());
                    let mut rem_rel = None;
                    for (idx, rel) in form.relationships.iter().enumerate() {
                        let target_name = match rel.typ {
                            BeziehungsTyp::Character => all_chars
                                .iter()
                                .find(|c| c.id == rel.id)
                                .map_or("?", |c| c.name.as_str()),
                            BeziehungsTyp::Npc => all_npcs
                                .iter()
                                .find(|n| n.id == rel.id)
                                .map_or("?", |n| n.name.as_str()),
                            BeziehungsTyp::Faction => all_factions
                                .iter()
                                .find(|f| f.id == rel.id)
                                .map_or("?", |f| f.name.as_str()),
                            BeziehungsTyp::Location => all_locations
                                .iter()
                                .find(|l| l.id == rel.id)
                                .map_or("?", |l| l.name.as_str()),
                        };
                        ui.horizontal(|ui| {
                            ui.label(format!("{target_name}: {}", rel.text));
                            if ui.small_button("×").clicked() {
                                rem_rel = Some(idx);
                            }
                        });
                    }
                    if let Some(idx) = rem_rel {
                        form.relationships.remove(idx);
                    }
                    ui.horizontal(|ui| {
                        egui::ComboBox::from_id_salt("rel_typ_pick")
                            .selected_text(form.new_rel_typ.as_str())
                            .width(85.0)
                            .show_ui(ui, |ui| {
                                for typ in [
                                    BeziehungsTyp::Npc,
                                    BeziehungsTyp::Character,
                                    BeziehungsTyp::Faction,
                                    BeziehungsTyp::Location,
                                ] {
                                    if ui.selectable_label(form.new_rel_typ == typ, typ.as_str()).clicked() {
                                        form.new_rel_typ = typ;
                                        form.new_rel_id = 0;
                                    }
                                }
                            });
                        let options: Vec<(i64, String)> = match form.new_rel_typ {
                            BeziehungsTyp::Npc => all_npcs.iter().map(|n| (n.id, n.name.clone())).collect(),
                            BeziehungsTyp::Character => all_chars.iter().map(|c| (c.id, c.name.clone())).collect(),
                            BeziehungsTyp::Faction => all_factions.iter().map(|f| (f.id, f.name.clone())).collect(),
                            BeziehungsTyp::Location => all_locations.iter().map(|l| (l.id, l.name.clone())).collect(),
                        };
                        let sel_name = options
                            .iter()
                            .find(|(id, _)| *id == form.new_rel_id)
                            .map_or("Wählen…", |(_, n)| n.as_str())
                            .to_string();
                        egui::ComboBox::from_id_salt("rel_target_pick")
                            .selected_text(sel_name)
                            .width(120.0)
                            .show_ui(ui, |ui| {
                                for (id, n) in &options {
                                    ui.selectable_value(&mut form.new_rel_id, *id, n);
                                }
                            });
                        ui.add(
                            egui::TextEdit::singleline(&mut form.new_rel_text)
                                .hint_text(t("charRelationPlaceholder"))
                                .desired_width(120.0),
                        );
                        if ui.small_button(t("add")).clicked() && form.new_rel_id > 0 {
                            form.relationships.push(Beziehung {
                                typ: form.new_rel_typ,
                                id: form.new_rel_id,
                                text: form.new_rel_text.trim().to_string(),
                            });
                            form.new_rel_text.clear();
                        }
                    });
                });

                cols[1].group(|ui| {
                    ui.label(egui::RichText::new(t("notes")).strong());
                    ui.add(
                        egui::TextEdit::multiline(&mut form.notes)
                            .desired_rows(5)
                            .desired_width(f32::INFINITY),
                    );
                });
            });
        });

    if keep_open {
        state.selected = Some(form);
    }
}

fn show_assistent_window(
    ctx: &egui::Context,
    state: &mut CharactersTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(mut wiz) = state.assistent.take() else {
        return;
    };
    let mut open = true;
    let mut created = false;

    egui::Window::new(t("wizButton"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(640.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let ber = berechne_charakter(&wiz.entwurf);
            ui.horizontal(|ui| {
                ui.label(format!("{}:", t("nameRequiredLabel")));
                ui.add(egui::TextEdit::singleline(&mut wiz.name).desired_width(180.0));
                ui.label(format!("{}:", t("charProfessionLabel")));
                ui.add(egui::TextEdit::singleline(&mut wiz.profession).desired_width(160.0));
            });
            ui.label(
                egui::RichText::new(format!(
                    "Budget: {} / {} Punkte (Rest: {})",
                    ber.ausgegeben, ber.budget, ber.rest
                ))
                .strong()
                .color(if ber.rest < 0 { colors.danger } else { colors.accent }),
            );
            ui.label(
                egui::RichText::new(format!(
                    "Begabungen: Wissen {} · Soziales {} · Handeln {}",
                    ber.begabungen.get("Wissen").copied().unwrap_or(0),
                    ber.begabungen.get("Soziales").copied().unwrap_or(0),
                    ber.begabungen.get("Handeln").copied().unwrap_or(0),
                ))
                .small()
                .color(colors.text_muted),
            );
            for err in &ber.fehler {
                ui.colored_label(colors.danger, err);
            }
            ui.separator();

            ui.horizontal(|ui| {
                egui::ComboBox::from_id_salt("wiz_beg_pick")
                    .selected_text(wiz.new_skill_beg.as_str())
                    .show_ui(ui, |ui| {
                        for b in Begabung::ALLE {
                            ui.selectable_value(&mut wiz.new_skill_beg, b, b.as_str());
                        }
                    });
                ui.add(
                    egui::TextEdit::singleline(&mut wiz.new_skill_name)
                        .hint_text(t("wizSkill"))
                        .desired_width(160.0),
                );
                ui.add(egui::DragValue::new(&mut wiz.new_skill_punkte).range(0..=100));
                ui.checkbox(&mut wiz.new_skill_ohne_bonus, t("wizNoBonus"));
                if ui.small_button(t("add")).clicked() && !wiz.new_skill_name.trim().is_empty() {
                    wiz.entwurf
                        .faehigkeiten
                        .entry(wiz.new_skill_beg)
                        .or_default()
                        .push(FaehigkeitEntwurf {
                            name: wiz.new_skill_name.trim().to_string(),
                            punkte: wiz.new_skill_punkte,
                            ohne_bonus: wiz.new_skill_ohne_bonus,
                        });
                    wiz.new_skill_name.clear();
                }
            });

            egui::ScrollArea::vertical()
                .id_salt("wiz_skills_scroll")
                .max_height(200.0)
                .show(ui, |ui| {
                    for b in Begabung::ALLE {
                        if let Some(list) = wiz.entwurf.faehigkeiten.get_mut(&b) {
                            let mut rem = None;
                            for (idx, f) in list.iter_mut().enumerate() {
                                ui.horizontal(|ui| {
                                    ui.label(format!("[{}] {}", b.as_str(), f.name));
                                    ui.add(egui::DragValue::new(&mut f.punkte).range(0..=100));
                                    if ui.small_button("×").clicked() {
                                        rem = Some(idx);
                                    }
                                });
                            }
                            if let Some(idx) = rem {
                                list.remove(idx);
                            }
                        }
                    }
                });

            ui.separator();
            ui.label(egui::RichText::new(t("charPerks")).strong());
            ui.horizontal(|ui| {
                let adv = t("charAdvantage");
                let dis = t("charDisadvantage");
                egui::ComboBox::from_id_salt("wiz_vn_art")
                    .selected_text(if wiz.new_vn_art == VorNachteilArt::Nachteil {
                        &dis
                    } else {
                        &adv
                    })
                    .show_ui(ui, |ui| {
                        ui.selectable_value(&mut wiz.new_vn_art, VorNachteilArt::Vorteil, &adv);
                        ui.selectable_value(&mut wiz.new_vn_art, VorNachteilArt::Nachteil, &dis);
                    });
                ui.add(
                    egui::TextEdit::singleline(&mut wiz.new_vn_text)
                        .hint_text(t("charPerks"))
                        .desired_width(160.0),
                );
                ui.add(egui::DragValue::new(&mut wiz.new_vn_punkte).range(0..=200));
                if ui.small_button(t("add")).clicked() && !wiz.new_vn_text.trim().is_empty() {
                    wiz.entwurf.vor_nachteile.push(VorNachteil {
                        art: wiz.new_vn_art,
                        text: wiz.new_vn_text.trim().to_string(),
                        punkte: wiz.new_vn_punkte,
                    });
                    wiz.new_vn_text.clear();
                }
            });
            let mut rem_vn = None;
            for (idx, vn) in wiz.entwurf.vor_nachteile.iter().enumerate() {
                ui.horizontal(|ui| {
                    let kind = if vn.art == VorNachteilArt::Nachteil { "Nachteil" } else { "Vorteil" };
                    ui.label(format!("{kind}: {} ({} Pkt.)", vn.text, vn.punkte));
                    if ui.small_button("×").clicked() {
                        rem_vn = Some(idx);
                    }
                });
            }
            if let Some(idx) = rem_vn {
                wiz.entwurf.vor_nachteile.remove(idx);
            }

            ui.separator();
            ui.horizontal(|ui| {
                let can_create = !wiz.name.trim().is_empty() && ber.fehler.is_empty();
                if ui
                    .add_enabled(can_create, egui::Button::new(t("create")))
                    .clicked()
                {
                    let mut data = Map::new();
                    data.insert("name".into(), Value::String(wiz.name.trim().to_string()));
                    data.insert("profession".into(), Value::String(wiz.profession.clone()));
                    data.insert("background".into(), Value::String(wiz.background.clone()));
                    data.insert("hp_current".into(), Value::from(START_LP));
                    data.insert("hp_max".into(), Value::from(START_LP));
                    data.insert("skills".into(), json!(ber.skills));
                    data.insert("begabungen".into(), json!(ber.begabungen));
                    data.insert("vor_nachteile".into(), json!(wiz.entwurf.vor_nachteile));
                    match db.create_character(&data) {
                        Ok(_) => {
                            notify(format!("Charakter „{}“ erstellt.", wiz.name.trim()), true);
                            created = true;
                        }
                        Err(e) => notify(e.to_string(), false),
                    }
                }
                if ui.button(t("cancel")).clicked() {
                    created = true;
                }
            });
        });

    if open && !created {
        state.assistent = Some(wiz);
    }
}

fn show_steigerung_window(
    ctx: &egui::Context,
    state: &mut CharactersTabState,
    db: &mut KampagneDb,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.steigerung_open {
        return;
    }
    let mut open = state.steigerung_open;
    let chars = db.get_all_characters().unwrap_or_default();
    let sessions = db.get_all_sessions().unwrap_or_default();
    let wuerfe_raw = db.list_dice_log(None, 500).unwrap_or_default();

    let seit = sessions.first().map(|s| s.created_at.as_str());
    let wuerfe: Vec<WurfProtokoll<'_>> = wuerfe_raw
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
        .filter(|c| c.is_player_character)
        .map(|c| SteigerungsCharakter {
            id: c.id,
            name: &c.name,
            skills: &c.skills,
        })
        .collect();
    let kandidaten = steigerungs_kandidaten(&wuerfe, &st_chars, seit);

    egui::Window::new(t("advanceButton"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(520.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            if kandidaten.is_empty() {
                ui.label(egui::RichText::new(t("advanceEmpty")).color(colors.text_muted));
            } else {
                egui::ScrollArea::vertical()
                    .id_salt("steigerung_scroll")
                    .max_height(360.0)
                    .show(ui, |ui| {
                        for k in &kandidaten {
                            ui.label(egui::RichText::new(&k.name).strong().color(colors.accent));
                            for sk in &k.skills {
                                ui.horizontal(|ui| {
                                    let val_txt = sk.wert.map_or("?".to_string(), |v| v.to_string());
                                    ui.label(format!(
                                        "{} ({val_txt}) — {} Proben, {} Erfolge",
                                        sk.skill, sk.proben, sk.erfolge
                                    ));
                                    if let Some(wert) = sk.wert
                                        && wert < MAX_SKILL {
                                            let vorschlag = if sk.kritisch > 0 { 2 } else { 1 };
                                            if ui.small_button(format!("+{vorschlag}")).clicked()
                                                && let Some(ch) = chars.iter().find(|c| c.id == k.id) {
                                                    let neu = steigere_skill(&ch.skills, &sk.skill, vorschlag);
                                                    let mut patch = Map::new();
                                                    patch.insert("skills".into(), json!(neu));
                                                    if db.update_character(k.id, &patch).is_ok() {
                                                        notify(
                                                            format!("{} +{} auf {}", ch.name, vorschlag, sk.skill),
                                                            true,
                                                        );
                                                    }
                                                }
                                            if ui.small_button("+1W10").clicked()
                                                && let (Ok(w), Some(ch)) =
                                                    (roll_die(10), chars.iter().find(|c| c.id == k.id))
                                                {
                                                    let neu = steigere_skill(&ch.skills, &sk.skill, w as i64);
                                                    let mut patch = Map::new();
                                                    patch.insert("skills".into(), json!(neu));
                                                    if db.update_character(k.id, &patch).is_ok() {
                                                        notify(
                                                            format!("{} +{} auf {}", ch.name, w, sk.skill),
                                                            true,
                                                        );
                                                    }
                                                }
                                        }
                                });
                            }
                            ui.separator();
                        }
                    });
            }
        });

    state.steigerung_open = open;
}

fn show_farewell_window(
    ctx: &egui::Context,
    state: &mut CharactersTabState,
    db: &mut KampagneDb,
    _colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(mut fw) = state.farewell_dialog.take() else {
        return;
    };
    let mut open = true;
    let mut done = false;

    egui::Window::new(t_params("hallFarewellTitle", &[("name", &fw.name)]))
        .open(&mut open)
        .collapsible(false)
        .default_width(420.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.selectable_value(&mut fw.art, "tot".into(), t("hallKind_tot"));
                ui.selectable_value(&mut fw.art, "ruhestand".into(), t("hallKind_ruhestand"));
            });
            ui.horizontal(|ui| {
                ui.label(format!("{}:", t("hallDate")));
                ui.add(egui::TextEdit::singleline(&mut fw.datum).desired_width(140.0));
            });
            ui.label(format!("{}:", t("hallLastWords")));
            ui.add(egui::TextEdit::singleline(&mut fw.letzte_worte).desired_width(f32::INFINITY));
            ui.label(format!("{}:", t("hallDeeds")));
            ui.add(
                egui::TextEdit::multiline(&mut fw.taten)
                    .desired_rows(3)
                    .desired_width(f32::INFINITY),
            );
            ui.horizontal(|ui| {
                if ui.button(t("uiHallAddButton")).clicked() {
                    let input = RuhmeshalleInput {
                        art: Some(fw.art.clone()),
                        datum: Some(fw.datum.clone()),
                        letzte_worte: Some(fw.letzte_worte.clone()),
                        taten: Some(fw.taten.clone()),
                    };
                    match verabschiede(db, fw.character_id, &input) {
                        Ok(_) => {
                            state.selected = None;
                            notify(format!("„{}“ in der Ruhmeshalle verewigt.", fw.name), true);
                            done = true;
                        }
                        Err(e) => notify(e.to_string(), false),
                    }
                }
                if ui.button(t("cancel")).clicked() {
                    done = true;
                }
            });
        });

    if open && !done {
        state.farewell_dialog = Some(fw);
    }
}

fn top_skills(skills: &SkillKategorien, count: usize) -> Vec<(String, i64)> {
    let mut all: Vec<(String, i64)> = skills
        .values()
        .flat_map(|m| m.iter().map(|(k, v)| (k.clone(), *v)))
        .collect();
    all.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    all.truncate(count);
    all
}

pub fn get_or_load_portrait(
    ctx: &egui::Context,
    state: &mut CharactersTabState,
    db: &KampagneDb,
    typ: &str,
    id: i64,
) -> Option<egui::TextureHandle> {
    let key = format!("{typ}:{id}");
    if let Some(tex) = state.portrait_textures.get(&key) {
        return Some(tex.clone());
    }
    let url = db.get_portrait(typ, id).ok().flatten()?;
    let bytes = data_url_zu_bytes(&url)?;
    let img = image::load_from_memory(&bytes).ok()?;
    let rgba = img.to_rgba8();
    let size = [rgba.width() as usize, rgba.height() as usize];
    let color_img = egui::ColorImage::from_rgba_unmultiplied(size, rgba.as_raw());
    let tex = ctx.load_texture(&key, color_img, egui::TextureOptions::LINEAR);
    state.portrait_textures.insert(key, tex.clone());
    Some(tex)
}

fn encode_portrait(path: &std::path::Path) -> Result<String, String> {
    let img = image::open(path).map_err(|e| format!("Bild konnte nicht geladen werden: {e}"))?;
    let resized = if img.height() > PORTRAIT_HOEHE {
        let ratio = PORTRAIT_HOEHE as f32 / img.height() as f32;
        let new_w = ((img.width() as f32 * ratio).round() as u32).max(1);
        img.resize(new_w, PORTRAIT_HOEHE, image::imageops::FilterType::Lanczos3)
    } else {
        img
    };
    let mut buf = std::io::Cursor::new(Vec::new());
    resized
        .write_to(&mut buf, image::ImageFormat::Png)
        .map_err(|e| format!("PNG-Kodierung fehlgeschlagen: {e}"))?;
    Ok(png_zu_data_url(&buf.into_inner()))
}
