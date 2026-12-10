//! Spielerfenster (zweiter Viewport für Beamer/zweiten Monitor).
//! Zeigt strikt NUR, was die Gruppe sehen darf: keine SL-Notizen, keine
//! Geheimnisse, keine unbekannten Orte/Fraktionen, nur grobe LP-Balken.

use eframe::egui;
use serde::{Deserialize, Serialize};

use schirmwerk_core::combat::CombatState;
use schirmwerk_core::constants::{Begabung, SCENE_STATUS_ACTIVE};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::fog::{ist_aufgedeckt, lese_nebel};
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::kalender::{beschreibe_zeit, lese_kalender, KALENDER_META_KEY};
use schirmwerk_core::regelwerk::{geistesblitz_max, geistesblitz_rest};
use schirmwerk_core::settings::AppSettings;
use schirmwerk_core::sicherheit::{lese_sicherheit, SICHERHEIT_META_KEY};
use schirmwerk_core::stimmung::stimmung_von;

use crate::image_cache::ImageCache;
use crate::theme::{apply_theme, resolve_dark, PaletteId, ThemeColors};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlayerHandout {
    pub title: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub image_path: String,
}

pub fn lese_player_handout(raw: Option<&str>) -> Option<PlayerHandout> {
    let s = raw?.trim();
    if s.is_empty() {
        return None;
    }
    let h: PlayerHandout = serde_json::from_str(s).ok()?;
    if h.title.trim().is_empty() && h.text.trim().is_empty() && h.image_path.trim().is_empty() {
        return None;
    }
    Some(h)
}

pub(crate) fn hp_stufe(aktuell: i64, max: i64, colors: &ThemeColors) -> (String, f32, egui::Color32) {
    if max <= 0 {
        return (t("playerHpUnknown"), 0.0, colors.text_muted);
    }
    let pct = (aktuell as f32 / max as f32).clamp(0.0, 1.0);
    if pct <= 0.0 {
        (t("playerHpDown"), 0.0, colors.danger)
    } else if pct <= 0.33 {
        (t("playerHpCritical"), pct, colors.danger)
    } else if pct <= 0.66 {
        (t("playerHpWounded"), pct, colors.warning)
    } else {
        (t("playerHpHealthy"), pct, colors.success)
    }
}

pub fn show_player_viewport(
    ctx: &egui::Context,
    open: &mut bool,
    db: Option<&KampagneDb>,
    settings: &AppSettings,
    images: &mut ImageCache,
) {
    if !*open {
        return;
    }

    let vp_id = egui::ViewportId::from_hash_of("schirmwerk_spielerfenster");
    let builder = egui::ViewportBuilder::default()
        .with_title(format!("{} — {}", t("headerAppName"), t("playerTitle")))
        .with_inner_size([1024.0, 720.0]);

    let mut close_requested = false;

    ctx.show_viewport_immediate(vp_id, builder, |vp_ctx, _class| {
        if vp_ctx.input(|i| i.viewport().close_requested()) {
            close_requested = true;
        }

        let palette = PaletteId::from_str(&settings.ui.palette);
        let dark = if settings.ui.player_contrast {
            true
        } else {
            resolve_dark(&settings.ui.theme, vp_ctx)
        };
        let scale = (settings.ui.player_scale as f32 / 100.0).clamp(1.0, 2.5);
        let colors = apply_theme(vp_ctx, palette, dark, settings.ui.font_size * scale);
        let vp_ctx_ro = vp_ctx.clone();

        egui::CentralPanel::default()
            .frame(
                egui::Frame::new()
                    .fill(colors.bg)
                    .inner_margin(egui::Margin::same(18)),
            )
            .show(vp_ctx, |ui| {
                let Some(db) = db else {
                    ui.heading(t("headerAppName"));
                    ui.label(t("playerNoCampaign"));
                    return;
                };

                // X-Karte hat oberste Priorität
                let sicherheit = lese_sicherheit(
                    db.get_meta(SICHERHEIT_META_KEY).ok().flatten().as_deref(),
                );
                if sicherheit.x_karte {
                    egui::Frame::new()
                        .fill(colors.danger)
                        .corner_radius(12)
                        .inner_margin(egui::Margin::same(28))
                        .show(ui, |ui| {
                            ui.centered_and_justified(|ui| {
                                ui.vertical_centered(|ui| {
                                    ui.label(
                                        egui::RichText::new(t("playerXCardHeading"))
                                            .size(34.0)
                                            .strong()
                                            .color(egui::Color32::WHITE),
                                    );
                                    ui.label(
                                        egui::RichText::new(t("playerXCard"))
                                            .size(16.0)
                                            .color(egui::Color32::WHITE),
                                    );
                                });
                            });
                        });
                    return;
                }

                // Kopfleiste: Kampagne, Szene/Stimmung, Spielweltzeit
                let scenes = db.get_all_story_scenes().unwrap_or_default();
                let active_scene = scenes.iter().find(|s| s.status == SCENE_STATUS_ACTIVE);
                let kal = lese_kalender(db.get_meta(KALENDER_META_KEY).ok().flatten().as_deref());

                ui.horizontal(|ui| {
                    ui.heading(egui::RichText::new(db.name()).color(colors.accent));
                    if let Some(sc) = active_scene {
                        let mood = stimmung_von(&sc.mood);
                        let mood_suffix = if mood.is_empty() {
                            String::new()
                        } else {
                            let mood_label = t(&format!("mood_{mood}"));
                            format!(" · {}", t_params("playerMoodPrefix", &[("mood", &mood_label)]))
                        };
                        ui.label(
                            egui::RichText::new(format!("— {}{mood_suffix}", sc.title))
                                .color(colors.text_muted),
                        );
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if kal.enabled {
                            ui.label(
                                egui::RichText::new(beschreibe_zeit(&kal, &|k, p| t_params(k, p)))
                                    .strong()
                                    .color(colors.accent),
                            );
                        }
                    });
                });
                ui.separator();

                // Gezeigtes Handout
                if let Some(handout) =
                    lese_player_handout(db.get_meta("playerHandout").ok().flatten().as_deref())
                {
                    egui::Frame::new()
                        .fill(colors.bg_elevated)
                        .stroke(egui::Stroke::new(2.0, colors.accent))
                        .corner_radius(10)
                        .inner_margin(egui::Margin::same(16))
                        .show(ui, |ui| {
                            ui.heading(egui::RichText::new(&handout.title).color(colors.accent));
                            if !handout.image_path.is_empty()
                                && let Some((tex, size)) =
                                    images.get_image(&vp_ctx_ro, db, &handout.image_path)
                                {
                                    let aspect = size[0] as f32 / size[1].max(1) as f32;
                                    let max_h = 320.0;
                                    let w = (max_h * aspect).min(ui.available_width());
                                    ui.add(
                                        egui::Image::new(&tex)
                                            .fit_to_exact_size(egui::vec2(w, w / aspect)),
                                    );
                                }
                            if !handout.text.trim().is_empty() {
                                ui.add_space(6.0);
                                ui.label(&handout.text);
                            }
                        });
                    ui.add_space(10.0);
                }

                // Aktive Karte mit Nebel & nur bekannten, aufgedeckten Markern
                let maps = db.list_maps().unwrap_or_default();
                let active_map_id = db
                    .get_meta("activeMapId")
                    .ok()
                    .flatten()
                    .and_then(|s| s.parse::<i64>().ok());
                let active_map = active_map_id.and_then(|id| maps.iter().find(|m| m.id == id));

                let combat: Option<CombatState> = db
                    .get_combat_state()
                    .ok()
                    .flatten()
                    .and_then(|v| serde_json::from_value(v).ok())
                    .filter(|c: &CombatState| c.phase == "combat" && !c.participants.is_empty());

                egui::ScrollArea::vertical()
                    .id_salt("player_view_scroll")
                    .show(ui, |ui| {
                        if let Some(karte) = active_map
                            && let Some((tex, size)) =
                                images.get_image(&vp_ctx_ro, db, &karte.image_path)
                            {
                                let aspect_wh = size[0] as f64 / size[1].max(1) as f64;
                                let aspect_hw = size[1] as f64 / size[0].max(1) as f64;
                                let avail_w = ui.available_width();
                                let draw_h = (avail_w / aspect_wh as f32).min(460.0);
                                let draw_w = draw_h * aspect_wh as f32;

                                let (rect, _) = ui.allocate_exact_size(
                                    egui::vec2(draw_w, draw_h),
                                    egui::Sense::hover(),
                                );
                                let painter = ui.painter_at(rect);
                                painter.image(
                                    tex.id(),
                                    rect,
                                    egui::Rect::from_min_max(
                                        egui::pos2(0.0, 0.0),
                                        egui::pos2(1.0, 1.0),
                                    ),
                                    egui::Color32::WHITE,
                                );

                                let nebel = lese_nebel(Some(&karte.fog));
                                if nebel.enabled
                                    && let Some(fog_tex) =
                                        images.get_fog_texture(&vp_ctx_ro, &karte.fog, aspect_hw, 255)
                                    {
                                        painter.image(
                                            fog_tex.id(),
                                            rect,
                                            egui::Rect::from_min_max(
                                                egui::pos2(0.0, 0.0),
                                                egui::pos2(1.0, 1.0),
                                            ),
                                            egui::Color32::WHITE,
                                        );
                                    }

                                // Nur bekannte Orte, und wenn Nebel an: nur aufgedeckte
                                let locations = db.get_all_locations().unwrap_or_default();
                                for loc in locations {
                                    if !loc.bekannt || loc.map_id != Some(karte.id) {
                                        continue;
                                    }
                                    let (Some(mx), Some(my)) = (loc.marker_x, loc.marker_y) else {
                                        continue;
                                    };
                                    if nebel.enabled && !ist_aufgedeckt(&nebel.ops, mx, my, aspect_hw)
                                    {
                                        continue;
                                    }
                                    let pos = egui::pos2(
                                        rect.left() + mx as f32 * rect.width(),
                                        rect.top() + my as f32 * rect.height(),
                                    );
                                    painter.circle_filled(pos, 6.0, colors.accent);
                                    painter.text(
                                        pos + egui::vec2(0.0, 10.0),
                                        egui::Align2::CENTER_TOP,
                                        &loc.name,
                                        egui::FontId::proportional(12.0 * scale),
                                        colors.text,
                                    );
                                }
                                ui.add_space(10.0);
                            }

                        // Aktiver Kampf (grobe LP-Stufe statt Zahl!)
                        if let Some(ref c) = combat {
                            let round_str = c.round.to_string();
                            ui.label(
                                egui::RichText::new(t_params(
                                    "playerCombatRound",
                                    &[("n", &round_str)],
                                ))
                                    .strong()
                                    .color(colors.accent),
                            );
                            for (idx, p) in c.participants.iter().enumerate() {
                                let aktiv = idx == c.current_turn_index;
                                let (stufe, pct, bar_col) = hp_stufe(p.hp_current, p.hp_max, &colors);
                                ui.horizontal(|ui| {
                                    if aktiv {
                                        ui.label(egui::RichText::new(">").strong().color(colors.accent));
                                    }
                                    ui.label(egui::RichText::new(&p.name).strong());
                                    ui.add(
                                        egui::ProgressBar::new(pct)
                                            .fill(bar_col)
                                            .desired_width(140.0)
                                            .text(stufe),
                                    );
                                    if !p.status_effects.is_empty() {
                                        ui.label(
                                            egui::RichText::new(p.status_effects.join(", "))
                                                .small()
                                                .color(colors.text_muted),
                                        );
                                    }
                                });
                            }
                            ui.add_space(10.0);
                        }

                        // Enthüllte Hinweise
                        let revealed_clues: Vec<_> = db
                            .get_all_clues()
                            .unwrap_or_default()
                            .into_iter()
                            .filter(|c| c.revealed)
                            .collect();
                        if !revealed_clues.is_empty() {
                            ui.label(
                                egui::RichText::new(t("playerRevealedClues"))
                                    .strong()
                                    .color(colors.accent),
                            );
                            for cl in &revealed_clues {
                                ui.label(format!("• {} — {}", cl.title, cl.text));
                            }
                            ui.add_space(8.0);
                        }

                        // Geistesblitzpunkte der Spielercharaktere
                        let chars = db.get_all_characters().unwrap_or_default();
                        let gbp_chars: Vec<_> = chars
                            .into_iter()
                            .filter(|c| c.is_player_character)
                            .collect();
                        if !gbp_chars.is_empty() {
                            ui.label(
                                egui::RichText::new(t("playerPartyTitle"))
                                    .strong()
                                    .color(colors.accent),
                            );
                            ui.horizontal_wrapped(|ui| {
                                for c in &gbp_chars {
                                    let max = geistesblitz_max(&c.begabungen);
                                    let rest = geistesblitz_rest(&c.begabungen, &c.geistesblitz_verbraucht);
                                    let sum_rest: i64 = Begabung::ALLE
                                        .iter()
                                        .map(|b| rest.get(b.as_str()).copied().unwrap_or(0))
                                        .sum();
                                    let sum_max: i64 = Begabung::ALLE
                                        .iter()
                                        .map(|b| max.get(b.as_str()).copied().unwrap_or(0))
                                        .sum();
                                    egui::Frame::new()
                                        .fill(colors.bg_elevated)
                                        .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                                        .corner_radius(6)
                                        .inner_margin(egui::Margin::same(8))
                                        .show(ui, |ui| {
                                            ui.label(egui::RichText::new(&c.name).strong());
                                            if sum_max > 0 {
                                                let r_str = sum_rest.to_string();
                                                let m_str = sum_max.to_string();
                                                ui.label(
                                                    egui::RichText::new(t_params(
                                                        "playerGbpCount",
                                                        &[("rest", &r_str), ("max", &m_str)],
                                                    ))
                                                    .small()
                                                    .color(colors.text_muted),
                                                );
                                            }
                                        });
                                }
                            });
                        }
                    });
            });
    });

    if close_requested {
        *open = false;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::theme::{palette_colors, PaletteId};

    #[test]
    fn lese_player_handout_parst_und_verwirft_leeres() {
        assert!(lese_player_handout(None).is_none());
        assert!(lese_player_handout(Some("")).is_none());
        assert!(lese_player_handout(Some("   ")).is_none());
        assert!(lese_player_handout(Some("kein json")).is_none());
        assert!(lese_player_handout(Some(r#"{"title":" ","text":"","imagePath":""}"#)).is_none());

        let h = lese_player_handout(Some(
            r#"{"title":"Brief","text":"Treffpunkt Mitternacht","imagePath":"bild:1"}"#,
        ))
        .unwrap();
        assert_eq!(h.title, "Brief");
        assert_eq!(h.text, "Treffpunkt Mitternacht");
        assert_eq!(h.image_path, "bild:1");
    }

    #[test]
    fn hp_stufe_deckt_alle_bereiche_ohne_zahlen_ab() {
        let colors = palette_colors(PaletteId::Standard, true);

        let (label_unb, pct_unb, col_unb) = hp_stufe(10, 0, &colors);
        assert_eq!(pct_unb, 0.0);
        assert_eq!(col_unb, colors.text_muted);
        assert!(!label_unb.is_empty());

        let (label_ko, pct_ko, col_ko) = hp_stufe(-5, 100, &colors);
        assert_eq!(pct_ko, 0.0);
        assert_eq!(col_ko, colors.danger);
        assert!(!label_ko.contains("100"));

        let (label_krit, pct_krit, col_krit) = hp_stufe(25, 100, &colors);
        assert!((pct_krit - 0.25).abs() < f32::EPSILON);
        assert_eq!(col_krit, colors.danger);
        assert!(!label_krit.contains("25"));

        let (label_verw, pct_verw, col_verw) = hp_stufe(50, 100, &colors);
        assert!((pct_verw - 0.5).abs() < f32::EPSILON);
        assert_eq!(col_verw, colors.warning);
        assert!(!label_verw.contains("50"));

        let (label_ok, pct_ok, col_ok) = hp_stufe(120, 100, &colors);
        assert_eq!(pct_ok, 1.0);
        assert_eq!(col_ok, colors.success);
        assert!(!label_ok.contains("120"));
    }
}
