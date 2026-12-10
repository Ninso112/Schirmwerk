//! Globale Volltextsuche (FTS5 + Bestiarium) mit direktem Sprung zum Eintrag.

use eframe::egui;
use schirmwerk_core::db::{global_search, BestiaryDb, KampagneDb, SearchResult};
use schirmwerk_core::i18n::t;

use crate::app::AppTab;
use crate::theme::ThemeColors;

#[derive(Debug, Default)]
pub struct SearchDialogState {
    pub open: bool,
    pub query: String,
    pub results: Vec<SearchResult>,
    pub last_query: String,
}

#[derive(Debug, Clone)]
pub struct SprungZiel {
    pub entity_type: String,
    pub id: i64,
}

pub fn tab_for_entity_type(entity_type: &str) -> AppTab {
    match entity_type {
        "characters" => AppTab::Characters,
        "npcs" | "enemy_templates" => AppTab::Enemies,
        "story_scenes" | "plot_hooks" | "quests" | "factions" | "clues" => AppTab::Story,
        "locations" => AppTab::Map,
        "items" => AppTab::Items,
        "sessions" | "notes" => AppTab::Log,
        _ => AppTab::Dashboard,
    }
}

pub fn show_search_dialog(
    ctx: &egui::Context,
    state: &mut SearchDialogState,
    db: Option<&KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    colors: &ThemeColors,
) -> Option<SprungZiel> {
    if !state.open {
        return None;
    }

    let mut open = state.open;
    let mut sprung = None;

    egui::Window::new(t("headerSearch"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(560.0)
        .default_height(420.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            let resp = ui.add(
                egui::TextEdit::singleline(&mut state.query)
                    .hint_text(t("typeAtLeast2"))
                    .desired_width(f32::INFINITY),
            );
            if state.query != state.last_query {
                state.last_query = state.query.clone();
                state.results = global_search(db.map(|d| d.conn()), bestiary, &state.query);
            }
            if state.results.is_empty() && state.query.trim().chars().count() < 2 {
                resp.request_focus();
                ui.add_space(8.0);
                ui.label(egui::RichText::new(t("typeAtLeast2")).color(colors.text_muted));
            } else if state.results.is_empty() {
                ui.add_space(8.0);
                ui.label(egui::RichText::new(t("noResults")).color(colors.text_muted));
            } else {
                ui.add_space(6.0);
                egui::ScrollArea::vertical()
                    .id_salt("search_results_scroll")
                    .max_height(340.0)
                    .show(ui, |ui| {
                        for r in &state.results {
                            egui::Frame::new()
                                .fill(colors.bg_elevated)
                                .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                                .corner_radius(6)
                                .inner_margin(egui::Margin::same(8))
                                .show(ui, |ui| {
                                    ui.horizontal(|ui| {
                                        ui.label(
                                            egui::RichText::new(&r.type_label)
                                                .small()
                                                .strong()
                                                .color(colors.accent),
                                        );
                                        if ui
                                            .link(egui::RichText::new(&r.title).strong())
                                            .clicked()
                                        {
                                            sprung = Some(SprungZiel {
                                                entity_type: r.entity_type.clone(),
                                                id: r.id,
                                            });
                                        }
                                    });
                                    if !r.snippet.is_empty() {
                                        ui.label(
                                            egui::RichText::new(&r.snippet)
                                                .small()
                                                .color(colors.text_muted),
                                        );
                                    }
                                });
                            ui.add_space(4.0);
                        }
                    });
            }
        });

    if sprung.is_some() {
        open = false;
    }
    state.open = open;
    sprung
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tab_for_entity_type_ordnet_alle_entitaeten_zu() {
        assert_eq!(tab_for_entity_type("characters"), AppTab::Characters);
        assert_eq!(tab_for_entity_type("npcs"), AppTab::Enemies);
        assert_eq!(tab_for_entity_type("enemy_templates"), AppTab::Enemies);
        assert_eq!(tab_for_entity_type("story_scenes"), AppTab::Story);
        assert_eq!(tab_for_entity_type("plot_hooks"), AppTab::Story);
        assert_eq!(tab_for_entity_type("quests"), AppTab::Story);
        assert_eq!(tab_for_entity_type("factions"), AppTab::Story);
        assert_eq!(tab_for_entity_type("clues"), AppTab::Story);
        assert_eq!(tab_for_entity_type("locations"), AppTab::Map);
        assert_eq!(tab_for_entity_type("items"), AppTab::Items);
        assert_eq!(tab_for_entity_type("sessions"), AppTab::Log);
        assert_eq!(tab_for_entity_type("notes"), AppTab::Log);
        assert_eq!(tab_for_entity_type("sonstiges"), AppTab::Dashboard);
    }
}
