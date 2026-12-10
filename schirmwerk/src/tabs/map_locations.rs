//! Karte & Orte-Tab: Ortsverzeichnis mit Begegnungstabellen, interaktive
//! Karte mit Mauszeiger-Zoom und Nebel des Krieges sowie Handouts fürs Spielerfenster.

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::begegnungen::{waehle_begegnung, wuerfle_anzahl, Begegnung, BegegnungZeit};
use schirmwerk_core::bestiary::{build_encounter, BestiaryTemplate, EncounterAuswahl};
use schirmwerk_core::bilder::{bild_ref, BILD_KANTE_HANDOUT, BILD_KANTE_KARTE};
use schirmwerk_core::constants::LOCATION_TYPES;
use schirmwerk_core::db::models::{Handout, Location, MapEntry};
use schirmwerk_core::db::{BestiaryDb, KampagneDb};
use schirmwerk_core::fog::{lese_nebel, schreibe_nebel, FogOp, FogState, ALLES};
use schirmwerk_core::i18n::{enum_key, t, t_params};
use schirmwerk_core::kalender::{lese_kalender, KALENDER_META_KEY};

use crate::image_cache::{import_image_as_data_url, ImageCache};
use crate::player_window::PlayerHandout;
use crate::theme::ThemeColors;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MapSubTab {
    #[default]
    MapCanvas,
    Locations,
    Handouts,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum MapTool {
    #[default]
    Navigate,
    FogReveal,
    FogCover,
    PlaceMarker,
}

#[derive(Debug)]
pub struct MapTabState {
    pub sub: MapSubTab,
    pub selected_location: Option<LocationForm>,
    pub selected_map_id: Option<i64>,
    pub new_map_name: String,
    pub tool: MapTool,
    pub brush_radius: f32,
    pub zoom: f32,
    pub pan: egui::Vec2,
    pub marker_target_loc_id: Option<i64>,
    pub selected_handout: Option<HandoutForm>,
}

impl Default for MapTabState {
    fn default() -> Self {
        Self {
            sub: MapSubTab::MapCanvas,
            selected_location: None,
            selected_map_id: None,
            new_map_name: String::new(),
            tool: MapTool::Navigate,
            brush_radius: 0.06,
            zoom: 1.0,
            pan: egui::Vec2::ZERO,
            marker_target_loc_id: None,
            selected_handout: None,
        }
    }
}

#[derive(Debug, Clone)]
pub struct LocationForm {
    pub id: Option<i64>,
    pub name: String,
    pub description: String,
    pub atmosphere: String,
    pub loc_type: String,
    pub secrets: String,
    pub encounters: Vec<Begegnung>,
    pub bekannt: bool,

    pub new_enc_tpl_id: i64,
    pub new_enc_anzahl: String,
    pub new_enc_gewicht: i64,
    pub new_enc_zeit: BegegnungZeit,
}

impl LocationForm {
    pub fn empty() -> Self {
        Self {
            id: None,
            name: String::new(),
            description: String::new(),
            atmosphere: String::new(),
            loc_type: "Ort".into(),
            secrets: String::new(),
            encounters: Vec::new(),
            bekannt: false,
            new_enc_tpl_id: 0,
            new_enc_anzahl: "1".into(),
            new_enc_gewicht: 1,
            new_enc_zeit: BegegnungZeit::Immer,
        }
    }

    pub fn from_model(l: &Location) -> Self {
        Self {
            id: Some(l.id),
            name: l.name.clone(),
            description: l.description.clone(),
            atmosphere: l.atmosphere.clone(),
            loc_type: l.loc_type.clone(),
            secrets: l.secrets.clone(),
            encounters: l.encounters.clone(),
            bekannt: l.bekannt,
            new_enc_tpl_id: 0,
            new_enc_anzahl: "1".into(),
            new_enc_gewicht: 1,
            new_enc_zeit: BegegnungZeit::Immer,
        }
    }
}

#[derive(Debug, Clone, Default)]
pub struct HandoutForm {
    pub id: Option<i64>,
    pub title: String,
    pub text: String,
    pub image_path: String,
}

impl HandoutForm {
    pub fn from_model(h: &Handout) -> Self {
        Self {
            id: Some(h.id),
            title: h.title.clone(),
            text: h.text.clone(),
            image_path: h.image_path.clone(),
        }
    }
}

pub fn show_map_tab(
    ui: &mut egui::Ui,
    state: &mut MapTabState,
    db: Option<&mut KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    images: &mut ImageCache,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) -> Option<Vec<i64>> {
    let Some(db) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return None;
    };

    ui.horizontal(|ui| {
        ui.selectable_value(&mut state.sub, MapSubTab::MapCanvas, t("mapSubCanvas"));
        ui.selectable_value(&mut state.sub, MapSubTab::Locations, t("mapSubLocations"));
        ui.selectable_value(&mut state.sub, MapSubTab::Handouts, t("handoutLibTitle"));
    });
    ui.separator();

    match state.sub {
        MapSubTab::MapCanvas => {
            show_map_canvas(ui, state, db, images, colors, notify);
            None
        }
        MapSubTab::Locations => show_locations_view(ui, state, db, bestiary, colors, notify),
        MapSubTab::Handouts => {
            show_handouts_view(ui, state, db, images, colors, notify);
            None
        }
    }
}

fn show_map_canvas(
    ui: &mut egui::Ui,
    state: &mut MapTabState,
    db: &mut KampagneDb,
    images: &mut ImageCache,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let maps: Vec<MapEntry> = db.list_maps().unwrap_or_default();
    let locations: Vec<Location> = db.get_all_locations().unwrap_or_default();
    let active_map_id = db
        .get_meta("activeMapId")
        .ok()
        .flatten()
        .and_then(|s| s.parse::<i64>().ok());

    if state.selected_map_id.is_none()
        || !maps.iter().any(|m| Some(m.id) == state.selected_map_id)
    {
        state.selected_map_id = active_map_id
            .filter(|id| maps.iter().any(|m| m.id == *id))
            .or_else(|| maps.first().map(|m| m.id));
    }

    // Kartenleiste: Auswahl, neu anlegen, Bild importieren, Spieler-Aktivierung
    ui.horizontal_wrapped(|ui| {
        if !maps.is_empty() {
            let sel_name = state
                .selected_map_id
                .and_then(|id| maps.iter().find(|m| m.id == id))
                .map_or("— Karte —", |m| m.name.as_str())
                .to_string();
            egui::ComboBox::from_id_salt("map_select_cb")
                .selected_text(sel_name)
                .show_ui(ui, |ui| {
                    for m in &maps {
                        let is_act = Some(m.id) == active_map_id;
                        let lbl = if is_act {
                            format!("● {} (Spieler)", m.name)
                        } else {
                            m.name.clone()
                        };
                        if ui
                            .selectable_value(&mut state.selected_map_id, Some(m.id), lbl)
                            .clicked()
                        {
                            state.zoom = 1.0;
                            state.pan = egui::Vec2::ZERO;
                        }
                    }
                });
        }

        ui.add(
            egui::TextEdit::singleline(&mut state.new_map_name)
                .hint_text(t("uiMapNewPlaceholder"))
                .desired_width(130.0),
        );
        if ui.button(t("uiMapAddShort")).clicked() && !state.new_map_name.trim().is_empty() {
            match db.create_map(state.new_map_name.trim(), "") {
                Ok(id) => {
                    state.selected_map_id = Some(id);
                    state.new_map_name.clear();
                }
                Err(e) => notify(e.to_string(), false),
            }
        }

        if let Some(mid) = state.selected_map_id {
            if ui.button(t("uiMapChooseImage")).clicked()
                && let Some(path) = rfd::FileDialog::new()
                    .add_filter(t("fileFilterImages"), &["png", "jpg", "jpeg", "webp"])
                    .pick_file()
                {
                    match import_image_as_data_url(&path, BILD_KANTE_KARTE) {
                        Ok(url) => match db.speichere_bild(&url) {
                            Ok(bid) => {
                                let _ = db.update_map(mid, None, Some(&bild_ref(bid)), None);
                                notify("Kartenbild eingebettet.".into(), true);
                            }
                            Err(e) => notify(e.to_string(), false),
                        },
                        Err(e) => notify(e, false),
                    }
                }
            if active_map_id != Some(mid) && ui.button(t("uiMapActivateForPlayers")).clicked() {
                let _ = db.set_meta("activeMapId", &mid.to_string());
                notify("Aktive Karte fürs Spielerfenster gewechselt.".into(), true);
            }
            if ui.small_button(t("delete")).clicked() {
                let _ = db.delete_map(mid);
                state.selected_map_id = None;
            }
        }
    });

    let Some(mid) = state.selected_map_id else {
        ui.add_space(12.0);
        ui.label(egui::RichText::new(t("uiMapEmptyHint")).color(colors.text_muted));
        return;
    };
    let Some(karte) = maps.iter().find(|m| m.id == mid).cloned() else {
        return;
    };

    // Werkzeugleiste: Zoom/Pan, Nebel, Marker
    let mut fog = lese_nebel(Some(&karte.fog));
    let mut fog_changed = false;

    ui.horizontal_wrapped(|ui| {
        ui.selectable_value(&mut state.tool, MapTool::Navigate, "Zoom / Pan");
        ui.selectable_value(&mut state.tool, MapTool::FogReveal, t("fogReveal"));
        ui.selectable_value(&mut state.tool, MapTool::FogCover, t("fogHide"));
        ui.selectable_value(&mut state.tool, MapTool::PlaceMarker, t("mapPlaceMarker"));

        if matches!(state.tool, MapTool::FogReveal | MapTool::FogCover) {
            ui.label(format!("{}:", t("fogBrush")));
            ui.add(egui::Slider::new(&mut state.brush_radius, 0.01..=0.25).show_value(false));
        }

        if state.tool == MapTool::PlaceMarker {
            if state.marker_target_loc_id.is_none() {
                state.marker_target_loc_id = locations.first().map(|l| l.id);
            }
            let no_loc = t("sceneNoLocation");
            let loc_lbl = state
                .marker_target_loc_id
                .and_then(|lid| locations.iter().find(|l| l.id == lid))
                .map_or(no_loc.as_str(), |l| l.name.as_str())
                .to_string();
            egui::ComboBox::from_id_salt("map_marker_loc_cb")
                .selected_text(loc_lbl)
                .show_ui(ui, |ui| {
                    for l in &locations {
                        ui.selectable_value(&mut state.marker_target_loc_id, Some(l.id), &l.name);
                    }
                });
        }

        ui.separator();
        if ui.checkbox(&mut fog.enabled, t("fogOn")).changed() {
            fog_changed = true;
        }
        if ui.small_button(t("fogRevealAll")).clicked() {
            fog.enabled = true;
            fog.ops = vec![ALLES];
            fog_changed = true;
        }
        if ui.small_button(t("fogHideAll")).clicked() {
            fog.enabled = true;
            fog.ops.clear();
            fog_changed = true;
        }
        if ui.small_button("100%").clicked() {
            state.zoom = 1.0;
            state.pan = egui::Vec2::ZERO;
        }
    });

    // Karten-Canvas
    let avail = ui.available_size();
    let canvas_size = egui::vec2(avail.x.max(300.0), (avail.y - 8.0).max(280.0));
    let (canvas_rect, resp) = ui.allocate_exact_size(canvas_size, egui::Sense::click_and_drag());
    let painter = ui.painter_at(canvas_rect);
    painter.rect_filled(canvas_rect, 6.0, colors.bg_subtle);

    if karte.image_path.is_empty() {
        painter.text(
            canvas_rect.center(),
            egui::Align2::CENTER_CENTER,
            "Noch kein Bild für diese Karte gewählt.",
            egui::FontId::proportional(14.0),
            colors.text_muted,
        );
        if fog_changed {
            let _ = db.update_map(mid, None, None, Some(&schreibe_nebel(&fog)));
        }
        return;
    }

    let Some((tex, img_size)) = images.get_image(ui.ctx(), db, &karte.image_path) else {
        painter.text(
            canvas_rect.center(),
            egui::Align2::CENTER_CENTER,
            "Kartenbild konnte nicht geladen werden.",
            egui::FontId::proportional(14.0),
            colors.danger,
        );
        return;
    };

    let aspect_wh = img_size[0] as f32 / img_size[1].max(1) as f32;
    let aspect_hw = img_size[1] as f64 / img_size[0].max(1) as f64;
    let base_w = canvas_rect.width().min(canvas_rect.height() * aspect_wh);
    let base_h = base_w / aspect_wh;

    // Zoom um den Mauszeiger
    if resp.hovered() {
        let scroll = ui.input(|i| i.smooth_scroll_delta.y);
        if scroll.abs() > 0.1 {
            let factor = if scroll > 0.0 { 1.12 } else { 1.0 / 1.12 };
            let old_zoom = state.zoom;
            let new_zoom = (old_zoom * factor).clamp(0.5, 8.0);
            if let Some(hover_pos) = resp.hover_pos() {
                let rel = hover_pos - canvas_rect.center() - state.pan;
                let ratio = new_zoom / old_zoom;
                state.pan = hover_pos - canvas_rect.center() - rel * ratio;
            }
            state.zoom = new_zoom;
        }
    }

    // Panning (im Navigate-Modus oder mit rechter/mittlerer Maustaste)
    if (state.tool == MapTool::Navigate && resp.dragged())
        || resp.dragged_by(egui::PointerButton::Secondary)
        || resp.dragged_by(egui::PointerButton::Middle)
    {
        state.pan += resp.drag_delta();
    }

    let draw_size = egui::vec2(base_w * state.zoom, base_h * state.zoom);
    let img_rect = egui::Rect::from_center_size(canvas_rect.center() + state.pan, draw_size);

    painter.image(
        tex.id(),
        img_rect,
        egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
        egui::Color32::WHITE,
    );

    // Interaktion: Nebel malen / Marker setzen
    if ((resp.clicked() || resp.dragged()) && resp.dragged_by(egui::PointerButton::Primary)
        || resp.clicked_by(egui::PointerButton::Primary))
        && let Some(pos) = resp.interact_pointer_pos()
            && img_rect.contains(pos) {
                let nx = ((pos.x - img_rect.left()) / img_rect.width()).clamp(0.0, 1.0) as f64;
                let ny = ((pos.y - img_rect.top()) / img_rect.height()).clamp(0.0, 1.0) as f64;

                match state.tool {
                    MapTool::FogReveal | MapTool::FogCover => {
                        fog.enabled = true;
                        fog.ops.push(FogOp {
                            x: nx,
                            y: ny,
                            r: state.brush_radius as f64,
                            aufdecken: state.tool == MapTool::FogReveal,
                        });
                        fog_changed = true;
                    }
                    MapTool::PlaceMarker => {
                        if resp.clicked()
                            && let Some(lid) = state.marker_target_loc_id {
                                let mut m = Map::new();
                                m.insert("map_id".into(), Value::from(mid));
                                m.insert("marker_x".into(), Value::from(nx));
                                m.insert("marker_y".into(), Value::from(ny));
                                if db.update_location(lid, &m).is_ok() {
                                    notify("Orts-Marker gesetzt.".into(), true);
                                }
                            }
                    }
                    MapTool::Navigate => {}
                }
            }

    if fog_changed {
        let raw = schreibe_nebel(&FogState {
            enabled: fog.enabled,
            ops: fog.ops.clone(),
        });
        let _ = db.update_map(mid, None, None, Some(&raw));
        if let Some(fog_tex) = images.get_fog_texture(ui.ctx(), &raw, aspect_hw, 155) {
            painter.image(
                fog_tex.id(),
                img_rect,
                egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
                egui::Color32::WHITE,
            );
        }
    } else if fog.enabled
        && let Some(fog_tex) = images.get_fog_texture(ui.ctx(), &karte.fog, aspect_hw, 155) {
            painter.image(
                fog_tex.id(),
                img_rect,
                egui::Rect::from_min_max(egui::pos2(0.0, 0.0), egui::pos2(1.0, 1.0)),
                egui::Color32::WHITE,
            );
        }

    // Alle Marker der Karte zeichnen (SL sieht alle, bekannte farblich hervorgehoben)
    for loc in &locations {
        if loc.map_id != Some(mid) {
            continue;
        }
        let (Some(mx), Some(my)) = (loc.marker_x, loc.marker_y) else {
            continue;
        };
        let p = egui::pos2(
            img_rect.left() + mx as f32 * img_rect.width(),
            img_rect.top() + my as f32 * img_rect.height(),
        );
        let col = if loc.bekannt { colors.accent } else { colors.warning };
        painter.circle_filled(p, 6.0, col);
        painter.circle_stroke(p, 6.0, egui::Stroke::new(1.5, colors.bg));
        painter.text(
            p + egui::vec2(0.0, 10.0),
            egui::Align2::CENTER_TOP,
            &loc.name,
            egui::FontId::proportional(11.5),
            colors.text,
        );
    }
}

fn show_handouts_view(
    ui: &mut egui::Ui,
    state: &mut MapTabState,
    db: &mut KampagneDb,
    images: &mut ImageCache,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    let handouts: Vec<Handout> = db.get_all_handouts().unwrap_or_default();

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            ui.label(egui::RichText::new(format!("{} ({})", t("handoutLibTitle"), handouts.len())).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_handout = Some(HandoutForm::default());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("handouts_list_scroll")
            .show(&mut cols[0], |ui| {
                for h in &handouts {
                    let is_sel = state.selected_handout.as_ref().and_then(|s| s.id) == Some(h.id);
                    if ui.selectable_label(is_sel, &h.title).clicked() {
                        state.selected_handout = Some(HandoutForm::from_model(h));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("handout_edit_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_handout.take() else {
                    ui.label(egui::RichText::new(t("handoutLibPick")).color(colors.text_muted));
                    return;
                };
                let mut keep = true;
                ui.horizontal(|ui| {
                    if ui.button(t("save")).clicked() {
                        let mut m = Map::new();
                        m.insert("title".into(), Value::String(form.title.trim().to_string()));
                        m.insert("text".into(), Value::String(form.text.clone()));
                        m.insert("image_path".into(), Value::String(form.image_path.clone()));
                        let res = match form.id {
                            Some(id) => db.update_handout(id, &m).map(|_| id),
                            None => db.create_handout(&m),
                        };
                        match res {
                            Ok(id) => {
                                form.id = Some(id);
                                notify("Handout gespeichert.".into(), true);
                            }
                            Err(e) => notify(e.to_string(), false),
                        }
                    }
                    if ui.button(t("handoutShow")).clicked() {
                        let payload = serde_json::to_string(&PlayerHandout {
                            title: form.title.clone(),
                            text: form.text.clone(),
                            image_path: form.image_path.clone(),
                        })
                        .unwrap_or_default();
                        if db.set_meta("playerHandout", &payload).is_ok() {
                            notify("Im Spielerfenster angezeigt.".into(), true);
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_handout(id);
                            keep = false;
                        }
                });

                ui.horizontal(|ui| {
                    ui.label(format!("{}:", t("questTitle")));
                    ui.add(egui::TextEdit::singleline(&mut form.title).desired_width(220.0));
                });
                ui.horizontal(|ui| {
                    if ui.button(t("uiImageEmbed")).clicked()
                        && let Some(path) = rfd::FileDialog::new()
                            .add_filter(t("fileFilterImages"), &["png", "jpg", "jpeg", "webp"])
                            .pick_file()
                        {
                            match import_image_as_data_url(&path, BILD_KANTE_HANDOUT) {
                                Ok(url) => match db.speichere_bild(&url) {
                                    Ok(bid) => form.image_path = bild_ref(bid),
                                    Err(e) => notify(e.to_string(), false),
                                },
                                Err(e) => notify(e, false),
                            }
                        }
                    if !form.image_path.is_empty() && ui.small_button(t("uiImageRemove")).clicked() {
                        form.image_path.clear();
                    }
                });
                if !form.image_path.is_empty()
                    && let Some((tex, size)) = images.get_image(ui.ctx(), db, &form.image_path) {
                        let aspect = size[0] as f32 / size[1].max(1) as f32;
                        let w = 220.0;
                        ui.add(egui::Image::new(&tex).fit_to_exact_size(egui::vec2(w, w / aspect)));
                    }
                ui.label(format!("{}:", t("uiTextLabel")));
                ui.add(egui::TextEdit::multiline(&mut form.text).desired_rows(6).desired_width(f32::INFINITY));

                if keep {
                    state.selected_handout = Some(form);
                }
            });
    });
}

fn show_locations_view(
    ui: &mut egui::Ui,
    state: &mut MapTabState,
    db: &mut KampagneDb,
    bestiary: Option<&BestiaryDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) -> Option<Vec<i64>> {
    let locations = db.get_all_locations().unwrap_or_default();
    let templates: Vec<BestiaryTemplate> = bestiary
        .and_then(|b| b.list_templates(&Default::default()).ok())
        .unwrap_or_default();
    let mut spawned: Option<Vec<i64>> = None;

    ui.columns(2, |cols| {
        cols[0].horizontal(|ui| {
            let cnt = locations.len().to_string();
            ui.label(egui::RichText::new(t_params("locationsCount", &[("n", &cnt)])).strong());
            if ui.small_button(t("uiNewShort")).clicked() {
                state.selected_location = Some(LocationForm::empty());
            }
        });
        egui::ScrollArea::vertical()
            .id_salt("locations_list_scroll")
            .show(&mut cols[0], |ui| {
                for l in &locations {
                    let is_sel = state.selected_location.as_ref().and_then(|s| s.id) == Some(l.id);
                    let badge = if l.bekannt { "• " } else { "" };
                    if ui
                        .selectable_label(is_sel, format!("{badge}{} [{}]", l.name, l.loc_type))
                        .clicked()
                    {
                        state.selected_location = Some(LocationForm::from_model(l));
                    }
                }
            });

        egui::ScrollArea::vertical()
            .id_salt("location_editor_scroll")
            .show(&mut cols[1], |ui| {
                let Some(mut form) = state.selected_location.take() else {
                    ui.label(egui::RichText::new(t("mapNoMapLoaded")).color(colors.text_muted));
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
                            m.insert("atmosphere".into(), Value::String(form.atmosphere.clone()));
                            m.insert("type".into(), Value::String(form.loc_type.clone()));
                            m.insert("secrets".into(), Value::String(form.secrets.clone()));
                            m.insert("encounters".into(), json!(form.encounters));
                            m.insert("bekannt".into(), Value::from(if form.bekannt { 1 } else { 0 }));
                            let res = match form.id {
                                Some(id) => db.update_location(id, &m).map(|_| id),
                                None => db.create_location(&m),
                            };
                            match res {
                                Ok(id) => {
                                    form.id = Some(id);
                                    notify("Ort gespeichert.".into(), true);
                                }
                                Err(e) => notify(e.to_string(), false),
                            }
                        }
                    }
                    if let Some(id) = form.id
                        && ui.button(t("delete")).clicked() {
                            let _ = db.delete_location(id);
                            keep = false;
                        }
                });

                ui.checkbox(&mut form.bekannt, t("knownToPlayers"));
                egui::Grid::new("loc_grid").num_columns(2).show(ui, |ui| {
                    ui.label(format!("{}:", t("nameRequiredLabel")));
                    ui.add(egui::TextEdit::singleline(&mut form.name).desired_width(220.0));
                    ui.end_row();
                    ui.label(format!("{}:", t("locType")));
                    egui::ComboBox::from_id_salt("loc_type_cb")
                        .selected_text(t(enum_key(&form.loc_type)))
                        .show_ui(ui, |ui| {
                            for &lt in LOCATION_TYPES {
                                ui.selectable_value(&mut form.loc_type, lt.into(), t(enum_key(lt)));
                            }
                        });
                    ui.end_row();
                });

                ui.label(format!("{}:", t("description")));
                ui.add(egui::TextEdit::multiline(&mut form.description).desired_rows(3).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("uiAtmospherePlayers")));
                ui.add(egui::TextEdit::multiline(&mut form.atmosphere).desired_rows(2).desired_width(f32::INFINITY));
                ui.label(format!("{}:", t("uiSecretsGm")));
                ui.add(egui::TextEdit::multiline(&mut form.secrets).desired_rows(2).desired_width(f32::INFINITY));

                // Begegnungstabelle
                ui.separator();
                ui.horizontal(|ui| {
                    ui.label(egui::RichText::new(t("encTableTitle")).strong());
                    if !form.encounters.is_empty() && ui.button(t("encTableRoll")).clicked() {
                        let kal = db
                            .get_meta(KALENDER_META_KEY)
                            .ok()
                            .flatten()
                            .map(|s| lese_kalender(Some(&s)))
                            .unwrap_or_default();
                        let minuten = kal.enabled.then_some(kal.minuten);
                        if let Some(gew) = waehle_begegnung(&form.encounters, minuten) {
                            if let Some(tpl) = templates.iter().find(|t| t.id == Some(gew.template_id)) {
                                let count = wuerfle_anzahl(&gew.anzahl);
                                let existing: Vec<String> = db
                                    .get_all_npcs()
                                    .unwrap_or_default()
                                    .into_iter()
                                    .map(|n| n.name)
                                    .collect();
                                let entries = build_encounter(
                                    &[EncounterAuswahl { template: tpl, anzahl: count }],
                                    existing.iter().map(String::as_str),
                                );
                                let mut ids = Vec::new();
                                for npc in entries {
                                    let mut m = Map::new();
                                    m.insert("name".into(), Value::String(npc.name));
                                    m.insert("role".into(), Value::String(npc.role));
                                    m.insert("description".into(), Value::String(npc.description));
                                    m.insert("category".into(), Value::String(npc.category));
                                    m.insert("hp_current".into(), Value::from(npc.hp_current));
                                    m.insert("hp_max".into(), Value::from(npc.hp_max));
                                    m.insert("skills".into(), json!(npc.skills));
                                    m.insert("attacks".into(), json!(npc.attacks));
                                    m.insert("specials".into(), Value::String(npc.specials));
                                    if let Ok(nid) = db.create_npc(&m) {
                                        ids.push(nid);
                                    }
                                }
                                if !ids.is_empty() {
                                    spawned = Some(ids);
                                }
                            }
                        } else {
                            notify("Keine passende Begegnung für diese Tageszeit.".into(), false);
                        }
                    }
                });

                let mut rem_enc = None;
                for (i, enc) in form.encounters.iter().enumerate() {
                    let tname = templates
                        .iter()
                        .find(|t| t.id == Some(enc.template_id))
                        .map_or("(Vorlage gelöscht)", |t| t.name.as_str());
                    ui.horizontal(|ui| {
                        ui.label(format!(
                            "{tname} · {} · Gew. {} · {:?}",
                            enc.anzahl, enc.gewicht, enc.zeit
                        ));
                        if ui.small_button("×").clicked() {
                            rem_enc = Some(i);
                        }
                    });
                }
                if let Some(i) = rem_enc {
                    form.encounters.remove(i);
                }
                if !templates.is_empty() {
                    ui.horizontal(|ui| {
                        let sel_t = templates
                            .iter()
                            .find(|t| t.id == Some(form.new_enc_tpl_id))
                            .map_or("Vorlage…", |t| t.name.as_str())
                            .to_string();
                        egui::ComboBox::from_id_salt("loc_enc_tpl")
                            .selected_text(sel_t)
                            .width(140.0)
                            .show_ui(ui, |ui| {
                                for tpl in &templates {
                                    if let Some(tid) = tpl.id {
                                        ui.selectable_value(&mut form.new_enc_tpl_id, tid, &tpl.name);
                                    }
                                }
                            });
                        ui.add(egui::TextEdit::singleline(&mut form.new_enc_anzahl).desired_width(60.0));
                        ui.add(egui::DragValue::new(&mut form.new_enc_gewicht).range(1..=100));
                        if ui.small_button(t("add")).clicked() && form.new_enc_tpl_id > 0 {
                            form.encounters.push(Begegnung {
                                template_id: form.new_enc_tpl_id,
                                anzahl: form.new_enc_anzahl.clone(),
                                gewicht: form.new_enc_gewicht,
                                zeit: form.new_enc_zeit,
                            });
                        }
                    });
                }

                if keep {
                    state.selected_location = Some(form);
                }
            });
    });

    spawned
}
