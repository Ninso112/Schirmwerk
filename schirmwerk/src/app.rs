//! Hauptzustand und Fenstergerüst von Schirmwerk (egui/eframe).

use std::path::PathBuf;
use std::time::{Duration, Instant};

use eframe::egui;
use schirmwerk_core::db::{BestiaryDb, CampaignManager, KampagneDb};
use schirmwerk_core::i18n::{set_locale_code, t, t_params};
use schirmwerk_core::kalender::{beschreibe_zeit, lese_kalender, KALENDER_META_KEY};
use schirmwerk_core::regelwerk_text::RegelwerkText;
use schirmwerk_core::settings::{AppSettings, SettingsStore};
use schirmwerk_core::sicherheit::{lese_sicherheit, SICHERHEIT_META_KEY};

use crate::chat_panel::{show_chat_panel, ChatPanelState, ChatThread};
use crate::dialogs::abend_abschluss::{show_abend_abschluss_dialog, AbendAbschlussState};
use crate::dialogs::campaign::{show_campaign_dialog, CampaignAction, CampaignDialogState};
use crate::dialogs::combat::{show_combat_dialog, CombatDialogState};
use crate::dialogs::palette::{
    show_command_palette, show_quick_note_dialog, CommandPaletteState, PaletteAction,
    QuickNoteState,
};
use crate::dialogs::search::{show_search_dialog, tab_for_entity_type, SearchDialogState, SprungZiel};
use crate::dialogs::settings::{show_settings_dialog, SettingsAction, SettingsDialogState};
use crate::pinnwand::{show_pinnwand_panel, PinnwandState};
use crate::tabs::characters::{show_characters_tab, CharacterForm, CharactersTabState};
use crate::tabs::dashboard::{show_dashboard_tab, DashboardTabState};
use crate::tabs::dice::{show_dice_tab, DiceTabState};
use crate::tabs::enemies::{show_enemies_tab, EnemiesTabState, NpcForm};
use crate::tabs::items::{show_items_tab, ItemForm, ItemsTabState};
use crate::tabs::log::{show_log_tab, LogSubTab, LogTabState, NoteForm, SessionForm};
use crate::tabs::map_locations::{show_map_tab, LocationForm, MapTabState};
use crate::tabs::story::{
    show_story_tab, FactionForm, QuestForm, SceneForm, StorySubTab, StoryTabState,
};
use crate::theme::{apply_theme, resolve_dark, PaletteId, ThemeColors};
use crate::image_cache::ImageCache;
use crate::player_window::{lese_player_handout, show_player_viewport};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppTab {
    Dashboard,
    Story,
    Dice,
    Characters,
    Enemies,
    Items,
    Map,
    Log,
}

impl AppTab {
    pub const ALL: [AppTab; 8] = [
        AppTab::Dashboard,
        AppTab::Story,
        AppTab::Dice,
        AppTab::Characters,
        AppTab::Enemies,
        AppTab::Items,
        AppTab::Map,
        AppTab::Log,
    ];

    pub fn from_cli_name(s: &str) -> Option<Self> {
        match s.trim().to_lowercase().as_str() {
            "dashboard" => Some(AppTab::Dashboard),
            "story" => Some(AppTab::Story),
            "dice" | "wuerfel" => Some(AppTab::Dice),
            "characters" | "charaktere" => Some(AppTab::Characters),
            "enemies" | "gegner" => Some(AppTab::Enemies),
            "items" | "gegenstaende" => Some(AppTab::Items),
            "map" | "karte" => Some(AppTab::Map),
            "log" => Some(AppTab::Log),
            _ => None,
        }
    }

    pub const fn i18n_key(self) -> &'static str {
        match self {
            AppTab::Dashboard => "tabDashboard",
            AppTab::Story => "tabStory",
            AppTab::Dice => "tabDice",
            AppTab::Characters => "tabCharacters",
            AppTab::Enemies => "tabEnemies",
            AppTab::Items => "tabItems",
            AppTab::Map => "tabMap",
            AppTab::Log => "tabLog",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ToastKind {
    Info,
    Success,
    Error,
}

#[derive(Debug, Clone)]
pub struct ToastMessage {
    pub text: String,
    pub kind: ToastKind,
    pub created_at: Instant,
}

pub struct SchirmwerkApp {
    pub fm: CampaignManager,
    pub settings_store: SettingsStore,
    pub settings: AppSettings,
    pub db: Option<KampagneDb>,
    pub bestiary: Option<BestiaryDb>,
    pub active_campaign: String,
    pub active_tab: AppTab,
    pub chat_collapsed: bool,
    pub chat_width: f32,
    pub campaign_dialog: CampaignDialogState,
    pub combat_dialog: CombatDialogState,
    pub search_dialog: SearchDialogState,
    pub settings_dialog: SettingsDialogState,
    pub abend_dialog: AbendAbschlussState,
    pub palette: CommandPaletteState,
    pub quick_note: QuickNoteState,
    pub dashboard_tab: DashboardTabState,
    pub dice_tab: DiceTabState,
    pub characters_tab: CharactersTabState,
    pub enemies_tab: EnemiesTabState,
    pub story_tab: StoryTabState,
    pub items_tab: ItemsTabState,
    pub map_tab: MapTabState,
    pub log_tab: LogTabState,
    pub chat_panel: ChatPanelState,
    pub pinnwand: PinnwandState,
    pub rules: RegelwerkText,
    pub images: ImageCache,
    pub player_open: bool,
    pub last_auto_backup: Instant,
    pub toast: Option<ToastMessage>,
    pub screenshot_path: Option<PathBuf>,
    pub screenshot_requested: bool,
    pub frame_count: u64,
}

impl SchirmwerkApp {
    pub fn new(
        user_data_dir: PathBuf,
        screenshot_path: Option<PathBuf>,
        initial_tab: Option<AppTab>,
    ) -> Self {
        let fm = CampaignManager::new(&user_data_dir);
        let settings_store = SettingsStore::new(&user_data_dir);
        let settings = settings_store.load();
        set_locale_code(&settings.locale);

        let active_campaign = settings.last_campaign.clone();
        let db = KampagneDb::open(&fm.db_path(&active_campaign), &active_campaign).ok();
        let bestiary = BestiaryDb::open(&fm.bestiary_path()).ok();
        let rules = RegelwerkText::lade_standard();

        Self {
            fm,
            settings_store,
            settings,
            db,
            bestiary,
            active_campaign,
            active_tab: initial_tab.unwrap_or(AppTab::Dashboard),
            chat_collapsed: false,
            chat_width: 340.0,
            campaign_dialog: CampaignDialogState::default(),
            combat_dialog: CombatDialogState::default(),
            search_dialog: SearchDialogState::default(),
            settings_dialog: SettingsDialogState::default(),
            abend_dialog: AbendAbschlussState::default(),
            palette: CommandPaletteState::default(),
            quick_note: QuickNoteState::default(),
            dashboard_tab: DashboardTabState::default(),
            dice_tab: DiceTabState::default(),
            characters_tab: CharactersTabState::default(),
            enemies_tab: EnemiesTabState::default(),
            story_tab: StoryTabState::default(),
            items_tab: ItemsTabState::default(),
            map_tab: MapTabState::default(),
            log_tab: LogTabState::default(),
            chat_panel: ChatPanelState::default(),
            pinnwand: PinnwandState::default(),
            rules,
            images: ImageCache::default(),
            player_open: false,
            last_auto_backup: Instant::now(),
            toast: None,
            screenshot_path,
            screenshot_requested: false,
            frame_count: 0,
        }
    }

    pub fn notify(&mut self, text: impl Into<String>, kind: ToastKind) {
        self.toast = Some(ToastMessage {
            text: text.into(),
            kind,
            created_at: Instant::now(),
        });
    }

    fn reset_campaign_ui_state(&mut self) {
        self.chat_panel.invalidate();
        self.combat_dialog.open = false;
        self.characters_tab.selected = None;
        self.enemies_tab.selected = None;
        self.story_tab.selected_scene = None;
        self.story_tab.selected_quest = None;
        self.story_tab.selected_faction = None;
        self.items_tab.selected = None;
        self.map_tab.selected_location = None;
        self.log_tab.selected_session = None;
        self.log_tab.selected_note = None;
    }

    fn switch_campaign(&mut self, name: &str) {
        let path = self.fm.db_path(name);
        // Alte Verbindung schließen, bevor die neue aktiv wird.
        self.db = None;
        match KampagneDb::open(&path, name) {
            Ok(neu) => {
                self.db = Some(neu);
                self.active_campaign = name.to_string();
                self.settings.last_campaign = name.to_string();
                let _ = self.settings_store.save(&self.settings);
                self.reset_campaign_ui_state();
                self.campaign_dialog.refresh(&self.fm, &self.active_campaign);
                self.notify(
                    t_params("campaignLoaded", &[("name", name)]),
                    ToastKind::Success,
                );
            }
            Err(err) => {
                self.notify(err.to_string(), ToastKind::Error);
            }
        }
    }

    fn handle_campaign_action(&mut self, action: CampaignAction) {
        match action {
            CampaignAction::Switch(name) => self.switch_campaign(&name),
            CampaignAction::Create { name, vorlage } => match self.fm.create_campaign(&name) {
                Ok(safe) => {
                    self.db = None;
                    match KampagneDb::open(&self.fm.db_path(&safe), &safe) {
                        Ok(mut neu) => {
                            if !vorlage.is_empty() {
                                let _ = neu.spiele_vorlage_ein(&vorlage);
                            }
                            self.db = Some(neu);
                            self.active_campaign = safe.clone();
                            self.settings.last_campaign = safe.clone();
                            let _ = self.settings_store.save(&self.settings);
                            self.reset_campaign_ui_state();
                            self.campaign_dialog.refresh(&self.fm, &self.active_campaign);
                            self.notify(
                                t_params("campaignCreated", &[("name", &safe)]),
                                ToastKind::Success,
                            );
                        }
                        Err(e) => self.notify(e.to_string(), ToastKind::Error),
                    }
                }
                Err(e) => self.notify(e.to_string(), ToastKind::Error),
            },
            CampaignAction::Delete(name) => match self.fm.delete_campaign(&name) {
                Ok(safe) => {
                    self.campaign_dialog.refresh(&self.fm, &self.active_campaign);
                    self.notify(
                        t_params("campaignDeleted", &[("name", &safe)]),
                        ToastKind::Success,
                    );
                }
                Err(e) => self.notify(e.to_string(), ToastKind::Error),
            },
            CampaignAction::Export(name) => {
                if let Some(dest) = rfd::FileDialog::new()
                    .set_file_name(format!("{name}.db"))
                    .add_filter("Schirmwerk-Kampagne", &["db", "schirmwerk"])
                    .save_file()
                {
                    let conn = if name == self.active_campaign {
                        self.db.as_ref().map(|d| d.conn())
                    } else {
                        None
                    };
                    match self.fm.export_campaign(&name, &dest, conn) {
                        Ok(p) => self.notify(
                            t_params("campaignExported", &[("path", &p.display().to_string())]),
                            ToastKind::Success,
                        ),
                        Err(e) => self.notify(
                            t_params("campaignExportFailed", &[("message", &e.to_string())]),
                            ToastKind::Error,
                        ),
                    }
                }
            }
            CampaignAction::Import => {
                if let Some(src) = rfd::FileDialog::new()
                    .add_filter("Schirmwerk-Kampagne", &["db", "schirmwerk"])
                    .pick_file()
                {
                    let stem = src
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or("Import")
                        .to_string();
                    match self.fm.import_campaign(&src, &stem) {
                        Ok(name) => {
                            self.switch_campaign(&name);
                            self.notify(
                                t_params("campaignImported", &[("name", &name)]),
                                ToastKind::Success,
                            );
                        }
                        Err(e) => self.notify(
                            t_params("campaignImportFailed", &[("message", &e.to_string())]),
                            ToastKind::Error,
                        ),
                    }
                }
            }
            CampaignAction::CreateBackup(name) => {
                let conn = if name == self.active_campaign {
                    self.db.as_ref().map(|d| d.conn())
                } else {
                    None
                };
                match self.fm.create_backup(&name, conn) {
                    Ok(Some(p)) => {
                        self.fm.prune_backups(&name, 10);
                        self.campaign_dialog.refresh(&self.fm, &self.active_campaign);
                        self.notify(
                            t_params("backupCreated", &[("path", &p.display().to_string())]),
                            ToastKind::Success,
                        );
                    }
                    Ok(None) => self.notify("Keine Datenbankdatei vorhanden.", ToastKind::Error),
                    Err(e) => self.notify(e.to_string(), ToastKind::Error),
                }
            }
            CampaignAction::RestoreBackup(backup) => {
                let name = self.active_campaign.clone();
                // Vor dem Zurückspielen schließen, damit kein WAL-Rest überschreibt.
                self.db = None;
                match self.fm.restore_backup(&name, &backup.path) {
                    Ok(_) => {
                        self.switch_campaign(&name);
                        self.notify(
                            t_params("backupRestored", &[("name", &backup.name)]),
                            ToastKind::Success,
                        );
                    }
                    Err(e) => {
                        self.switch_campaign(&name);
                        self.notify(e.to_string(), ToastKind::Error);
                    }
                }
            }
            CampaignAction::SendAdventureChunk(prompt) => {
                self.chat_collapsed = false;
                self.chat_panel
                    .queue_prompt(Some(ChatThread::Vorbereitung), prompt);
                self.notify("Abenteuer-Teil an KI-Chat (Vorbereitung) gesendet.", ToastKind::Info);
            }
        }
    }

    fn toggle_x_card(&mut self) {
        let Some(ref db) = self.db else {
            return;
        };
        let mut sich = lese_sicherheit(
            db.get_meta(SICHERHEIT_META_KEY).ok().flatten().as_deref(),
        );
        sich.x_karte = !sich.x_karte;
        let _ = db.set_meta(SICHERHEIT_META_KEY, &schirmwerk_core::sicherheit::schreibe_sicherheit(&sich));
        self.notify(
            if sich.x_karte {
                "X-Karte ausgelöst — Pause im Spielerfenster."
            } else {
                "X-Karte zurückgesetzt."
            },
            ToastKind::Info,
        );
    }

    fn handle_hotkeys(&mut self, ctx: &egui::Context) {
        let wants_text = ctx.egui_wants_keyboard_input();
        let (ctrl, shift) = ctx.input(|i| (i.modifiers.ctrl || i.modifiers.mac_cmd, i.modifiers.shift));
        if !ctrl {
            return;
        }

        let hotkeys = self.settings.ui.hotkeys.clone();
        let tab_prefix = hotkeys
            .get("tabPrefix")
            .map(String::as_str)
            .unwrap_or("Digit");
        if tab_prefix == "Digit" {
            for (idx, key) in [
                egui::Key::Num1,
                egui::Key::Num2,
                egui::Key::Num3,
                egui::Key::Num4,
                egui::Key::Num5,
                egui::Key::Num6,
                egui::Key::Num7,
                egui::Key::Num8,
            ]
            .into_iter()
            .enumerate()
            {
                if ctx.input(|i| i.key_pressed(key))
                    && let Some(&tab) = AppTab::ALL.get(idx) {
                        self.active_tab = tab;
                    }
            }
        }

        if let Some(k) = hotkeys.get("palette").and_then(|s| key_from_code(s))
            && ctx.input(|i| i.key_pressed(k)) {
                self.palette.open = !self.palette.open;
                if self.palette.open {
                    self.palette.focus_requested = true;
                    self.palette.rules_results = None;
                }
            }
        if let Some(k) = hotkeys.get("search").and_then(|s| key_from_code(s))
            && ctx.input(|i| i.key_pressed(k)) {
                self.search_dialog.open = true;
            }
        if let Some(k) = hotkeys.get("combat").and_then(|s| key_from_code(s))
            && ctx.input(|i| i.key_pressed(k))
                && let Some(ref db) = self.db {
                    self.combat_dialog.open_with_preselect(db, &[]);
                }
        if let Some(k) = hotkeys.get("quickNote").and_then(|s| key_from_code(s))
            && ctx.input(|i| i.key_pressed(k)) {
                self.quick_note.open = true;
                self.quick_note.focus_requested = true;
            }
        if !wants_text {
            if let Some(k) = hotkeys.get("xCard").and_then(|s| key_from_code(s))
                && ctx.input(|i| i.key_pressed(k)) {
                    self.toggle_x_card();
                }
            if let Some(k) = hotkeys.get("undo").and_then(|s| key_from_code(s))
                && ctx.input(|i| i.key_pressed(k))
                    && let Some(ref db) = self.db {
                        if shift {
                            let target = db
                                .list_changelog(50)
                                .ok()
                                .and_then(|v| {
                                    v.into_iter().find(|e| e.action.as_deref() == Some("undo"))
                                });
                            if let Some(entry) = target {
                                match db.redo_changelog_entry(entry.id) {
                                    Ok(r) if r.ok => self.notify("Änderung wiederhergestellt.", ToastKind::Success),
                                    Ok(r) => self.notify(r.message.unwrap_or_else(|| "Redo fehlgeschlagen.".into()), ToastKind::Error),
                                    Err(e) => self.notify(e.to_string(), ToastKind::Error),
                                }
                            }
                        } else {
                            let target = db
                                .list_changelog(50)
                                .ok()
                                .and_then(|v| {
                                    v.into_iter().find(|e| e.action.as_deref() != Some("undo"))
                                });
                            if let Some(entry) = target {
                                match db.undo_changelog_entry(entry.id) {
                                    Ok(r) if r.ok => self.notify("Letzte Änderung rückgängig gemacht.", ToastKind::Success),
                                    Ok(r) => self.notify(r.message.unwrap_or_else(|| "Undo fehlgeschlagen.".into()), ToastKind::Error),
                                    Err(e) => self.notify(e.to_string(), ToastKind::Error),
                                }
                            }
                        }
                    }
        }
    }

    fn maybe_auto_backup(&mut self) {
        let mins = self.settings.ui.backup_interval_minutes;
        if mins == 0 {
            return;
        }
        if self.last_auto_backup.elapsed() >= Duration::from_secs(u64::from(mins) * 60) {
            self.last_auto_backup = Instant::now();
            if let Some(ref db) = self.db
                && let Ok(Some(_)) = self.fm.create_backup(&self.active_campaign, Some(db.conn())) {
                    self.fm.prune_backups(&self.active_campaign, 10);
                }
        }
    }

    fn handle_settings_action(&mut self, action: SettingsAction) {
        match action {
            SettingsAction::Save { settings, keys } => {
                self.settings = settings;
                set_locale_code(&self.settings.locale);
                for (provider_id, val) in keys {
                    let _ = self
                        .settings_store
                        .set_provider_key(&mut self.settings, &provider_id, &val);
                }
                if let Err(e) = self.settings_store.save(&self.settings) {
                    self.notify(e.to_string(), ToastKind::Error);
                } else {
                    self.notify(t("settingsSaved"), ToastKind::Success);
                }
            }
        }
    }

    fn handle_screenshot(&mut self, ctx: &egui::Context) {
        self.frame_count = self.frame_count.saturating_add(1);
        if let Some(path) = self.screenshot_path.clone() {
            if self.frame_count >= 12 && !self.screenshot_requested {
                self.screenshot_requested = true;
                ctx.request_screenshot(move |image| {
                    let [w, h] = image.resolution().map(|n| n as u32);
                    let saved = image::save_buffer(
                        &path,
                        image.as_raw(),
                        w,
                        h,
                        image::ExtendedColorType::Rgba8,
                    );
                    if let Err(err) = &saved {
                        eprintln!("Screenshot konnte nicht gespeichert werden: {err}");
                    }
                    std::process::exit(saved.is_err() as i32);
                });
            }
            ctx.request_repaint();
        }
    }

    fn draw_header(&mut self, ui: &mut egui::Ui, colors: &ThemeColors) {
        egui::Panel::top("app_header")
            .frame(
                egui::Frame::new()
                    .fill(colors.bg_subtle)
                    .inner_margin(egui::Margin::symmetric(14, 8))
                    .stroke(egui::Stroke::new(1.0, colors.border_subtle)),
            )
            .show(ui, |ui| {
                // Zeile 1: Titel & Untertitel links, Kampagne & Einstellungen rechts
                ui.horizontal(|ui| {
                    ui.label(
                        egui::RichText::new(t("headerAppName"))
                            .heading()
                            .strong()
                            .color(colors.accent),
                    );
                    ui.label(
                        egui::RichText::new(format!("— {}", t("headerSubtitle")))
                            .small()
                            .color(colors.text_muted),
                    );

                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if ui.button(t("headerSettings")).clicked() {
                            self.settings_dialog
                                .open_with(&self.settings, &self.settings_store);
                        }
                        if ui
                            .button(t_params(
                                "headerCampaignBadge",
                                &[("name", &self.active_campaign)],
                            ))
                            .on_hover_text(t_params(
                                "headerCampaignTitle",
                                &[("name", &self.active_campaign)],
                            ))
                            .clicked()
                        {
                            self.campaign_dialog
                                .refresh(&self.fm, &self.active_campaign);
                            self.campaign_dialog.open = true;
                        }
                    });
                });

                ui.add_space(4.0);

                // Zeile 2: Werkzeuge links (umbrechend), Spielwelt-Kalender rechts
                ui.horizontal_wrapped(|ui| {
                    if ui
                        .button(t("headerCombat"))
                        .on_hover_text(t("headerCombatTitle"))
                        .clicked()
                    {
                        if let Some(ref db) = self.db {
                            self.combat_dialog.open_with_preselect(db, &[]);
                        } else {
                            self.notify(t("playerNoCampaign"), ToastKind::Error);
                        }
                    }
                    let player_lbl = if self.player_open {
                        t("headerPlayerClose")
                    } else {
                        t("headerPlayer")
                    };
                    if ui
                        .selectable_label(self.player_open, player_lbl)
                        .on_hover_text(t("headerPlayerTitle"))
                        .clicked()
                    {
                        self.player_open = !self.player_open;
                    }
                    if ui
                        .button(t("eveningTitle"))
                        .on_hover_text(t("eveningButtonTitle"))
                        .clicked()
                        && let Some(ref db) = self.db
                    {
                        self.abend_dialog.open_for(db);
                    }
                    if ui
                        .button(t("hotkeyLabel_palette"))
                        .on_hover_text(t("uiPaletteTooltip"))
                        .clicked()
                    {
                        self.palette.open = true;
                        self.palette.focus_requested = true;
                    }
                    if ui
                        .button(t("headerSearch"))
                        .on_hover_text(t("headerSearchTitle"))
                        .clicked()
                    {
                        self.search_dialog.open = true;
                    }
                    let handout_aktiv = self
                        .db
                        .as_ref()
                        .and_then(|d| d.get_meta("playerHandout").ok().flatten())
                        .and_then(|s| lese_player_handout(Some(&s)))
                        .is_some();
                    if handout_aktiv
                        && ui.button(t("handoutClear")).clicked()
                        && let Some(ref db) = self.db
                    {
                        let _ = db.set_meta("playerHandout", "");
                    }

                    if let Some(ref db) = self.db
                        && let Ok(raw) = db.get_meta(KALENDER_META_KEY)
                    {
                        let kal = lese_kalender(raw.as_deref());
                        if kal.enabled {
                            ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                let text = beschreibe_zeit(&kal, &|k, p| t_params(k, p));
                                if ui
                                    .button(egui::RichText::new(text).color(colors.accent))
                                    .clicked()
                                {
                                    self.active_tab = AppTab::Dashboard;
                                }
                            });
                        }
                    }
                });
            });
    }

    fn draw_tab_bar(&mut self, ui: &mut egui::Ui, colors: &ThemeColors) {
        egui::Panel::top("app_tabbar")
            .frame(
                egui::Frame::new()
                    .fill(colors.bg_elevated)
                    .inner_margin(egui::Margin::symmetric(14, 6))
                    .stroke(egui::Stroke::new(1.0, colors.border_subtle)),
            )
            .show(ui, |ui| {
                ui.horizontal_wrapped(|ui| {
                    for tab in AppTab::ALL {
                        let selected = self.active_tab == tab;
                        let label = t(tab.i18n_key());
                        let text = egui::RichText::new(label).color(if selected {
                            colors.accent
                        } else {
                            colors.text
                        });
                        if ui.selectable_label(selected, text).clicked() {
                            self.active_tab = tab;
                        }
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        let chat_title = t("chatTitle");
                        let chat_label = if self.chat_collapsed {
                            format!("<< {chat_title}")
                        } else {
                            format!("{chat_title} >>")
                        };
                        if ui.small_button(chat_label).clicked() {
                            self.chat_collapsed = !self.chat_collapsed;
                        }
                        if ui
                            .selectable_label(self.pinnwand.open, t("pinboardTitle"))
                            .clicked()
                        {
                            self.pinnwand.open = !self.pinnwand.open;
                        }
                    });
                });
            });
    }

    fn draw_chat_panel(&mut self, ui: &mut egui::Ui, colors: &ThemeColors) {
        let ctx = ui.ctx().clone();
        let actions = show_chat_panel(
            &ctx,
            ui,
            &mut self.chat_panel,
            &mut self.chat_width,
            self.chat_collapsed,
            self.db.as_mut(),
            self.bestiary.as_ref(),
            &self.rules,
            &self.settings,
            &self.settings_store,
            colors,
        );
        if let Some((msg, ok)) = actions.toast {
            self.notify(msg, if ok { ToastKind::Success } else { ToastKind::Error });
        }
        if actions.open_changelog {
            self.active_tab = AppTab::Log;
            self.log_tab.sub = LogSubTab::Changelog;
        }
        if let Some(sprung) = actions.jump {
            self.jump_to_entity(sprung);
        }
    }

    fn jump_to_entity(&mut self, sprung: SprungZiel) {
        self.active_tab = tab_for_entity_type(&sprung.entity_type);
        if let Some(ref db) = self.db {
            match sprung.entity_type.as_str() {
                "characters" => {
                    if let Some(c) = db
                        .get_all_characters()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.characters_tab.selected = Some(CharacterForm::from_model(&c));
                    }
                }
                "npcs" => {
                    if let Some(n) = db
                        .get_all_npcs()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.enemies_tab.selected = Some(NpcForm::from_model(&n));
                    }
                }
                "enemy_templates" => {
                    self.enemies_tab.bestiary_dialog.open = true;
                }
                "story_scenes" => {
                    self.story_tab.sub = StorySubTab::Scenes;
                    if let Some(s) = db
                        .get_all_story_scenes()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.story_tab.selected_scene = Some(SceneForm::from_model(&s));
                    }
                }
                "plot_hooks" => self.story_tab.sub = StorySubTab::Hooks,
                "quests" => {
                    self.story_tab.sub = StorySubTab::Quests;
                    if let Some(q) = db
                        .get_all_quests()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.story_tab.selected_quest = Some(QuestForm::from_model(&q));
                    }
                }
                "factions" => {
                    self.story_tab.sub = StorySubTab::Factions;
                    if let Some(f) = db
                        .get_all_factions()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.story_tab.selected_faction = Some(FactionForm::from_model(&f));
                    }
                }
                "clues" => {
                    self.story_tab.sub = StorySubTab::Clues;
                }
                "locations" => {
                    if let Some(l) = db
                        .get_all_locations()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.map_tab.selected_location = Some(LocationForm::from_model(&l));
                    }
                }
                "items" => {
                    if let Some(i) = db
                        .get_all_items()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.items_tab.selected = Some(ItemForm::from_model(&i));
                    }
                }
                "sessions" => {
                    self.log_tab.sub = LogSubTab::Sessions;
                    if let Some(s) = db
                        .get_all_sessions()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.log_tab.selected_session = Some(SessionForm::from_model(&s));
                    }
                }
                "notes" => {
                    self.log_tab.sub = LogSubTab::Notes;
                    if let Some(n) = db
                        .get_all_notes()
                        .ok()
                        .and_then(|v| v.into_iter().find(|x| x.id == sprung.id))
                    {
                        self.log_tab.selected_note = Some(NoteForm::from_model(&n));
                    }
                }
                _ => {}
            }
        }
    }

    fn draw_main_content(&mut self, ui: &mut egui::Ui, colors: &ThemeColors) {
        egui::CentralPanel::default()
            .frame(
                egui::Frame::new()
                    .fill(colors.bg)
                    .inner_margin(egui::Margin::same(16)),
            )
            .show(ui, |ui| {
                ui.heading(
                    egui::RichText::new(t(self.active_tab.i18n_key()))
                        .color(colors.accent),
                );
                ui.separator();

                let mut pending_toast: Option<(String, ToastKind)> = None;
                let mut notify = |msg: String, ok: bool| {
                    pending_toast = Some((msg, if ok { ToastKind::Success } else { ToastKind::Error }));
                };

                let mut spawned_encounter: Option<Vec<i64>> = None;

                match self.active_tab {
                    AppTab::Dice => {
                        show_dice_tab(ui, &mut self.dice_tab, self.db.as_mut(), colors, &mut notify);
                    }
                    AppTab::Characters => {
                        show_characters_tab(
                            ui,
                            &mut self.characters_tab,
                            self.db.as_mut(),
                            colors,
                            &mut notify,
                        );
                    }
                    AppTab::Enemies => {
                        spawned_encounter = show_enemies_tab(
                            ui,
                            &mut self.enemies_tab,
                            self.db.as_mut(),
                            self.bestiary.as_mut(),
                            colors,
                            &mut notify,
                        );
                    }
                    AppTab::Story => {
                        show_story_tab(ui, &mut self.story_tab, self.db.as_mut(), colors, &mut notify);
                    }
                    AppTab::Items => {
                        show_items_tab(
                            ui,
                            &mut self.items_tab,
                            self.db.as_mut(),
                            self.bestiary.as_mut(),
                            colors,
                            &mut notify,
                        );
                    }
                    AppTab::Map => {
                        spawned_encounter = show_map_tab(
                            ui,
                            &mut self.map_tab,
                            self.db.as_mut(),
                            self.bestiary.as_ref(),
                            &mut self.images,
                            colors,
                            &mut notify,
                        );
                    }
                    AppTab::Log => {
                        show_log_tab(ui, &mut self.log_tab, self.db.as_mut(), colors, &mut notify);
                    }
                    AppTab::Dashboard => {
                        let dash_actions = show_dashboard_tab(
                            ui,
                            &mut self.dashboard_tab,
                            self.db.as_mut(),
                            colors,
                            &mut notify,
                        );
                        if dash_actions.open_evening_close
                            && let Some(ref db) = self.db {
                                self.abend_dialog.open_for(db);
                            }
                        if let Some(prompt) = dash_actions.ask_ai {
                            self.chat_collapsed = false;
                            self.chat_panel.queue_prompt(Some(ChatThread::Spiel), prompt);
                        }
                        if let Some(sprung) = dash_actions.jump {
                            self.jump_to_entity(sprung);
                        }
                    }
                }

                if let Some((msg, kind)) = pending_toast {
                    self.notify(msg, kind);
                }
                if let Some(ids) = spawned_encounter
                    && let Some(ref db) = self.db {
                        self.combat_dialog.open_with_preselect(db, &ids);
                    }
            });
    }

    fn draw_toast(&mut self, ctx: &egui::Context, colors: &ThemeColors) {
        let Some(ref toast) = self.toast else {
            return;
        };
        if toast.created_at.elapsed() > Duration::from_secs(4) {
            self.toast = None;
            return;
        }
        let accent = match toast.kind {
            ToastKind::Info => colors.accent,
            ToastKind::Success => colors.success,
            ToastKind::Error => colors.danger,
        };
        egui::Area::new(egui::Id::unique("toast_area"))
            .anchor(egui::Align2::RIGHT_BOTTOM, [-16.0, -16.0])
            .show(ctx, |ui| {
                egui::Frame::new()
                    .fill(colors.bg_elevated)
                    .stroke(egui::Stroke::new(1.5, accent))
                    .corner_radius(6)
                    .inner_margin(egui::Margin::symmetric(14, 10))
                    .show(ui, |ui| {
                        ui.label(egui::RichText::new(&toast.text).color(colors.text));
                    });
            });
        ctx.request_repaint_after(Duration::from_millis(250));
    }
}

impl eframe::App for SchirmwerkApp {
    fn ui(&mut self, ui: &mut egui::Ui, _frame: &mut eframe::Frame) {
        let ctx = ui.ctx().clone();
        let palette = PaletteId::from_str(&self.settings.ui.palette);
        let dark = resolve_dark(&self.settings.ui.theme, &ctx);
        let colors = apply_theme(&ctx, palette, dark, self.settings.ui.font_size);

        self.handle_hotkeys(&ctx);
        self.maybe_auto_backup();

        self.draw_header(ui, &colors);
        self.draw_tab_bar(ui, &colors);
        self.draw_chat_panel(ui, &colors);
        let pin_actions = show_pinnwand_panel(ui, &mut self.pinnwand, self.db.as_ref(), &colors);
        if let Some((msg, ok)) = pin_actions.toast {
            self.notify(msg, if ok { ToastKind::Success } else { ToastKind::Error });
        }
        if let Some(sprung) = pin_actions.jump {
            self.jump_to_entity(sprung);
        }
        self.draw_main_content(ui, &colors);
        self.draw_toast(&ctx, &colors);

        let mut combat_toast: Option<(String, ToastKind)> = None;
        let mut combat_notify = |msg: String, ok: bool| {
            combat_toast = Some((msg, if ok { ToastKind::Success } else { ToastKind::Info }));
        };
        show_combat_dialog(
            &ctx,
            &mut self.combat_dialog,
            self.db.as_mut(),
            &colors,
            &mut combat_notify,
        );
        if let Some((msg, kind)) = combat_toast {
            self.notify(msg, kind);
        }

        if let Some(sprung) = show_search_dialog(
            &ctx,
            &mut self.search_dialog,
            self.db.as_ref(),
            self.bestiary.as_ref(),
            &colors,
        ) {
            self.jump_to_entity(sprung);
        }

        if let Some(action) = show_campaign_dialog(
            &ctx,
            &mut self.campaign_dialog,
            &self.fm,
            self.db.as_mut(),
            &self.active_campaign,
            &colors,
        ) {
            self.handle_campaign_action(action);
        }

        if let Some(action) = show_settings_dialog(&ctx, &mut self.settings_dialog, &colors) {
            self.handle_settings_action(action);
        }

        let mut abend_toast: Option<(String, bool)> = None;
        let mut abend_notify = |msg: String, ok: bool| {
            abend_toast = Some((msg, ok));
        };
        show_abend_abschluss_dialog(
            &ctx,
            &mut self.abend_dialog,
            self.db.as_mut(),
            &self.fm,
            &self.active_campaign,
            &colors,
            &mut abend_notify,
        );
        if let Some((msg, ok)) = abend_toast {
            self.notify(msg, if ok { ToastKind::Success } else { ToastKind::Error });
        }

        if let Some(pact) = show_command_palette(
            &ctx,
            &mut self.palette,
            self.db.as_ref(),
            self.bestiary.as_ref(),
            &self.rules,
            &colors,
        ) {
            match pact {
                PaletteAction::SwitchTab(tab) => self.active_tab = tab,
                PaletteAction::OpenSearch => self.search_dialog.open = true,
                PaletteAction::OpenCombat => {
                    if let Some(ref db) = self.db {
                        self.combat_dialog.open_with_preselect(db, &[]);
                    }
                }
                PaletteAction::OpenCampaign => {
                    self.campaign_dialog.refresh(&self.fm, &self.active_campaign);
                    self.campaign_dialog.open = true;
                }
                PaletteAction::OpenSettings => {
                    self.settings_dialog
                        .open_with(&self.settings, &self.settings_store);
                }
                PaletteAction::OpenAbendAbschluss => {
                    if let Some(ref db) = self.db {
                        self.abend_dialog.open_for(db);
                    }
                }
                PaletteAction::TogglePlayerWindow => self.player_open = !self.player_open,
                PaletteAction::TogglePinnwand => self.pinnwand.open = !self.pinnwand.open,
                PaletteAction::ToggleChat => self.chat_collapsed = !self.chat_collapsed,
                PaletteAction::ToggleXCard => self.toggle_x_card(),
                PaletteAction::OpenQuickNote => {
                    self.quick_note.open = true;
                    self.quick_note.focus_requested = true;
                }
                PaletteAction::Jump(sprung) => self.jump_to_entity(sprung),
                PaletteAction::Toast(msg, ok) => {
                    self.notify(msg, if ok { ToastKind::Success } else { ToastKind::Error });
                }
            }
        }

        let mut note_toast: Option<(String, bool)> = None;
        let mut note_notify = |msg: String, ok: bool| {
            note_toast = Some((msg, ok));
        };
        show_quick_note_dialog(&ctx, &mut self.quick_note, self.db.as_mut(), &mut note_notify);
        if let Some((msg, ok)) = note_toast {
            self.notify(msg, if ok { ToastKind::Success } else { ToastKind::Error });
        }

        show_player_viewport(
            &ctx,
            &mut self.player_open,
            self.db.as_ref(),
            &self.settings,
            &mut self.images,
        );

        self.handle_screenshot(&ctx);
    }
}

fn key_from_code(code: &str) -> Option<egui::Key> {
    match code.trim() {
        "KeyA" => Some(egui::Key::A),
        "KeyB" => Some(egui::Key::B),
        "KeyC" => Some(egui::Key::C),
        "KeyD" => Some(egui::Key::D),
        "KeyE" => Some(egui::Key::E),
        "KeyF" => Some(egui::Key::F),
        "KeyG" => Some(egui::Key::G),
        "KeyH" => Some(egui::Key::H),
        "KeyI" => Some(egui::Key::I),
        "KeyJ" => Some(egui::Key::J),
        "KeyK" => Some(egui::Key::K),
        "KeyL" => Some(egui::Key::L),
        "KeyM" => Some(egui::Key::M),
        "KeyN" => Some(egui::Key::N),
        "KeyO" => Some(egui::Key::O),
        "KeyP" => Some(egui::Key::P),
        "KeyQ" => Some(egui::Key::Q),
        "KeyR" => Some(egui::Key::R),
        "KeyS" => Some(egui::Key::S),
        "KeyT" => Some(egui::Key::T),
        "KeyU" => Some(egui::Key::U),
        "KeyV" => Some(egui::Key::V),
        "KeyW" => Some(egui::Key::W),
        "KeyX" => Some(egui::Key::X),
        "KeyY" => Some(egui::Key::Y),
        "KeyZ" => Some(egui::Key::Z),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use schirmwerk_core::settings::default_hotkeys;

    #[test]
    fn standard_hotkeys_und_tabs_sind_gueltig() {
        let hotkeys = default_hotkeys();
        for (name, code) in &hotkeys {
            if name == "tabPrefix" {
                continue;
            }
            assert!(
                key_from_code(code).is_some(),
                "Standard-Hotkey '{name}' ({code}) hat keine egui::Key-Zuordnung"
            );
        }
        assert_eq!(key_from_code(" KeyP "), Some(egui::Key::P));
        assert_eq!(key_from_code("Unbekannt"), None);

        for tab in AppTab::ALL {
            let key = tab.i18n_key();
            let translated = t(key);
            assert_ne!(translated, key, "Übersetzung fehlt für Tab-Schlüssel {key}");
        }
        assert_eq!(AppTab::from_cli_name("story"), Some(AppTab::Story));
        assert_eq!(AppTab::from_cli_name("wuerfel"), Some(AppTab::Dice));
        assert_eq!(AppTab::from_cli_name("unbekannt"), None);
    }
}
