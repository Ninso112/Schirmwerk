//! Gegenstände-Tab: Katalog des Abenteuers, Träger-Übersicht aus Inventaren
//! und globale Gegenstands-Bibliothek (mit Kampagnen-Filter).

use eframe::egui;
use serde_json::{Map, Value};

use schirmwerk_core::constants::{ITEM_CATEGORIES, ITEM_RARITIES};
use schirmwerk_core::db::models::{Character, Item, ItemTemplate};
use schirmwerk_core::db::{BestiaryDb, ItemVorlageInput, KampagneDb};
use schirmwerk_core::i18n::{enum_key, t};
use schirmwerk_core::inventory::{traeger_nach_gegenstand, vergleichs_name, InventarFigur};
use schirmwerk_core::tags::{lese_item_filter, tags_als_liste, ITEM_FILTER_META_KEY};

use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct ItemsTabState {
    pub filter_text: String,
    pub filter_category: String,
    pub selected: Option<ItemForm>,
    pub bibliothek_open: bool,
    pub bibliothek_suche: String,
    pub new_tpl: ItemTemplateForm,
}

#[derive(Debug, Clone)]
pub struct ItemForm {
    pub id: Option<i64>,
    pub name: String,
    pub category: String,
    pub rarity: String,
    pub description: String,
    pub effect: String,
    pub value: String,
    pub quantity: i64,
    pub notes: String,
    pub tags: String,
}

impl ItemForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            name: String::new(),
            category: "Ausrüstung".into(),
            rarity: "Gewöhnlich".into(),
            description: String::new(),
            effect: String::new(),
            value: String::new(),
            quantity: 1,
            notes: String::new(),
            tags: String::new(),
        }
    }

    pub fn from_model(i: &Item) -> Self {
        Self {
            id: Some(i.id),
            name: i.name.clone(),
            category: i.category.clone(),
            rarity: i.rarity.clone(),
            description: i.description.clone(),
            effect: i.effect.clone(),
            value: i.value.clone(),
            quantity: i.quantity,
            notes: i.notes.clone(),
            tags: tags_als_liste(&i.tags).join(", "),
        }
    }
}

#[derive(Debug, Default)]
pub struct ItemTemplateForm {
    pub name: String,
    pub category: String,
    pub rarity: String,
    pub value: String,
    pub description: String,
    pub effect: String,
    pub tags: String,
}

pub fn show_items_tab(
    ui: &mut egui::Ui,
    state: &mut ItemsTabState,
    db: Option<&mut KampagneDb>,
    mut bestiary: Option<&mut BestiaryDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    show_bibliothek_window(ui.ctx(), state, db, bestiary.as_deref_mut(), colors, notify);

    let items = db.get_all_items().unwrap_or_default();
    let chars: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let fig_refs: Vec<InventarFigur<'_>> = chars
        .iter()
        .map(|c| InventarFigur {
            id: c.id,
            name: &c.name,
            inventory: &c.inventory,
        })
        .collect();
    let traeger_map = traeger_nach_gegenstand(&fig_refs);

    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.filter_text)
                .hint_text(t("itemSearchPlaceholder"))
                .desired_width(180.0),
        );
        let all_cats = format!("{}: {}", t("itemCategory"), t("all"));
        egui::ComboBox::from_id_salt("item_cat_filter")
            .selected_text(if state.filter_category.is_empty() {
                all_cats.clone()
            } else {
                t(enum_key(&state.filter_category))
            })
            .show_ui(ui, |ui| {
                ui.selectable_value(&mut state.filter_category, String::new(), &all_cats);
                for &c in ITEM_CATEGORIES {
                    ui.selectable_value(&mut state.filter_category, c.into(), t(enum_key(c)));
                }
            });
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.button(t("uiNewShort")).clicked() {
                state.selected = Some(ItemForm::empty());
            }
            if ui.button(t("libLibrary")).clicked() {
                state.bibliothek_open = true;
            }
        });
    });
    ui.separator();

    ui.columns(2, |cols| {
        egui::ScrollArea::vertical()
            .id_salt("items_list_scroll")
            .show(&mut cols[0], |ui| {
                let q = state.filter_text.trim().to_lowercase();
                for item in &items {
                    if !state.filter_category.is_empty() && item.category != state.filter_category {
                        continue;
                    }
                    if !q.is_empty()
                        && !item.name.to_lowercase().contains(&q)
                        && !item.description.to_lowercase().contains(&q)
                    {
                        continue;
                    }
                    let is_sel = state.selected.as_ref().and_then(|s| s.id) == Some(item.id);
                    let traeger = traeger_map
                        .get(&vergleichs_name(&item.name))
                        .map(|list| {
                            list.iter()
                                .map(|tr| format!("{} ({}x)", tr.name, tr.anzahl))
                                .collect::<Vec<_>>()
                                .join(", ")
                        })
                        .unwrap_or_default();
                    let suffix = if traeger.is_empty() {
                        String::new()
                    } else {
                        format!(" — bei {traeger}")
                    };
                    let lbl = format!("{} [{} · {}]{suffix}", item.name, item.category, item.rarity);
                    if ui.selectable_label(is_sel, lbl).clicked() {
                        state.selected = Some(ItemForm::from_model(item));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("item_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected.take() else {
                    ui.label(egui::RichText::new(t("pickItem")).color(colors.text_muted));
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
                            m.insert("category".into(), Value::String(form.category.clone()));
                            m.insert("rarity".into(), Value::String(form.rarity.clone()));
                            m.insert("description".into(), Value::String(form.description.clone()));
                            m.insert("effect".into(), Value::String(form.effect.clone()));
                            m.insert("value".into(), Value::String(form.value.clone()));
                            m.insert("quantity".into(), Value::from(form.quantity));
                            m.insert("notes".into(), Value::String(form.notes.clone()));
                            m.insert("tags".into(), Value::String(form.tags.clone()));
                            let res = match form.id {
                                Some(id) => db.update_item(id, &m).map(|_| id),
                                None => db.create_item(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Gegenstand gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let (Some(_), Some(b)) = (form.id, bestiary.as_deref())
                        && ui.button(t("libAdd")).clicked() {
                            let inp = ItemVorlageInput {
                                name: Some(form.name.clone()),
                                category: Some(form.category.clone()),
                                rarity: Some(form.rarity.clone()),
                                value: Some(form.value.clone()),
                                description: Some(form.description.clone()),
                                effect: Some(form.effect.clone()),
                                tags: Some(form.tags.clone()),
                            };
                            match b.create_item_vorlage(&inp) {
                                Ok(_) => notify("Als Vorlage gespeichert.".into(), true),
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_item(id);
                            keep = false;
                        }
                });

                egui::Grid::new("item_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("nameRequiredLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.name).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("itemCategory")));
                    egui::ComboBox::from_id_salt("item_cat_cb")
                        .selected_text(t(enum_key(&form.category)))
                        .show_ui(ui, |ui| {
                            for &c in ITEM_CATEGORIES {
                                ui.selectable_value(&mut form.category, c.into(), t(enum_key(c)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("itemRarity")));
                    egui::ComboBox::from_id_salt("item_rar_cb")
                        .selected_text(t(enum_key(&form.rarity)))
                        .show_ui(ui, |ui| {
                            for &r in ITEM_RARITIES {
                                ui.selectable_value(&mut form.rarity, r.into(), t(enum_key(r)));
                            }
                        });
                    ui.end_row();
                    ui.label(format!("{}:", t("uiValueQuantity")));
                    ui.horizontal(|ui| {
                        ui.add(egui::TextEdit::singleline(&mut form.value).desired_width(130.0));
                        ui.add(egui::DragValue::new(&mut form.quantity).range(0..=9999));
                    });
                    ui.end_row();
                    ui.label(format!("{}:", t("itemTags")));
                    ui.add(egui::TextEdit::singleline(&mut form.tags).desired_width(220.0));
                    ui.end_row();
                });

                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(3).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("kompEffect")));
                ui.add(egui::TextEdit::multiline(&mut form.effect).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("notes")));
                ui.add(egui::TextEdit::multiline(&mut form.notes).desired_rows(2).desired_width(f32::INFINITY));

                if keep {
                    state.selected = Some(form);
                }
            });
    });
}

fn show_bibliothek_window(
    ctx: &egui::Context,
    state: &mut ItemsTabState,
    db: &mut KampagneDb,
    bestiary: Option<&mut BestiaryDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.bibliothek_open {
        return;
    }
    let Some(bestiary) = bestiary else {
        state.bibliothek_open = false;
        return;
    };

    let mut open = state.bibliothek_open;
    let filter_raw = db.get_meta(ITEM_FILTER_META_KEY).ok().flatten();
    let item_filter = lese_item_filter(filter_raw.as_deref());
    let vorlagen: Vec<ItemTemplate> = bestiary
        .list_item_vorlagen(&state.bibliothek_suche, Some(&item_filter))
        .unwrap_or_default();

    egui::Window::new(t("uiItemLibraryTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(600.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.add(
                egui::TextEdit::singleline(&mut state.bibliothek_suche)
                    .hint_text(t("libSearch"))
                    .desired_width(f32::INFINITY),
            );
            ui.separator();

            if vorlagen.is_empty() {
                ui.label(egui::RichText::new(t("libEmpty")).color(colors.text_muted));
            } else {
                egui::ScrollArea::vertical()
                    .id_salt("item_bib_scroll")
                    .max_height(260.0)
                    .show(ui, |ui| {
                        for v in &vorlagen {
                            ui.horizontal(|ui| {
                                ui.label(egui::RichText::new(&v.name).strong());
                                ui.label(
                                    egui::RichText::new(format!("[{} · {}]", v.category, v.rarity))
                                        .small()
                                        .color(colors.text_muted),
                                );
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    if ui.small_button(t("delete")).clicked() {
                                        let _ = bestiary.delete_item_vorlage(v.id);
                                    }
                                    if ui.small_button(t("uiIntoAdventure")).clicked() {
                                        let mut m = Map::new();
                                        m.insert("name".into(), Value::String(v.name.clone()));
                                        m.insert("category".into(), Value::String(v.category.clone()));
                                        m.insert("rarity".into(), Value::String(v.rarity.clone()));
                                        m.insert("value".into(), Value::String(v.value.clone()));
                                        m.insert("description".into(), Value::String(v.description.clone()));
                                        m.insert("effect".into(), Value::String(v.effect.clone()));
                                        m.insert("tags".into(), Value::String(v.tags.clone()));
                                        if db.create_item(&m).is_ok() {
                                            notify(format!("„{}“ übernommen.", v.name), true);
                                        }
                                    }
                                });
                            });
                        }
                    });
            }

            ui.separator();
            ui.label(egui::RichText::new(t("uiNewGlobalTemplate")).strong());
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut state.new_tpl.name).hint_text(t("name")).desired_width(140.0));
                ui.add(egui::TextEdit::singleline(&mut state.new_tpl.value).hint_text(t("itemValue")).desired_width(80.0));
                ui.add(egui::TextEdit::singleline(&mut state.new_tpl.tags).hint_text(t("uiTagsHintExample")).desired_width(140.0));
            });
            ui.horizontal(|ui| {
                ui.add(egui::TextEdit::singleline(&mut state.new_tpl.effect).hint_text(t("kompEffect")).desired_width(200.0));
                ui.add(egui::TextEdit::singleline(&mut state.new_tpl.description).hint_text(t("description")).desired_width(200.0));
                if ui.button(t("add")).clicked() && !state.new_tpl.name.trim().is_empty() {
                    let inp = ItemVorlageInput {
                        name: Some(state.new_tpl.name.trim().to_string()),
                        category: (!state.new_tpl.category.is_empty()).then(|| state.new_tpl.category.clone()),
                        rarity: (!state.new_tpl.rarity.is_empty()).then(|| state.new_tpl.rarity.clone()),
                        value: Some(state.new_tpl.value.clone()),
                        description: Some(state.new_tpl.description.clone()),
                        effect: Some(state.new_tpl.effect.clone()),
                        tags: Some(state.new_tpl.tags.clone()),
                    };
                    if bestiary.create_item_vorlage(&inp).is_ok() {
                        state.new_tpl = ItemTemplateForm::default();
                    }
                }
            });
        });

    state.bibliothek_open = open;
}
