//! Kampf-Tracker-Dialog: Setup-Phase mit Gruppen-Initiative, aktive Kampf-Phase
//! mit Effektdauern/Flächenschaden/Moral-Probe und abschließender Beute-Schritt.

use std::collections::{BTreeMap, HashSet};

use eframe::egui;
use serde_json::{json, Map, Value};

use schirmwerk_core::combat::{
    aendere_lp, compute_initiative_bonus, gruppen_name, laufe_effekte_ab, ohne_effekt,
    schiebe_zug_auf, verschiebe_teilnehmer, CombatLogEntry, CombatParticipant, CombatState,
    LpGrund,
};
use schirmwerk_core::db::models::{Character, Item, Npc};
use schirmwerk_core::db::KampagneDb;
use schirmwerk_core::dice::roll_die;
use schirmwerk_core::i18n::{enum_key, t, t_params};
use schirmwerk_core::inventory::{
    verteile_beute, BeuteZuteilung, InventarFigur, KatalogEintragRef,
};
use schirmwerk_core::moral::{moral_anlass, moral_probe, KampfTeilnehmer, MoralAnlass, NpcRolle};

use crate::theme::ThemeColors;

const STATUS_EFFECTS: &[&str] = &[
    "Vergiftet",
    "Betäubt",
    "Blutend",
    "Verlangsamt",
    "Geblendet",
    "Bewusstlos",
];
const DAUER_OPTIONEN: &[i64] = &[0, 1, 2, 3, 5, 10];

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum CombatPhase {
    #[default]
    Setup,
    Combat,
    Beute,
}

#[derive(Debug, Clone)]
pub struct BeuteZeile {
    pub name: String,
    pub an: Option<i64>,
}

#[derive(Debug)]
pub struct CombatDialogState {
    pub open: bool,
    pub phase: CombatPhase,
    pub participants: Vec<CombatParticipant>,
    pub current_turn_index: usize,
    pub round: i64,
    pub combat_log: Vec<CombatLogEntry>,
    pub moral: Option<MoralAnlass>,
    pub log_round_filter: i64,
    pub neue_dauer: i64,
    pub gruppen_initiative: bool,
    pub auswahl: HashSet<String>,
    pub sammel_wert: i64,
    pub loaded: bool,
    pub beute_zeilen: Vec<BeuteZeile>,
    pub neue_beute_name: String,
}

impl Default for CombatDialogState {
    fn default() -> Self {
        Self {
            open: false,
            phase: CombatPhase::Setup,
            participants: Vec::new(),
            current_turn_index: 0,
            round: 1,
            combat_log: Vec::new(),
            moral: None,
            log_round_filter: 1,
            neue_dauer: 0,
            gruppen_initiative: true,
            auswahl: HashSet::new(),
            sammel_wert: 5,
            loaded: false,
            beute_zeilen: Vec::new(),
            neue_beute_name: String::new(),
        }
    }
}

impl CombatDialogState {
    pub fn open_with_preselect(&mut self, db: &KampagneDb, preselect_npc_ids: &[i64]) {
        self.open = true;
        if !self.loaded {
            if let Ok(Some(val)) = db.get_combat_state() {
                if let Ok(cs) = serde_json::from_value::<CombatState>(val) {
                    if cs.phase == "combat" && !cs.participants.is_empty() {
                        self.phase = CombatPhase::Combat;
                        self.participants = cs.participants;
                        self.current_turn_index = cs.current_turn_index;
                        self.round = cs.round;
                        self.log_round_filter = cs.round;
                        self.combat_log = cs.combat_log;
                    }
                }
            }
            self.loaded = true;
        }
        if !preselect_npc_ids.is_empty() {
            let npcs = db.get_all_npcs().unwrap_or_default();
            for nid in preselect_npc_ids {
                if self.participants.iter().any(|p| !p.is_player && p.id == *nid) {
                    continue;
                }
                if let Some(n) = npcs.iter().find(|n| n.id == *nid) {
                    self.participants.push(CombatParticipant {
                        id: n.id,
                        is_player: false,
                        name: n.name.clone(),
                        hp_current: n.hp_current,
                        hp_max: n.hp_max,
                        initiative: 0,
                        status_effects: Vec::new(),
                        effekt_dauer: BTreeMap::new(),
                    });
                }
            }
        }
    }

    fn persist_if_active(&self, db: &KampagneDb) {
        if self.phase == CombatPhase::Combat && !self.participants.is_empty() {
            let cs = CombatState {
                phase: "combat".to_string(),
                participants: self.participants.clone(),
                current_turn_index: self.current_turn_index,
                round: self.round,
                combat_log: self.combat_log.clone(),
            };
            if let Ok(val) = serde_json::to_value(cs) {
                let _ = db.save_combat_state(Some(&val));
            }
        }
    }
}

pub fn show_combat_dialog(
    ctx: &egui::Context,
    state: &mut CombatDialogState,
    db: Option<&mut KampagneDb>,
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    if !state.open {
        return;
    }
    let Some(db) = db else {
        state.open = false;
        return;
    };

    let chars: Vec<Character> = db.get_all_characters().unwrap_or_default();
    let npcs: Vec<Npc> = db.get_all_npcs().unwrap_or_default();

    let mut open = state.open;
    egui::Window::new(t("combatTracker"))
        .open(&mut open)
        .collapsible(false)
        .resizable(true)
        .default_width(820.0)
        .default_height(560.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| match state.phase {
            CombatPhase::Setup => show_setup_phase(ui, state, db, &chars, &npcs, colors),
            CombatPhase::Combat => {
                show_combat_phase(ui, state, db, &chars, &npcs, colors, notify)
            }
            CombatPhase::Beute => show_beute_phase(ui, state, db, &chars, colors, notify),
        });

    if !open {
        if state.phase == CombatPhase::Beute {
            state.phase = CombatPhase::Setup;
        }
        state.open = false;
    }
}

fn show_setup_phase(
    ui: &mut egui::Ui,
    state: &mut CombatDialogState,
    db: &KampagneDb,
    chars: &[Character],
    npcs: &[Npc],
    colors: &ThemeColors,
) {
    ui.columns(3, |cols| {
        // Spielercharaktere
        cols[0].group(|ui| {
            ui.label(egui::RichText::new(t("tabCharacters")).strong());
            egui::ScrollArea::vertical()
                .id_salt("combat_chars_sel")
                .max_height(380.0)
                .show(ui, |ui| {
                    for c in chars {
                        let selected = state.participants.iter().any(|p| p.is_player && p.id == c.id);
                        if ui
                            .selectable_label(selected, format!("{} (LP {}/{})", c.name, c.hp_current, c.hp_max))
                            .clicked()
                        {
                            if selected {
                                state.participants.retain(|p| !(p.is_player && p.id == c.id));
                            } else {
                                state.participants.push(CombatParticipant {
                                    id: c.id,
                                    is_player: true,
                                    name: c.name.clone(),
                                    hp_current: c.hp_current,
                                    hp_max: c.hp_max,
                                    initiative: 0,
                                    status_effects: Vec::new(),
                                    effekt_dauer: BTreeMap::new(),
                                });
                            }
                        }
                    }
                });
        });

        // NSCs / Gegner
        cols[1].group(|ui| {
            ui.label(egui::RichText::new(t("combatNpcsTitle")).strong());
            egui::ScrollArea::vertical()
                .id_salt("combat_npcs_sel")
                .max_height(380.0)
                .show(ui, |ui| {
                    for n in npcs {
                        let selected = state.participants.iter().any(|p| !p.is_player && p.id == n.id);
                        if ui
                            .selectable_label(selected, format!("{} (LP {}/{})", n.name, n.hp_current, n.hp_max))
                            .clicked()
                        {
                            if selected {
                                state.participants.retain(|p| !(!p.is_player && p.id == n.id));
                            } else {
                                state.participants.push(CombatParticipant {
                                    id: n.id,
                                    is_player: false,
                                    name: n.name.clone(),
                                    hp_current: n.hp_current,
                                    hp_max: n.hp_max,
                                    initiative: 0,
                                    status_effects: Vec::new(),
                                    effekt_dauer: BTreeMap::new(),
                                });
                            }
                        }
                    }
                });
        });

        // Initiative
        cols[2].group(|ui| {
            ui.label(egui::RichText::new(t("combatInitiative")).strong());
            ui.checkbox(&mut state.gruppen_initiative, t("combatGroupInit"));
            if !state.participants.is_empty() {
                ui.horizontal(|ui| {
                    if ui.small_button(t("combatRollAll")).clicked() {
                        roll_all_initiative(state, chars, npcs, false);
                    }
                    if ui.small_button(t("combatRollEnemies")).clicked() {
                        roll_all_initiative(state, chars, npcs, true);
                    }
                });
            }
            ui.separator();
            let mut to_remove = None;
            for idx in 0..state.participants.len() {
                let name = state.participants[idx].name.clone();
                let key = state.participants[idx].key();
                ui.horizontal(|ui| {
                    ui.label(&name);
                    ui.add(egui::DragValue::new(&mut state.participants[idx].initiative).range(0..=50));
                    if ui.small_button("1W10").clicked() {
                        roll_single_initiative(state, &key, chars, npcs);
                    }
                    if ui.small_button("×").clicked() {
                        to_remove = Some(idx);
                    }
                });
            }
            if let Some(i) = to_remove {
                state.participants.remove(i);
            }
        });
    });

    ui.separator();
    ui.horizontal(|ui| {
        if ui
            .add_enabled(
                !state.participants.is_empty(),
                egui::Button::new(t("combatStart")),
            )
            .clicked()
        {
            state.participants.sort_by(|a, b| b.initiative.cmp(&a.initiative));
            state.current_turn_index = 0;
            state.round = 1;
            state.log_round_filter = 1;
            state.combat_log = vec![CombatLogEntry {
                text: t("combatLogStart"),
                round: 1,
            }];
            state.phase = CombatPhase::Combat;
            state.persist_if_active(db);
        }
        if ui.button(t("cancel")).clicked() {
            state.open = false;
        }
    });
    let _ = colors;
}

fn show_combat_phase(
    ui: &mut egui::Ui,
    state: &mut CombatDialogState,
    db: &mut KampagneDb,
    chars: &[Character],
    npcs: &[Npc],
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    // Kopfleiste: Runde + Zugsteuerung + Kampf beenden
    ui.horizontal(|ui| {
        ui.label(
            egui::RichText::new(t_params("combatRound", &[("n", &state.round.to_string())]))
                .heading()
                .strong()
                .color(colors.accent),
        );
        if ui.button(t("combatNext")).clicked() && !state.participants.is_empty() {
            let next_idx = (state.current_turn_index + 1) % state.participants.len();
            let neue_runde = if next_idx == 0 {
                Some(state.round + 1)
            } else {
                None
            };
            let runde = neue_runde.unwrap_or(state.round);
            if let Some(nr) = neue_runde {
                state.combat_log.push(CombatLogEntry {
                    text: t_params("combatLogRound", &[("round", &nr.to_string())]),
                    round: nr,
                });
                let res = laufe_effekte_ab(&state.participants);
                for (name, effekt) in res.beendet {
                    state.combat_log.push(CombatLogEntry {
                        text: t_params(
                            "combatLogEffectEnds",
                            &[("name", &name), ("effect", &t(enum_key(&effekt)))],
                        ),
                        round: nr,
                    });
                }
                state.participants = res.participants;
                state.round = nr;
                state.log_round_filter = nr;
            }
            if let Some(next_p) = state.participants.get(next_idx) {
                state.combat_log.push(CombatLogEntry {
                    text: t_params("combatLogTurn", &[("name", &next_p.name)]),
                    round: runde,
                });
            }
            state.current_turn_index = next_idx;
            state.persist_if_active(db);
        }
        if ui.button("Zug aufschieben").clicked() {
            if let Some((neu, idx)) = schiebe_zug_auf(&state.participants, state.current_turn_index) {
                let wer = state.participants[state.current_turn_index].name.clone();
                state.participants = neu;
                state.current_turn_index = idx;
                state.combat_log.push(CombatLogEntry {
                    text: t_params("combatLogDelay", &[("name", &wer)]),
                    round: state.round,
                });
                state.persist_if_active(db);
            }
        }
        ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
            if ui.button(t("combatEnd")).clicked() {
                for p in &state.participants {
                    let unchanged = if p.is_player {
                        chars.iter().find(|c| c.id == p.id).is_some_and(|c| c.hp_current == p.hp_current)
                    } else {
                        npcs.iter().find(|n| n.id == p.id).is_some_and(|n| n.hp_current == p.hp_current)
                    };
                    if unchanged {
                        continue;
                    }
                    let mut patch = Map::new();
                    patch.insert("hp_current".into(), Value::from(p.hp_current));
                    if p.is_player {
                        let _ = db.update_character(p.id, &patch);
                    } else {
                        let _ = db.update_npc(p.id, &patch);
                    }
                }
                let _ = db.delete_combat_state();
                state.participants.clear();
                state.auswahl.clear();
                state.moral = None;
                state.combat_log.clear();
                state.round = 1;
                state.current_turn_index = 0;
                state.phase = CombatPhase::Beute;
                return;
            }
        });
    });

    // Moral-Vorschlag
    if let Some(ref moral) = state.moral.clone() {
        egui::Frame::new()
            .fill(colors.bg_subtle)
            .stroke(egui::Stroke::new(1.0, colors.warning))
            .corner_radius(6)
            .inner_margin(egui::Margin::same(8))
            .show(ui, |ui| {
                ui.horizontal(|ui| {
                    ui.colored_label(
                        colors.warning,
                        format!("Moral-Probe fällig (Wert {}):", moral.wert),
                    );
                    if ui.button("Moral würfeln").clicked() {
                        if let Ok(wurf) = roll_die(100) {
                            let res = moral_probe(moral.wert, wurf as i64);
                            let txt = if res.haelt {
                                format!("Moral hält: {} / {}", res.wurf, moral.wert)
                            } else {
                                format!("Moral bricht: {} / {}", res.wurf, moral.wert)
                            };
                            state.combat_log.push(CombatLogEntry {
                                text: txt.clone(),
                                round: state.round,
                            });
                            notify(txt, !res.haelt);
                            state.moral = None;
                        }
                    }
                    if ui.small_button("Ignorieren").clicked() {
                        state.moral = None;
                    }
                });
            });
    }

    // Flächenschaden / Mehrfachauswahl + Effektdauer
    ui.horizontal(|ui| {
        if !state.auswahl.is_empty() {
            ui.label(format!("{} gewählt:", state.auswahl.len()));
            ui.add(egui::DragValue::new(&mut state.sammel_wert).range(1..=200));
            if ui.small_button("−Schaden").clicked() {
                let d = -state.sammel_wert;
                let keys = state.auswahl.clone();
                apply_hp_change(state, db, npcs, |k| keys.contains(k), d, notify);
            }
            if ui.small_button("+Heilung").clicked() {
                let d = state.sammel_wert;
                let keys = state.auswahl.clone();
                apply_hp_change(state, db, npcs, |k| keys.contains(k), d, notify);
            }
        }
        ui.label("Effekt-Dauer (Runden, 0 = ∞):");
        egui::ComboBox::from_id_salt("combat_eff_dur")
            .selected_text(if state.neue_dauer == 0 {
                "∞".to_string()
            } else {
                format!("{} Rd.", state.neue_dauer)
            })
            .show_ui(ui, |ui| {
                for &d in DAUER_OPTIONEN {
                    let lbl = if d == 0 { "∞".into() } else { format!("{d} Rd.") };
                    ui.selectable_value(&mut state.neue_dauer, d, lbl);
                }
            });
    });

    ui.separator();

    ui.columns(2, |cols| {
        // Teilnehmerliste
        egui::ScrollArea::vertical()
            .id_salt("combat_participants_scroll")
            .max_height(380.0)
            .show(&mut cols[0], |ui| {
                let len = state.participants.len();
                let mut move_op: Option<(String, String)> = None;
                let mut hp_op: Option<(String, i64)> = None;
                let mut toggle_eff: Option<(String, String)> = None;

                for (idx, p) in state.participants.iter().enumerate() {
                    let active = idx == state.current_turn_index;
                    let key = p.key();
                    let stroke_col = if active { colors.accent } else { colors.border_subtle };
                    egui::Frame::new()
                        .fill(colors.bg_elevated)
                        .stroke(egui::Stroke::new(if active { 2.0 } else { 1.0 }, stroke_col))
                        .corner_radius(6)
                        .inner_margin(egui::Margin::same(8))
                        .show(ui, |ui| {
                            ui.horizontal(|ui| {
                                let mut sel = state.auswahl.contains(&key);
                                if ui.checkbox(&mut sel, "").changed() {
                                    if sel {
                                        state.auswahl.insert(key.clone());
                                    } else {
                                        state.auswahl.remove(&key);
                                    }
                                }
                                if active {
                                    ui.label(egui::RichText::new("▶").color(colors.accent));
                                }
                                ui.label(egui::RichText::new(&p.name).strong());
                                ui.label(
                                    egui::RichText::new(format!("Init {}", p.initiative))
                                        .small()
                                        .color(colors.text_muted),
                                );
                                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                                    if idx + 1 < len && ui.small_button("↓").clicked() {
                                        let next_k = state.participants[idx + 1].key();
                                        move_op = Some((next_k, key.clone()));
                                    }
                                    if idx > 0 && ui.small_button("↑").clicked() {
                                        let prev_k = state.participants[idx - 1].key();
                                        move_op = Some((key.clone(), prev_k));
                                    }
                                });
                            });

                            ui.horizontal(|ui| {
                                ui.label(format!("LP {} / {}", p.hp_current, p.hp_max));
                                for d in [-10, -5, -1, 1, 5] {
                                    let lbl = if d > 0 { format!("+{d}") } else { d.to_string() };
                                    if ui.small_button(lbl).clicked() {
                                        hp_op = Some((key.clone(), d));
                                    }
                                }
                            });

                            ui.horizontal_wrapped(|ui| {
                                for &eff in STATUS_EFFECTS {
                                    let prefix = format!("{eff}:");
                                    let stack = p
                                        .status_effects
                                        .iter()
                                        .find(|e| *e == eff || e.starts_with(&prefix))
                                        .and_then(|e| e.split(':').nth(1)?.parse::<i64>().ok())
                                        .unwrap_or_else(|| {
                                            if p.status_effects.iter().any(|e| e == eff) {
                                                1
                                            } else {
                                                0
                                            }
                                        });
                                    let label = if stack > 0 {
                                        format!("{eff}:{stack}")
                                    } else {
                                        eff.to_string()
                                    };
                                    if ui.selectable_label(stack > 0, label).clicked() {
                                        toggle_eff = Some((key.clone(), eff.to_string()));
                                    }
                                }
                            });
                        });
                    ui.add_space(4.0);
                }

                if let Some((von, vor)) = move_op {
                    let (neu, new_idx) =
                        verschiebe_teilnehmer(&state.participants, state.current_turn_index, &von, &vor);
                    state.participants = neu;
                    state.current_turn_index = new_idx;
                    state.persist_if_active(db);
                }
                if let Some((k, delta)) = hp_op {
                    apply_hp_change(state, db, npcs, |pk| pk == k, delta, notify);
                }
                if let Some((k, eff)) = toggle_eff {
                    for p in &mut state.participants {
                        if p.key() != k {
                            continue;
                        }
                        let prefix = format!("{eff}:");
                        let cur = p
                            .status_effects
                            .iter()
                            .find(|e| *e == &eff || e.starts_with(&prefix))
                            .and_then(|e| e.split(':').nth(1)?.parse::<i64>().ok())
                            .unwrap_or_else(|| if p.status_effects.iter().any(|e| e == &eff) { 1 } else { 0 });
                        p.status_effects = ohne_effekt(&p.status_effects, &eff);
                        if cur >= 3 {
                            p.effekt_dauer.remove(&eff);
                        } else {
                            p.status_effects.push(format!("{eff}:{}", cur + 1));
                            if state.neue_dauer > 0 {
                                let bisher = p.effekt_dauer.get(&eff).copied().unwrap_or(0);
                                p.effekt_dauer.insert(eff.clone(), state.neue_dauer.max(bisher));
                            }
                        }
                    }
                    state.persist_if_active(db);
                }
            });

        // Kampf-Log
        cols[1].group(|ui| {
            ui.horizontal(|ui| {
                ui.label(egui::RichText::new("Kampf-Log").strong());
                ui.label("Ab Runde:");
                ui.add(egui::DragValue::new(&mut state.log_round_filter).range(1..=state.round.max(1)));
            });
            ui.separator();
            egui::ScrollArea::vertical()
                .id_salt("combat_log_scroll")
                .max_height(340.0)
                .show(ui, |ui| {
                    for e in state
                        .combat_log
                        .iter()
                        .filter(|e| e.round >= state.log_round_filter)
                        .rev()
                    {
                        ui.label(format!("[Rd. {}] {}", e.round, e.text));
                    }
                });
        });
    });
}

fn show_beute_phase(
    ui: &mut egui::Ui,
    state: &mut CombatDialogState,
    db: &mut KampagneDb,
    chars: &[Character],
    colors: &ThemeColors,
    notify: &mut dyn FnMut(String, bool),
) {
    ui.label(egui::RichText::new("Beute verteilen").heading().color(colors.accent));
    ui.add_space(4.0);
    ui.horizontal(|ui| {
        ui.add(
            egui::TextEdit::singleline(&mut state.neue_beute_name)
                .hint_text("Gegenstand / Beutestück…")
                .desired_width(240.0),
        );
        if ui.button(t("add")).clicked() && !state.neue_beute_name.trim().is_empty() {
            state.beute_zeilen.push(BeuteZeile {
                name: state.neue_beute_name.trim().to_string(),
                an: chars.first().map(|c| c.id),
            });
            state.neue_beute_name.clear();
        }
    });
    ui.add_space(6.0);

    let mut rem = None;
    for (idx, z) in state.beute_zeilen.iter_mut().enumerate() {
        ui.horizontal(|ui| {
            ui.label(&z.name);
            let sel_name = z
                .an
                .and_then(|id| chars.iter().find(|c| c.id == id))
                .map_or("— niemand —", |c| c.name.as_str())
                .to_string();
            egui::ComboBox::from_id_salt(format!("beute_char_{idx}"))
                .selected_text(sel_name)
                .show_ui(ui, |ui| {
                    ui.selectable_value(&mut z.an, None, "— niemand —");
                    for c in chars {
                        ui.selectable_value(&mut z.an, Some(c.id), &c.name);
                    }
                });
            if ui.small_button("×").clicked() {
                rem = Some(idx);
            }
        });
    }
    if let Some(i) = rem {
        state.beute_zeilen.remove(i);
    }

    ui.separator();
    ui.horizontal(|ui| {
        if ui.button("Beute übernehmen & schließen").clicked() {
            let katalog: Vec<Item> = db.get_all_items().unwrap_or_default();
            let kat_refs: Vec<KatalogEintragRef<'_>> = katalog
                .iter()
                .map(|i| KatalogEintragRef {
                    id: i.id,
                    name: &i.name,
                })
                .collect();
            let fig_refs: Vec<InventarFigur<'_>> = chars
                .iter()
                .map(|c| InventarFigur {
                    id: c.id,
                    name: &c.name,
                    inventory: &c.inventory,
                })
                .collect();
            let zuteilungen: Vec<BeuteZuteilung<'_>> = state
                .beute_zeilen
                .iter()
                .map(|z| BeuteZuteilung {
                    name: &z.name,
                    an: z.an,
                })
                .collect();
            let res = verteile_beute(&zuteilungen, &fig_refs, &kat_refs);
            for upd in res.inventare {
                let mut patch = Map::new();
                patch.insert("inventory".into(), json!(upd.inventory));
                let _ = db.update_character(upd.id, &patch);
            }
            for neu in res.neue_im_katalog {
                let mut data = Map::new();
                data.insert("name".into(), Value::String(neu));
                let _ = db.create_item(&data);
            }
            state.beute_zeilen.clear();
            state.phase = CombatPhase::Setup;
            state.open = false;
            notify("Beute verteilt.".to_string(), true);
        }
        if ui.button("Überspringen").clicked() {
            state.beute_zeilen.clear();
            state.phase = CombatPhase::Setup;
            state.open = false;
        }
    });
}

fn roll_single_initiative(
    state: &mut CombatDialogState,
    key: &str,
    chars: &[Character],
    npcs: &[Npc],
) {
    let Some(p) = state.participants.iter().find(|p| p.key() == key).cloned() else {
        return;
    };
    let bonus = compute_initiative_bonus(&p, chars, npcs);
    let total = roll_die(10).unwrap_or(5) as i64 + bonus;
    let gruppe = if state.gruppen_initiative {
        gruppen_name(&p)
    } else {
        None
    };
    for q in &mut state.participants {
        if q.key() == key || (gruppe.is_some() && gruppen_name(q) == gruppe) {
            q.initiative = total;
        }
    }
    state.combat_log.push(CombatLogEntry {
        text: format!("{} würfelt Initiative: {total} (+{bonus})", p.name),
        round: state.round,
    });
}

fn roll_all_initiative(
    state: &mut CombatDialogState,
    chars: &[Character],
    npcs: &[Npc],
    nur_gegner: bool,
) {
    let mut cache: BTreeMap<String, i64> = BTreeMap::new();
    for p in &mut state.participants {
        if nur_gegner && p.is_player {
            continue;
        }
        let grp = if state.gruppen_initiative {
            gruppen_name(p)
        } else {
            None
        };
        if let Some(ref g) = grp {
            if let Some(&val) = cache.get(g) {
                p.initiative = val;
                continue;
            }
        }
        let bonus = compute_initiative_bonus(p, chars, npcs);
        let total = roll_die(10).unwrap_or(5) as i64 + bonus;
        p.initiative = total;
        if let Some(g) = grp {
            cache.insert(g, total);
        }
        state.combat_log.push(CombatLogEntry {
            text: format!("{} Initiative: {total}", p.name),
            round: state.round,
        });
    }
}

fn apply_hp_change(
    state: &mut CombatDialogState,
    db: &KampagneDb,
    npcs: &[Npc],
    trifft: impl Fn(&str) -> bool,
    delta: i64,
    notify: &mut dyn FnMut(String, bool),
) {
    let vorher = state.participants.clone();
    for p in &mut state.participants {
        if !trifft(&p.key()) {
            continue;
        }
        let alt = p.hp_current;
        let (neu, grund) = aendere_lp(p, delta);
        *p = neu;
        state.combat_log.push(CombatLogEntry {
            text: format!(
                "{}: LP {} → {} ({:+})",
                p.name, alt, p.hp_current, delta
            ),
            round: state.round,
        });
        if let Some(g) = grund {
            let msg = match g {
                LpGrund::Tot => format!("{} fällt auf 0 LP!", p.name),
                LpGrund::Schwer => format!("{} ist durch schweren Schaden bewusstlos!", p.name),
                LpGrund::Unter10 => format!("{} fällt unter 10 LP und wird bewusstlos!", p.name),
            };
            state.combat_log.push(CombatLogEntry {
                text: msg.clone(),
                round: state.round,
            });
            notify(msg, g == LpGrund::Tot);
        }
    }

    let moral_vorher: Vec<KampfTeilnehmer<'_>> = vorher
        .iter()
        .map(|p| KampfTeilnehmer {
            id: p.id,
            is_player: p.is_player,
            hp_current: p.hp_current,
            hp_max: p.hp_max,
            role: None,
        })
        .collect();
    let moral_nachher: Vec<KampfTeilnehmer<'_>> = state
        .participants
        .iter()
        .map(|p| KampfTeilnehmer {
            id: p.id,
            is_player: p.is_player,
            hp_current: p.hp_current,
            hp_max: p.hp_max,
            role: None,
        })
        .collect();
    let moral_npcs: Vec<NpcRolle<'_>> = npcs
        .iter()
        .map(|n| NpcRolle {
            id: n.id,
            role: &n.role,
        })
        .collect();
    if let Some(anlass) = moral_anlass(&moral_vorher, &moral_nachher, &moral_npcs) {
        state.combat_log.push(CombatLogEntry {
            text: format!("Moral-Probe der Gegner fällig (Wert {}).", anlass.wert),
            round: state.round,
        });
        state.moral = Some(anlass);
    }

    state.persist_if_active(db);
}
