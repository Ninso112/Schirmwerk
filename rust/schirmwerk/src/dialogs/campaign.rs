//! Dialog für Kampagnenverwaltung:
//! - Kampagnen wechseln, neu anlegen (mit Vorlage), exportieren, importieren, löschen, Backups
//! - Kampagnen-Werkzeuge: Inhalte aus anderer Kampagne übernehmen, verwaiste Bilder aufräumen,
//!   Kompendium (SL- und Spielerfassung) exportieren
//! - Abenteuer-Import: Text, lokale Datei (TXT/MD/PDF) oder live aus dem HTBAH-Wiki inkl. Bildern.

use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::process::Command;
use std::sync::mpsc;

use eframe::egui;
use serde_json::{Map, Value};

use schirmwerk_core::abenteuer_import::teile_text;
use schirmwerk_core::bilder::{BILD_KANTE_HANDOUT, BILD_KANTE_KARTE};
use schirmwerk_core::db::models::UebernahmeEintrag;
use schirmwerk_core::db::uebernahme::{kopiere_aus_kampagne, liste_aus_kampagne};
use schirmwerk_core::db::{BackupInfo, BildStatistik, CampaignManager, KampagneDb};
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::kampagnen_vorlagen::VORLAGEN;
use schirmwerk_core::portraits::png_zu_data_url;
use schirmwerk_core::wiki_abenteuer::{
    lade_wiki_abenteuer, lade_wiki_bild, liste_wiki_abenteuer, WikiAbenteuerDaten,
    WikiAbenteuerEintrag, WikiBild,
};

use crate::dialogs::kompendium_export::export_kampagnen_kompendium;
use crate::theme::ThemeColors;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CampaignDialogTab {
    #[default]
    Kampagnen,
    Werkzeuge,
    Import,
}

#[derive(Default)]
pub struct CampaignDialogState {
    pub open: bool,
    pub tab: CampaignDialogTab,
    pub neuer_name: String,
    pub vorlage: String,
    pub campaigns: Vec<String>,
    pub backups: Vec<BackupInfo>,
    pub delete_confirm: Option<String>,
    pub restore_confirm: Option<BackupInfo>,

    // Werkzeuge: Übernahme
    pub copy_source: String,
    pub copy_typ: String,
    pub copy_entries: Vec<UebernahmeEintrag>,
    pub copy_selected: HashSet<i64>,
    pub copy_loaded_key: Option<(String, String)>,

    // Werkzeuge: Bild-Statistik
    pub stats_cache: Option<BildStatistik>,
    pub stats_campaign: String,

    // Abenteuer-Import
    pub imp_campaign: String,
    pub imp_name: String,
    pub imp_text: String,
    pub imp_gesendet: usize,
    pub imp_quelle: String,
    pub imp_lizenz: String,
    pub imp_bilder: Vec<WikiBild>,
    pub imp_bild_ziele: BTreeMap<String, String>,
    pub imp_bild_fertig: HashSet<String>,
    pub wiki_liste: Option<Vec<WikiAbenteuerEintrag>>,
    pub wiki_selected_titel: String,
    pub wiki_liste_rx: Option<mpsc::Receiver<Result<Vec<WikiAbenteuerEintrag>, String>>>,
    pub wiki_abenteuer_rx: Option<mpsc::Receiver<Result<WikiAbenteuerDaten, String>>>,
    pub wiki_bild_rx: Option<mpsc::Receiver<(String, String, Result<Vec<u8>, String>)>>,
    pub status_msg: Option<(String, bool)>,
}

impl CampaignDialogState {
    pub fn refresh(&mut self, fm: &CampaignManager, active: &str) {
        self.campaigns = fm.list_campaigns();
        self.backups = fm.list_backups(Some(active));
        if self.copy_typ.is_empty() {
            self.copy_typ = "random_tables".to_string();
        }
        self.copy_loaded_key = None;
        self.stats_cache = None;
        if self.imp_campaign != active {
            self.imp_campaign = active.to_string();
            self.imp_name.clear();
            self.imp_text.clear();
            self.imp_gesendet = 0;
            self.imp_quelle.clear();
            self.imp_lizenz.clear();
            self.imp_bilder.clear();
            self.imp_bild_ziele.clear();
            self.imp_bild_fertig.clear();
        }
    }
}

pub enum CampaignAction {
    Switch(String),
    Create { name: String, vorlage: String },
    Delete(String),
    Export(String),
    Import,
    CreateBackup(String),
    RestoreBackup(BackupInfo),
    SendAdventureChunk(String),
}

fn mb_text(bytes: u64) -> String {
    format!("{:.1} MB", bytes as f64 / 1_048_576.0)
}

pub fn show_campaign_dialog(
    ctx: &egui::Context,
    state: &mut CampaignDialogState,
    fm: &CampaignManager,
    mut db: Option<&mut KampagneDb>,
    active_campaign: &str,
    colors: &ThemeColors,
) -> Option<CampaignAction> {
    if !state.open {
        return None;
    }

    let mut action = None;
    let mut open = state.open;

    if state.copy_typ.is_empty() {
        state.copy_typ = "random_tables".to_string();
    }

    egui::Window::new(t("campaignTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(640.0)
        .default_height(560.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(t_params("headerCampaignTitle", &[("name", active_campaign)]))
                        .strong()
                        .color(colors.accent),
                );
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    ui.selectable_value(&mut state.tab, CampaignDialogTab::Import, "Abenteuer-Import");
                    ui.selectable_value(&mut state.tab, CampaignDialogTab::Werkzeuge, "Werkzeuge & Export");
                    ui.selectable_value(&mut state.tab, CampaignDialogTab::Kampagnen, "Kampagnen & Backups");
                });
            });
            ui.separator();

            if let Some((ref msg, ok)) = state.status_msg {
                ui.colored_label(if ok { colors.success } else { colors.danger }, msg);
                ui.add_space(4.0);
            }

            match state.tab {
                CampaignDialogTab::Kampagnen => {
                    show_kampagnen_tab(ui, state, fm, active_campaign, colors, &mut action);
                }
                CampaignDialogTab::Werkzeuge => {
                    show_werkzeuge_tab(ui, state, fm, db.as_deref_mut(), active_campaign, colors);
                }
                CampaignDialogTab::Import => {
                    show_import_tab(
                        ui,
                        state,
                        db.as_deref_mut(),
                        active_campaign,
                        colors,
                        &mut action,
                    );
                }
            }
        });

    state.open = open;
    action
}

fn show_kampagnen_tab(
    ui: &mut egui::Ui,
    state: &mut CampaignDialogState,
    fm: &CampaignManager,
    active_campaign: &str,
    colors: &ThemeColors,
    action: &mut Option<CampaignAction>,
) {
    // --- Neue Kampagne anlegen ---
    ui.label(egui::RichText::new(t("templateLabel")).strong());
    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.neuer_name)
                .hint_text("Name der neuen Kampagne…")
                .desired_width(220.0),
        );
        egui::ComboBox::from_id_salt("camp_vorlage_combo")
            .selected_text(if state.vorlage.is_empty() {
                t("templateNone")
            } else {
                state.vorlage.clone()
            })
            .show_ui(ui, |ui| {
                ui.selectable_value(&mut state.vorlage, String::new(), t("templateNone"));
                for v in VORLAGEN {
                    ui.selectable_value(&mut state.vorlage, v.name.to_string(), v.name);
                }
            });
        let can_create = !state.neuer_name.trim().is_empty();
        if ui
            .add_enabled(can_create, egui::Button::new(t("create")))
            .clicked()
        {
            let name = state.neuer_name.trim().to_string();
            let vorlage = state.vorlage.clone();
            state.neuer_name.clear();
            *action = Some(CampaignAction::Create { name, vorlage });
        }
    });
    ui.label(egui::RichText::new(t("templateHint")).small().color(colors.text_muted));

    ui.add_space(6.0);
    ui.separator();

    // --- Vorhandene Kampagnen ---
    ui.horizontal(|ui| {
        ui.label(egui::RichText::new(t("campaignSubtitle")).strong());
        if ui.button(t("campaignImportButton")).clicked() {
            *action = Some(CampaignAction::Import);
        }
    });

    egui::ScrollArea::vertical()
        .id_salt("camp_list_scroll")
        .max_height(160.0)
        .show(ui, |ui| {
            for name in &state.campaigns {
                let is_active = name == active_campaign;
                ui.horizontal(|ui| {
                    let label = if is_active {
                        format!("● {name}")
                    } else {
                        format!("  {name}")
                    };
                    ui.label(
                        egui::RichText::new(label)
                            .color(if is_active { colors.accent } else { colors.text }),
                    );
                    if let Ok(bytes) = fm.kampagnen_groesse(name) {
                        ui.label(
                            egui::RichText::new(format!("({:.1} KB)", bytes as f64 / 1024.0))
                                .small()
                                .color(colors.text_muted),
                        );
                    }
                    ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                        if !is_active && ui.button(t("delete")).clicked() {
                            state.delete_confirm = Some(name.clone());
                        }
                        if ui
                            .button("Export")
                            .on_hover_text(t("campaignExportTitle"))
                            .clicked()
                        {
                            *action = Some(CampaignAction::Export(name.clone()));
                        }
                        if !is_active && ui.button(t("campaignLoadShort")).clicked() {
                            *action = Some(CampaignAction::Switch(name.clone()));
                        }
                    });
                });
            }
        });

    if let Some(ref target) = state.delete_confirm.clone() {
        ui.separator();
        ui.horizontal(|ui| {
            ui.colored_label(
                colors.danger,
                t_params("campaignDeleteConfirm", &[("name", target)]),
            );
            if ui.button(t("yes")).clicked() {
                state.delete_confirm = None;
                *action = Some(CampaignAction::Delete(target.clone()));
            }
            if ui.button(t("cancel")).clicked() {
                state.delete_confirm = None;
            }
        });
    }

    ui.add_space(6.0);
    ui.separator();

    // --- Backups ---
    ui.horizontal(|ui| {
        ui.label(
            egui::RichText::new(t_params("backupsLabel", &[("name", active_campaign)]))
                .strong(),
        );
        if ui.button(t("backupNow")).clicked() {
            *action = Some(CampaignAction::CreateBackup(active_campaign.to_string()));
        }
    });

    if state.backups.is_empty() {
        ui.label(egui::RichText::new(t("backupsNone")).small().color(colors.text_muted));
    } else {
        egui::ScrollArea::vertical()
            .id_salt("camp_backups_scroll")
            .max_height(130.0)
            .show(ui, |ui| {
                for b in &state.backups {
                    ui.horizontal(|ui| {
                        ui.label(egui::RichText::new(&b.name).small());
                        ui.with_layout(
                            egui::Layout::right_to_left(egui::Align::Center),
                            |ui| {
                                if ui.small_button(t("backupRestoreAction")).clicked() {
                                    state.restore_confirm = Some(b.clone());
                                }
                            },
                        );
                    });
                }
            });
    }

    if let Some(ref backup) = state.restore_confirm.clone() {
        ui.separator();
        ui.horizontal(|ui| {
            ui.colored_label(
                colors.warning,
                t_params(
                    "backupRestoreConfirm",
                    &[("name", &backup.name), ("campaign", active_campaign)],
                ),
            );
            if ui.button(t("confirm")).clicked() {
                state.restore_confirm = None;
                *action = Some(CampaignAction::RestoreBackup(backup.clone()));
            }
            if ui.button(t("cancel")).clicked() {
                state.restore_confirm = None;
            }
        });
    }
}

fn show_werkzeuge_tab(
    ui: &mut egui::Ui,
    state: &mut CampaignDialogState,
    fm: &CampaignManager,
    mut db: Option<&mut KampagneDb>,
    active_campaign: &str,
    colors: &ThemeColors,
) {
    let Some(ref mut db_ref) = db else {
        ui.colored_label(colors.danger, "Keine Kampagne geöffnet.");
        return;
    };

    egui::ScrollArea::vertical()
        .id_salt("camp_tools_scroll")
        .max_height(460.0)
        .show(ui, |ui| {
            // 1. Kompendium-Export
            ui.label(
                egui::RichText::new(t_params("kompLabel", &[("name", active_campaign)]))
                    .strong(),
            );
            ui.label(
                egui::RichText::new(t("kompHint"))
                    .small()
                    .color(colors.text_muted),
            );
            ui.horizontal(|ui| {
                for (lbl, fuer_spieler, html) in [
                    ("SL-Fassung (.md)", false, false),
                    ("SL-Fassung (.html)", false, true),
                    ("Spielerfassung (.md)", true, false),
                    ("Spielerfassung (.html)", true, true),
                ] {
                    if ui.button(lbl).clicked() {
                        match export_kampagnen_kompendium(db_ref, fuer_spieler, html) {
                            Ok(Some(p)) => {
                                state.status_msg = Some((format!("Kompendium gespeichert: {p}"), true));
                            }
                            Ok(None) => {}
                            Err(e) => state.status_msg = Some((e, false)),
                        }
                    }
                }
            });

            ui.add_space(8.0);
            ui.separator();

            // 2. Inhalte aus anderer Kampagne übernehmen
            ui.label(
                egui::RichText::new(t_params("copyFromLabel", &[("name", active_campaign)]))
                    .strong(),
            );
            ui.label(egui::RichText::new(t("copyFromHint")).small().color(colors.text_muted));

            let andere: Vec<String> = state
                .campaigns
                .iter()
                .filter(|k| k.as_str() != active_campaign)
                .cloned()
                .collect();

            if andere.is_empty() {
                ui.label(egui::RichText::new(t("copyFromNoOther")).small().color(colors.text_muted));
            } else {
                if !andere.contains(&state.copy_source) {
                    state.copy_source = andere[0].clone();
                }
                let typen = [
                    ("random_tables", t("randomTablesTitle")),
                    ("handouts", t("handoutLibTitle")),
                    ("npcs", t("netzNpcs")),
                    ("clues", t("cluesTitle")),
                ];
                ui.horizontal(|ui| {
                    egui::ComboBox::from_id_salt("copy_src_combo")
                        .selected_text(&state.copy_source)
                        .show_ui(ui, |ui| {
                            for k in &andere {
                                ui.selectable_value(&mut state.copy_source, k.clone(), k);
                            }
                        });
                    let cur_typ_label = typen
                        .iter()
                        .find(|(k, _)| *k == state.copy_typ)
                        .map(|(_, l)| l.clone())
                        .unwrap_or_else(|| state.copy_typ.clone());
                    egui::ComboBox::from_id_salt("copy_typ_combo")
                        .selected_text(cur_typ_label)
                        .show_ui(ui, |ui| {
                            for (k, l) in &typen {
                                ui.selectable_value(&mut state.copy_typ, (*k).to_string(), l);
                            }
                        });
                });

                let wanted_key = (state.copy_source.clone(), state.copy_typ.clone());
                if state.copy_loaded_key.as_ref() != Some(&wanted_key) {
                    state.copy_entries.clear();
                    state.copy_selected.clear();
                    if let Ok(src_db) = KampagneDb::open(&fm.db_path(&state.copy_source), &state.copy_source) {
                        if let Ok(list) = liste_aus_kampagne(src_db.conn(), &state.copy_typ) {
                            state.copy_entries = list;
                        }
                    }
                    state.copy_loaded_key = Some(wanted_key);
                }

                if state.copy_entries.is_empty() {
                    ui.label(egui::RichText::new(t("copyFromEmpty")).small().color(colors.text_muted));
                } else {
                    egui::ScrollArea::vertical()
                        .id_salt("copy_entries_scroll")
                        .max_height(120.0)
                        .show(ui, |ui| {
                            for e in &state.copy_entries {
                                let mut checked = state.copy_selected.contains(&e.id);
                                if ui.checkbox(&mut checked, &e.titel).changed() {
                                    if checked {
                                        state.copy_selected.insert(e.id);
                                    } else {
                                        state.copy_selected.remove(&e.id);
                                    }
                                }
                            }
                        });
                }

                ui.horizontal(|ui| {
                    if ui
                        .add_enabled(!state.copy_entries.is_empty(), egui::Button::new(t("copyFromAll")))
                        .clicked()
                    {
                        state.copy_selected = state.copy_entries.iter().map(|e| e.id).collect();
                    }
                    let sel_count = state.copy_selected.len();
                    if ui
                        .add_enabled(
                            sel_count > 0,
                            egui::Button::new(t_params("copyFromButton", &[("n", &sel_count.to_string())])),
                        )
                        .clicked()
                    {
                        let ids: Vec<i64> = state.copy_selected.iter().copied().collect();
                        match KampagneDb::open(&fm.db_path(&state.copy_source), &state.copy_source)
                            .and_then(|src| {
                                kopiere_aus_kampagne(src.conn(), db_ref, &state.copy_typ, &ids)
                            })
                        {
                            Ok(n) => {
                                state.copy_selected.clear();
                                state.status_msg = Some((
                                    t_params(
                                        "copyFromDone",
                                        &[("n", &n.to_string()), ("quelle", &state.copy_source)],
                                    ),
                                    true,
                                ));
                            }
                            Err(e) => state.status_msg = Some((e.to_string(), false)),
                        }
                    }
                });
            }

            ui.add_space(8.0);
            ui.separator();

            // 3. Kampagne aufräumen (verwaiste Bilder)
            ui.label(
                egui::RichText::new(t_params("cleanupLabel", &[("name", active_campaign)]))
                    .strong(),
            );
            if state.stats_cache.is_none() || state.stats_campaign != active_campaign {
                state.stats_cache = db_ref.bild_statistik().ok();
                state.stats_campaign = active_campaign.to_string();
            }
            if let Some(ref st) = state.stats_cache {
                let db_bytes = fm.kampagnen_groesse(active_campaign).unwrap_or(0);
                let base_info = t_params(
                    "cleanupStats",
                    &[
                        ("groesse", &mb_text(db_bytes)),
                        ("bilder", &st.bilder.to_string()),
                        ("bilderGroesse", &mb_text(st.bilder_bytes as u64)),
                    ],
                );
                let orphan_info = if st.verwaist > 0 {
                    t_params(
                        "cleanupOrphans",
                        &[
                            ("n", &st.verwaist.to_string()),
                            ("groesse", &mb_text(st.verwaist_bytes as u64)),
                        ],
                    )
                } else {
                    t("cleanupNone")
                };
                ui.label(
                    egui::RichText::new(format!("{base_info} {orphan_info}"))
                        .small()
                        .color(colors.text_muted),
                );
                ui.label(egui::RichText::new(t("cleanupHint")).small().color(colors.text_muted));
                if ui
                    .add_enabled(st.verwaist > 0, egui::Button::new(t("cleanupButton")))
                    .clicked()
                {
                    let before_bytes = st.verwaist_bytes;
                    match db_ref.entferne_verwaiste_bilder() {
                        Ok(n) => {
                            state.stats_cache = db_ref.bild_statistik().ok();
                            state.status_msg = Some((
                                t_params(
                                    "cleanupDone",
                                    &[("n", &n.to_string()), ("frei", &mb_text(before_bytes as u64))],
                                ),
                                true,
                            ));
                        }
                        Err(e) => state.status_msg = Some((e.to_string(), false)),
                    }
                }
            }
        });
}

fn poll_wiki_jobs(
    state: &mut CampaignDialogState,
    mut db: Option<&mut KampagneDb>,
) {
    if let Some(rx) = state.wiki_liste_rx.take() {
        match rx.try_recv() {
            Ok(Ok(liste)) => {
                state.wiki_liste = Some(liste);
                state.status_msg = Some(("Wiki-Abenteuerliste geladen.".into(), true));
            }
            Ok(Err(e)) => state.status_msg = Some((e, false)),
            Err(mpsc::TryRecvError::Empty) => state.wiki_liste_rx = Some(rx),
            Err(mpsc::TryRecvError::Disconnected) => {}
        }
    }

    if let Some(rx) = state.wiki_abenteuer_rx.take() {
        match rx.try_recv() {
            Ok(Ok(a)) => {
                let header = t_params(
                    "importWikiHeader",
                    &[("titel", &a.titel), ("quelle", &a.quelle), ("lizenz", &a.lizenz)],
                );
                state.imp_name = a.titel;
                state.imp_gesendet = 0;
                state.imp_quelle = a.quelle;
                state.imp_lizenz = a.lizenz;
                state.imp_bilder = a.bilder;
                state.imp_bild_ziele.clear();
                state.imp_bild_fertig.clear();
                state.imp_text = format!("{header}\n\n{}", a.text);
                if a.text.trim().is_empty() {
                    state.status_msg = Some((t("importEmptyFile"), false));
                } else {
                    state.status_msg = Some((format!("Abenteuer „{}“ geladen.", state.imp_name), true));
                }
            }
            Ok(Err(e)) => state.status_msg = Some((e, false)),
            Err(mpsc::TryRecvError::Empty) => state.wiki_abenteuer_rx = Some(rx),
            Err(mpsc::TryRecvError::Disconnected) => {}
        }
    }

    if let Some(rx) = state.wiki_bild_rx.take() {
        match rx.try_recv() {
            Ok((bild_name, ziel, Ok(bytes))) => {
                if let Some(ref mut db_ref) = db {
                    let max_kante = if ziel == "karte" {
                        BILD_KANTE_KARTE
                    } else if ziel.starts_with("npc:") {
                        schirmwerk_core::portraits::PORTRAIT_HOEHE
                    } else {
                        BILD_KANTE_HANDOUT
                    };
                    match image::load_from_memory(&bytes) {
                        Ok(img) => {
                            let (w, h) = (img.width(), img.height());
                            let scaled = if w > max_kante || h > max_kante {
                                img.resize(max_kante, max_kante, image::imageops::FilterType::Lanczos3)
                            } else {
                                img
                            };
                            let mut png_bytes = Vec::new();
                            if scaled
                                .write_to(&mut std::io::Cursor::new(&mut png_bytes), image::ImageFormat::Png)
                                .is_ok()
                            {
                                let data_url = png_zu_data_url(&png_bytes);
                                let saved = if let Some(npc_id_str) = ziel.strip_prefix("npc:") {
                                    npc_id_str
                                        .parse::<i64>()
                                        .ok()
                                        .is_some_and(|id| db_ref.set_portrait("npc", id, &data_url).is_ok())
                                } else if ziel == "karte" {
                                    db_ref
                                        .speichere_bild(&data_url)
                                        .and_then(|bid| {
                                            db_ref.create_map(&bild_name, &format!("bild:{bid}"))
                                        })
                                        .is_ok()
                                } else {
                                    db_ref
                                        .speichere_bild(&data_url)
                                        .and_then(|bid| {
                                            let mut m = Map::new();
                                            m.insert("title".into(), Value::String(bild_name.clone()));
                                            m.insert(
                                                "text".into(),
                                                Value::String(state.imp_name.clone()),
                                            );
                                            m.insert(
                                                "image_path".into(),
                                                Value::String(format!("bild:{bid}")),
                                            );
                                            db_ref.create_handout(&m)
                                        })
                                        .is_ok()
                                };
                                if saved {
                                    state.imp_bild_fertig.insert(bild_name.clone());
                                    state.status_msg = Some((
                                        format!("Bild „{bild_name}“ übernommen ({ziel})."),
                                        true,
                                    ));
                                } else {
                                    state.status_msg = Some(("Fehler beim Speichern.".into(), false));
                                }
                            }
                        }
                        Err(e) => state.status_msg = Some((format!("Bild ungültig: {e}"), false)),
                    }
                }
            }
            Ok((_, _, Err(e))) => state.status_msg = Some((e, false)),
            Err(mpsc::TryRecvError::Empty) => state.wiki_bild_rx = Some(rx),
            Err(mpsc::TryRecvError::Disconnected) => {}
        }
    }
}

fn show_import_tab(
    ui: &mut egui::Ui,
    state: &mut CampaignDialogState,
    mut db: Option<&mut KampagneDb>,
    _active_campaign: &str,
    colors: &ThemeColors,
    action: &mut Option<CampaignAction>,
) {
    poll_wiki_jobs(state, db.as_deref_mut());

    ui.label(egui::RichText::new(t("importLabel")).strong());
    ui.label(egui::RichText::new(t("importHint")).small().color(colors.text_muted));

    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.imp_name)
                .hint_text(t("importName"))
                .desired_width(220.0),
        );
        if ui.button(t("importOpenFile")).clicked() {
            if let Some(path) = rfd::FileDialog::new()
                .add_filter("Abenteuer", &["txt", "md", "markdown", "pdf"])
                .pick_file()
            {
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_lowercase();
                let loaded = if ext == "pdf" {
                    Command::new("pdftotext")
                        .arg("-enc")
                        .arg("UTF-8")
                        .arg(&path)
                        .arg("-")
                        .output()
                        .map_err(|e| format!("pdftotext fehlgeschlagen: {e}"))
                        .and_then(|o| {
                            if o.status.success() {
                                Ok(String::from_utf8_lossy(&o.stdout).to_string())
                            } else {
                                Err("PDF konnte nicht ausgelesen werden.".into())
                            }
                        })
                } else {
                    fs::read_to_string(&path).map_err(|e| e.to_string())
                };
                match loaded {
                    Ok(txt) => {
                        state.imp_name = path
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_string();
                        state.imp_text = txt;
                        state.imp_gesendet = 0;
                        state.imp_quelle.clear();
                        state.imp_lizenz.clear();
                        state.imp_bilder.clear();
                    }
                    Err(e) => state.status_msg = Some((e, false)),
                }
            }
        }
        let wiki_busy = state.wiki_liste_rx.is_some() || state.wiki_abenteuer_rx.is_some();
        if ui
            .add_enabled(!wiki_busy, egui::Button::new(t("importWiki")))
            .clicked()
        {
            let (tx, rx) = mpsc::channel();
            let ctx = ui.ctx().clone();
            state.wiki_liste_rx = Some(rx);
            std::thread::spawn(move || {
                let _ = tx.send(liste_wiki_abenteuer());
                ctx.request_repaint();
            });
        }
    });

    if let Some(ref liste) = state.wiki_liste.clone() {
        ui.horizontal(|ui| {
            egui::ComboBox::from_id_salt("wiki_abenteuer_combo")
                .selected_text(if state.wiki_selected_titel.is_empty() {
                    t("importWikiChoose")
                } else {
                    state.wiki_selected_titel.clone()
                })
                .width(340.0)
                .show_ui(ui, |ui| {
                    for (art, key) in [
                        ("offiziell", "importWikiOfficial"),
                        ("bestaetigt", "importWikiConfirmed"),
                        ("wild", "importWikiWild"),
                    ] {
                        ui.label(egui::RichText::new(t(key)).strong().color(colors.accent));
                        for a in liste.iter().filter(|x| x.art == art) {
                            if ui
                                .selectable_label(state.wiki_selected_titel == a.titel, &a.titel)
                                .clicked()
                            {
                                state.wiki_selected_titel = a.titel.clone();
                                let titel = a.titel.clone();
                                let (tx, rx) = mpsc::channel();
                                let ctx = ui.ctx().clone();
                                state.wiki_abenteuer_rx = Some(rx);
                                std::thread::spawn(move || {
                                    let _ = tx.send(lade_wiki_abenteuer(&titel));
                                    ctx.request_repaint();
                                });
                            }
                        }
                    }
                });
        });
    }

    if !state.imp_quelle.is_empty() {
        ui.label(
            egui::RichText::new(format!("{} {} · {}", t("importWikiSource"), state.imp_quelle, state.imp_lizenz))
                .small()
                .color(colors.text_muted),
        );
    }

    if !state.imp_bilder.is_empty() {
        let npcs = db
            .as_ref()
            .and_then(|d| d.get_all_npcs().ok())
            .unwrap_or_default();
        ui.label(
            egui::RichText::new(t_params(
                "importWikiImages",
                &[("n", &state.imp_bilder.len().to_string())],
            ))
            .strong(),
        );
        egui::ScrollArea::vertical()
            .id_salt("wiki_bilder_scroll")
            .max_height(100.0)
            .show(ui, |ui| {
                let bild_busy = state.wiki_bild_rx.is_some();
                for b in &state.imp_bilder {
                    let done = state.imp_bild_fertig.contains(&b.name);
                    let ziel = state
                        .imp_bild_ziele
                        .entry(b.name.clone())
                        .or_insert_with(|| "handout".to_string());
                    ui.horizontal(|ui| {
                        ui.label(
                            egui::RichText::new(format!("{} ({}×{})", b.name, b.breite, b.hoehe))
                                .small(),
                        );
                        egui::ComboBox::from_id_salt(("wiki_img_dst", &b.name))
                            .selected_text(match ziel.as_str() {
                                "karte" => t("importWikiAsMap"),
                                "handout" => t("importWikiAsHandout"),
                                other => other
                                    .strip_prefix("npc:")
                                    .and_then(|id| id.parse::<i64>().ok())
                                    .and_then(|id| npcs.iter().find(|n| n.id == id))
                                    .map(|n| t_params("importWikiAsPortrait", &[("name", &n.name)]))
                                    .unwrap_or_else(|| t("importWikiAsHandout")),
                            })
                            .show_ui(ui, |ui| {
                                ui.selectable_value(ziel, "handout".into(), t("importWikiAsHandout"));
                                ui.selectable_value(ziel, "karte".into(), t("importWikiAsMap"));
                                for n in &npcs {
                                    ui.selectable_value(
                                        ziel,
                                        format!("npc:{}", n.id),
                                        t_params("importWikiAsPortrait", &[("name", &n.name)]),
                                    );
                                }
                            });
                        let btn_lbl = if done {
                            t("importWikiImageDone")
                        } else {
                            t("importWikiImageTake")
                        };
                        if ui
                            .add_enabled(!bild_busy && !done, egui::Button::new(btn_lbl).small())
                            .clicked()
                        {
                            let name = b.name.clone();
                            let ziel_c = ziel.clone();
                            let (tx, rx) = mpsc::channel();
                            let ctx = ui.ctx().clone();
                            state.wiki_bild_rx = Some(rx);
                            std::thread::spawn(move || {
                                let res = lade_wiki_bild(&name);
                                let _ = tx.send((name, ziel_c, res));
                                ctx.request_repaint();
                            });
                        }
                    });
                }
            });
    }

    ui.add_space(4.0);
    let prev_len = state.imp_text.len();
    egui::ScrollArea::vertical()
        .id_salt("import_text_scroll")
        .max_height(140.0)
        .show(ui, |ui| {
            ui.add(
                egui::TextEdit::multiline(&mut state.imp_text)
                    .hint_text(t("importPlaceholder"))
                    .desired_rows(6)
                    .desired_width(f32::INFINITY),
            );
        });
    if state.imp_text.len() != prev_len {
        state.imp_gesendet = 0;
    }

    let teile = teile_text(&state.imp_text, 4000);
    if !teile.is_empty() {
        ui.label(
            egui::RichText::new(t_params(
                "importParts",
                &[
                    ("n", &teile.len().to_string()),
                    ("gesendet", &state.imp_gesendet.to_string()),
                ],
            ))
            .small()
            .color(colors.text_muted),
        );
    }

    let all_sent = !teile.is_empty() && state.imp_gesendet >= teile.len();
    let btn_text = if all_sent {
        t("importAllSent")
    } else {
        t_params(
            "importSend",
            &[
                ("teil", &(state.imp_gesendet + 1).to_string()),
                ("von", &teile.len().max(1).to_string()),
            ],
        )
    };
    if ui
        .add_enabled(!teile.is_empty() && !all_sent, egui::Button::new(btn_text))
        .clicked()
    {
        let nr = state.imp_gesendet + 1;
        let name = if state.imp_name.trim().is_empty() {
            t("importUnnamed")
        } else {
            state.imp_name.trim().to_string()
        };
        let prompt = t_params(
            "importPrompt",
            &[
                ("teil", &nr.to_string()),
                ("von", &teile.len().to_string()),
                ("name", &name),
                ("text", &teile[state.imp_gesendet]),
            ],
        );
        state.imp_gesendet = nr;
        *action = Some(CampaignAction::SendAdventureChunk(prompt));
    }
}
