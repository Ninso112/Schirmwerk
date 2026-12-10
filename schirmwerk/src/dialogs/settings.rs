//! Einstellungsdialog: KI-Anbieter & Modell, Prompt, Darstellung (Theme/Paletten/Sprache),
//! Hotkeys sowie Sicherungen.

use std::collections::BTreeMap;
use std::sync::mpsc;

use eframe::egui;
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::ki_client::{list_models_sync, validate_ollama_endpoint};
use schirmwerk_core::prompt_template::{CUSTOM_PROMPT_TEMPLATE, PROMPT_VARIABLES};
use schirmwerk_core::providers::{finde_provider, PROVIDERS};
use schirmwerk_core::settings::{default_hotkeys, AppSettings, SettingsStore};

use crate::theme::{palette_colors, PaletteId, ThemeColors};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum SettingsTab {
    #[default]
    Api,
    Prompt,
    Appearance,
    Hotkeys,
}

#[derive(Default)]
pub struct SettingsDialogState {
    pub open: bool,
    pub tab: SettingsTab,
    pub draft: AppSettings,
    pub key_inputs: BTreeMap<String, String>,
    pub dirty: bool,
    pub available_models: Vec<String>,
    pub model_filter: String,
    pub connection_status: Option<Result<String, String>>,
    pub models_rx: Option<mpsc::Receiver<Result<Vec<String>, String>>>,
}

impl SettingsDialogState {
    pub fn open_with(&mut self, current: &AppSettings, store: &SettingsStore) {
        self.draft = current.clone();
        self.key_inputs.clear();
        for p in PROVIDERS {
            let k = store
                .resolve_provider_key(current, p.id)
                .unwrap_or_default();
            self.key_inputs.insert(p.id.to_string(), k);
        }
        self.dirty = false;
        self.open = true;
    }
}

pub enum SettingsAction {
    Save {
        settings: AppSettings,
        keys: BTreeMap<String, String>,
    },
}

pub fn show_settings_dialog(
    ctx: &egui::Context,
    state: &mut SettingsDialogState,
    colors: &ThemeColors,
) -> Option<SettingsAction> {
    if !state.open {
        return None;
    }

    let mut action = None;
    let mut open = state.open;

    egui::Window::new(t("tabSettings"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(640.0)
        .default_height(480.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.selectable_value(&mut state.tab, SettingsTab::Api, t("settingsTabApi"));
                ui.selectable_value(&mut state.tab, SettingsTab::Prompt, t("settingsTabPrompt"));
                ui.selectable_value(&mut state.tab, SettingsTab::Appearance, t("settingsTabUI"));
                ui.selectable_value(&mut state.tab, SettingsTab::Hotkeys, t("hotkeyTitle"));
            });
            ui.separator();

            egui::ScrollArea::vertical()
                .id_salt("settings_body_scroll")
                .max_height(380.0)
                .show(ui, |ui| match state.tab {
                    SettingsTab::Api => show_api_tab(ui, state, colors),
                    SettingsTab::Prompt => show_prompt_tab(ui, state, colors),
                    SettingsTab::Appearance => show_appearance_tab(ui, state, colors),
                    SettingsTab::Hotkeys => show_hotkeys_tab(ui, state),
                });

            ui.separator();
            ui.horizontal(|ui| {
                if ui.button(t("save")).clicked() {
                    let mut clean = state.draft.clone();
                    clean.normalize();
                    action = Some(SettingsAction::Save {
                        settings: clean,
                        keys: state.key_inputs.clone(),
                    });
                }
                if ui.button(t("cancel")).clicked() {
                    state.open = false;
                }
            });
        });

    if !open {
        state.open = false;
    }
    if action.is_some() {
        state.open = false;
    }
    action
}

fn show_api_tab(ui: &mut egui::Ui, state: &mut SettingsDialogState, colors: &ThemeColors) {
    ui.label(egui::RichText::new(t("apiBackend")).strong());
    ui.horizontal(|ui| {
        for p in PROVIDERS {
            if ui
                .selectable_label(state.draft.api.api_backend == p.id, p.label)
                .clicked()
            {
                state.draft.api.api_backend = p.id.to_string();
                state.draft.api.model = p.default_model.to_string();
            }
        }
        if ui
            .selectable_label(state.draft.api.api_backend == "ollama", t("backendOllama"))
            .clicked()
        {
            state.draft.api.api_backend = "ollama".to_string();
        }
    });

    ui.add_space(6.0);
    if state.draft.api.api_backend == "ollama" {
        ui.horizontal(|ui| {
            ui.label(format!("{}:", t("ollamaEndpointLabel")));
            ui.add(
                egui::TextEdit::singleline(&mut state.draft.api.ollama_endpoint)
                    .desired_width(300.0),
            );
        });
        if let Err(err) = validate_ollama_endpoint(&state.draft.api.ollama_endpoint) {
            ui.colored_label(colors.danger, err);
        }
    } else if let Some(p) = finde_provider(&state.draft.api.api_backend) {
        let entry = state
            .key_inputs
            .entry(p.id.to_string())
            .or_default();
        ui.horizontal(|ui| {
            ui.label(format!("{}:", t_params("apiKeyFor", &[("provider", p.label)])));
            ui.add(
                egui::TextEdit::singleline(entry)
                    .password(true)
                    .hint_text(p.key_placeholder)
                    .desired_width(280.0),
            );
        });
        ui.label(
            egui::RichText::new(t_params(
                "settingsProviderInfo",
                &[("base", p.base_url), ("url", p.key_url)],
            ))
                .small()
                .color(colors.text_muted),
        );
    }

    // Laufenden Modell-Abruf abholen
    if let Some(rx) = state.models_rx.take() {
        match rx.try_recv() {
            Ok(Ok(models)) => {
                let count = models.len().to_string();
                state.available_models = models;
                state.connection_status = Some(Ok(t_params(
                    "settingsModelsLoadedOk",
                    &[("count", &count)],
                )));
            }
            Ok(Err(err)) => {
                state.connection_status = Some(Err(err));
            }
            Err(mpsc::TryRecvError::Empty) => {
                state.models_rx = Some(rx);
            }
            Err(mpsc::TryRecvError::Disconnected) => {
                state.connection_status = Some(Err(t("settingsRequestCancelled")));
            }
        }
    }

    ui.add_space(8.0);
    egui::Grid::new("api_params_grid").num_columns(2).show(ui, |ui| {
        ui.label(format!("{}:", t("settingsModelLabel")));
        ui.horizontal(|ui| {
            ui.add(egui::TextEdit::singleline(&mut state.draft.api.model).desired_width(240.0));
            let loading = state.models_rx.is_some();
            if ui
                .add_enabled(
                    !loading,
                    egui::Button::new(if loading {
                        t("loading")
                    } else {
                        t("settingsModelsTestButton")
                    }),
                )
                .clicked()
            {
                let backend = state.draft.api.api_backend.clone();
                let key = state
                    .key_inputs
                    .get(&backend)
                    .cloned()
                    .unwrap_or_default();
                let endpoint = state.draft.api.ollama_endpoint.clone();
                let (tx, rx) = mpsc::channel();
                let ctx = ui.ctx().clone();
                state.models_rx = Some(rx);
                state.connection_status = None;
                std::thread::spawn(move || {
                    let res = list_models_sync(&backend, &key, &endpoint);
                    let _ = tx.send(res);
                    ctx.request_repaint();
                });
            }
        });
        ui.end_row();

        ui.label(format!("{}:", t("settingsTemperature")));
        ui.add(egui::Slider::new(&mut state.draft.api.temperature, 0.0..=1.0).step_by(0.05));
        ui.end_row();

        ui.label(format!("{}:", t("settingsMaxTokens")));
        ui.add(egui::DragValue::new(&mut state.draft.api.max_tokens).range(256..=200_000));
        ui.end_row();
    });

    if let Some(ref status) = state.connection_status {
        ui.add_space(4.0);
        match status {
            Ok(msg) => ui.colored_label(colors.success, msg),
            Err(err) => ui.colored_label(colors.danger, err),
        };
    }

    if !state.available_models.is_empty() {
        ui.add_space(6.0);
        ui.horizontal(|ui| {
            ui.label(format!("{}:", t("settingsModelPick")));
            ui.add(
                egui::TextEdit::singleline(&mut state.model_filter)
                    .hint_text(t("settingsFilterPlaceholder"))
                    .desired_width(160.0),
            );
        });
        let q = state.model_filter.trim().to_lowercase();
        egui::ScrollArea::vertical()
            .id_salt("settings_models_scroll")
            .max_height(110.0)
            .show(ui, |ui| {
                for m in &state.available_models {
                    if !q.is_empty() && !m.to_lowercase().contains(&q) {
                        continue;
                    }
                    let selected = state.draft.api.model == *m;
                    if ui.selectable_label(selected, m).clicked() {
                        state.draft.api.model = m.clone();
                    }
                }
            });
    }
}

fn show_prompt_tab(ui: &mut egui::Ui, state: &mut SettingsDialogState, colors: &ThemeColors) {
    ui.checkbox(&mut state.draft.use_custom_prompt, t("useCustomPrompt"));
    if ui.small_button(t("settingsPromptReset")).clicked() {
        state.draft.system_prompt = CUSTOM_PROMPT_TEMPLATE.to_string();
    }
    ui.add_space(4.0);
    ui.add_enabled(
        state.draft.use_custom_prompt,
        egui::TextEdit::multiline(&mut state.draft.system_prompt)
            .desired_width(f32::INFINITY)
            .desired_rows(12),
    );
    ui.add_space(6.0);
    ui.label(
        egui::RichText::new(format!("{}:", t("promptVariables")))
            .small()
            .strong(),
    );
    for var in PROMPT_VARIABLES {
        ui.label(
            egui::RichText::new(format!("{} — {}", var.name, var.description))
                .small()
                .color(colors.text_muted),
        );
    }
}

fn show_appearance_tab(ui: &mut egui::Ui, state: &mut SettingsDialogState, colors: &ThemeColors) {
    ui.label(egui::RichText::new(t("settingsBrightness")).strong());
    ui.horizontal(|ui| {
        ui.selectable_value(&mut state.draft.ui.theme, "dark".into(), t("themeDark"));
        ui.selectable_value(&mut state.draft.ui.theme, "light".into(), t("themeLight"));
        ui.selectable_value(&mut state.draft.ui.theme, "system".into(), t("themeSystem"));
    });

    ui.add_space(8.0);
    ui.label(egui::RichText::new(t("settingsPaletteLabel")).strong());
    egui::Grid::new("palette_grid").num_columns(4).spacing([8.0, 8.0]).show(ui, |ui| {
        let preview_dark = state.draft.ui.theme != "light";
        for (idx, pal) in PaletteId::ALL.iter().enumerate() {
            let pc = palette_colors(*pal, preview_dark);
            let selected = state.draft.ui.palette == pal.as_str();
            let btn = egui::Button::new(
                egui::RichText::new(format!("■ {}", pal.label()))
                    .color(if selected { pc.accent } else { colors.text }),
            )
            .fill(pc.bg_elevated)
            .stroke(egui::Stroke::new(
                if selected { 2.0 } else { 1.0 },
                if selected { pc.accent } else { pc.border_strong },
            ));
            if ui.add(btn).clicked() {
                state.draft.ui.palette = pal.as_str().to_string();
            }
            if (idx + 1) % 4 == 0 {
                ui.end_row();
            }
        }
    });

    ui.add_space(8.0);
    egui::Grid::new("ui_options_grid").num_columns(2).show(ui, |ui| {
        ui.label(format!("{}:", t("fontSize")));
        ui.add(egui::Slider::new(&mut state.draft.ui.font_size, 11.0..=18.0).step_by(1.0));
        ui.end_row();

        ui.label(format!("{}:", t("language")));
        ui.horizontal(|ui| {
            ui.selectable_value(&mut state.draft.locale, "de".into(), "Deutsch");
            ui.selectable_value(&mut state.draft.locale, "en".into(), "English");
        });
        ui.end_row();

        ui.label(format!("{}:", t("backupInterval")));
        ui.add(egui::DragValue::new(&mut state.draft.ui.backup_interval_minutes).range(0..=1440));
        ui.end_row();

        ui.label(format!("{}:", t("settingsPlayerScaleLabel")));
        ui.add(egui::Slider::new(&mut state.draft.ui.player_scale, 100..=250).step_by(10.0));
        ui.end_row();
    });

    ui.checkbox(
        &mut state.draft.ui.player_portraits,
        t("settingsPlayerPortraits"),
    );
    ui.checkbox(
        &mut state.draft.ui.player_contrast,
        t("settingsPlayerContrast"),
    );
}

fn show_hotkeys_tab(ui: &mut egui::Ui, state: &mut SettingsDialogState) {
    let labels = [
        ("search", "hotkeyLabel_search"),
        ("combat", "hotkeyLabel_combat"),
        ("undo", "hotkeyLabel_undo"),
        ("palette", "hotkeyLabel_palette"),
        ("xCard", "hotkeyLabel_xCard"),
        ("quickNote", "hotkeyLabel_quickNote"),
    ];
    egui::Grid::new("hotkeys_grid").num_columns(2).show(ui, |ui| {
        for (key, label_key) in labels {
            let label = t(label_key);
            ui.label(t_params("hotkeyCtrlPrefix", &[("label", &label)]));
            let val = state
                .draft
                .ui
                .hotkeys
                .entry(key.to_string())
                .or_insert_with(|| default_hotkeys().remove(key).unwrap_or_default());
            ui.add(egui::TextEdit::singleline(val).desired_width(120.0));
            ui.end_row();
        }
    });
    ui.add_space(6.0);
    if ui.button(t("hotkeyReset")).clicked() {
        state.draft.ui.hotkeys = default_hotkeys();
    }
}
