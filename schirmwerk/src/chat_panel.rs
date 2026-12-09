//! KI-Chat-Seitenleiste: zwei Verläufe (`spiel` / `vorbereitung`), Streaming-SSE,
//! Tool-Rückfrage-Warteschlange, Abbruch, interne Verlinkungen und per-Antwort-Undo.

use std::collections::VecDeque;
use std::sync::{mpsc, Arc};
use std::time::{SystemTime, UNIX_EPOCH};

use eframe::egui;
use serde_json::Value;

use schirmwerk_core::chat_links::{lese_link_ziel, verlinke_namen, LinkEintrag};
use schirmwerk_core::constants::{MAX_TOOL_ITERATIONS, MAX_VERLAUF_NACHRICHTEN};
use schirmwerk_core::db::context::build_context;
use schirmwerk_core::db::{BestiaryDb, KampagneDb};
use schirmwerk_core::i18n::{t, t_params};
use schirmwerk_core::ki_client::{
    spawn_model_turn, ApiChatMessage, ApiToolCall, CancelHandle, ChatRequestConfig, StreamEvent,
};
use schirmwerk_core::regelwerk_text::RegelwerkText;
use schirmwerk_core::settings::{AppSettings, SettingsStore};
use schirmwerk_core::system_prompt::build_system_prompt;
use schirmwerk_core::tool_executor::execute_tool;
use schirmwerk_core::tools::{is_write_tool, tool_human_description, tools_schema};

use crate::dialogs::search::SprungZiel;
use crate::theme::ThemeColors;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Default)]
pub enum ChatThread {
    #[default]
    Spiel,
    Vorbereitung,
}

impl ChatThread {
    pub fn as_str(self) -> &'static str {
        match self {
            ChatThread::Spiel => "spiel",
            ChatThread::Vorbereitung => "vorbereitung",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum UiChatRole {
    User,
    Assistant,
    Error,
}

#[derive(Debug, Clone)]
pub struct UiChatMessage {
    pub id: String,
    pub role: UiChatRole,
    pub content: String,
    pub request_id: Option<String>,
    pub aenderungen: usize,
    pub created_at: String,
    pub is_welcome: bool,
}

fn welcome_message() -> UiChatMessage {
    UiChatMessage {
        id: "welcome".into(),
        role: UiChatRole::Assistant,
        content: [
            "Willkommen bei **Schirmwerk**.",
            "",
            "- Schreibe eine Nachricht und drücke **Enter** zum Senden.",
            "- **Shift+Enter** macht eine neue Zeile.",
        ]
        .join("\n"),
        request_id: None,
        aenderungen: 0,
        created_at: String::new(),
        is_welcome: true,
    }
}

const QUICK_PROMPTS: &[(&str, &str)] = &[
    (
        "Szene",
        "Beschreibe die aktuelle Szene atmosphärisch für die Spieler.",
    ),
    (
        "NPC",
        "Lass den wichtigsten NPC der aktuellen Szene sprechen.",
    ),
    (
        "Encounter",
        "Erstelle einen spannenden Zufallsencounter passend zur aktuellen Szene.",
    ),
    (
        "Hint",
        "Gib einen subtilen Hinweis für die Spieler auf den nächsten Handlungsstrang.",
    ),
    (
        "Zusammenfassung",
        "Fasse die bisherigen Ereignisse kurz zusammen.",
    ),
    (
        "Ort",
        "Beschreibe den aktuellen Ort detailliert mit Atmosphäre und wichtigen Details.",
    ),
    (
        "Gegner",
        "Erstelle einen interessanten Gegner passend zum aktuellen Spiellevel.",
    ),
];

struct ActiveChatTurn {
    request_id: String,
    thread: ChatThread,
    iteration: usize,
    conversation: Vec<ApiChatMessage>,
    cancel: CancelHandle,
    rx: mpsc::Receiver<StreamEvent>,
    pending_tools: VecDeque<ApiToolCall>,
    auto_approve_turn: bool,
    user_aborted: bool,
    model_running: bool,
}

#[derive(Default)]
pub struct ChatPanelState {
    pub thread: ChatThread,
    pub messages: Vec<UiChatMessage>,
    pub input: String,
    pub input_had_focus: bool,
    pub error_banner: String,
    pub loaded_key: Option<(String, ChatThread)>,
    pub link_cache_campaign: Option<String>,
    pub link_entries: Vec<LinkEintrag>,
    pub clear_confirm_open: bool,
    pub undo_confirm: Option<(String, String, usize)>, // (msg_id, request_id, n)
    pub pending_external_prompt: Option<(Option<ChatThread>, String)>,
    active: Option<ActiveChatTurn>,
    pub scroll_to_bottom: bool,
    pub msg_seq: u64,
}

#[derive(Default)]
pub struct ChatPanelActions {
    pub jump: Option<SprungZiel>,
    pub toast: Option<(String, bool)>,
    pub data_changed: bool,
    pub open_changelog: bool,
}

impl ChatPanelState {
    pub fn invalidate(&mut self) {
        if let Some(ref mut act) = self.active {
            act.user_aborted = true;
            act.cancel.abort();
        }
        self.active = None;
        self.loaded_key = None;
        self.link_cache_campaign = None;
        self.error_banner.clear();
    }

    pub fn queue_prompt(&mut self, thread: Option<ChatThread>, prompt: impl Into<String>) {
        let p = prompt.into();
        if !p.trim().is_empty() {
            self.pending_external_prompt = Some((thread, p));
        }
    }

    pub fn is_loading(&self) -> bool {
        self.active.is_some()
    }

    pub fn abort_active(&mut self, db: Option<&KampagneDb>) {
        let Some(mut act) = self.active.take() else {
            return;
        };
        act.user_aborted = true;
        act.cancel.abort();
        finalize_aborted_turn(&mut self.messages, &act, db);
        self.error_banner.clear();
    }
}

fn finalize_aborted_turn(
    messages: &mut Vec<UiChatMessage>,
    act: &ActiveChatTurn,
    db: Option<&KampagneDb>,
) {
    if let Some(pos) = messages
        .iter()
        .position(|m| m.request_id.as_deref() == Some(&act.request_id) && m.role == UiChatRole::Assistant)
    {
        if messages[pos].content.trim().is_empty() {
            messages.remove(pos);
        } else {
            messages[pos].content.push_str("\n\n*[abgebrochen]*");
            if let Some(db) = db {
                let _ = db.append_chat_message(
                    "assistant",
                    &messages[pos].content,
                    act.thread.as_str(),
                    Some(&act.request_id),
                );
                messages[pos].aenderungen = db
                    .zaehle_quelle(&format!("ki:{}", act.request_id))
                    .unwrap_or(0);
            }
        }
    }
}

fn ensure_loaded(state: &mut ChatPanelState, db: Option<&KampagneDb>) {
    let Some(db) = db else {
        return;
    };
    let campaign = db.name().to_string();
    let key = (campaign.clone(), state.thread);
    if state.loaded_key.as_ref() == Some(&key) {
        return;
    }

    let rows = db
        .list_chat_messages(state.thread.as_str(), 200)
        .unwrap_or_default();
    if rows.is_empty() {
        state.messages = vec![welcome_message()];
    } else {
        state.messages = rows
            .into_iter()
            .map(|r| {
                let role = match r.role.as_str() {
                    "user" => UiChatRole::User,
                    "error" => UiChatRole::Error,
                    _ => UiChatRole::Assistant,
                };
                let aenderungen = r
                    .request_id
                    .as_deref()
                    .and_then(|rid| db.zaehle_quelle(&format!("ki:{rid}")).ok())
                    .unwrap_or(0);
                UiChatMessage {
                    id: format!("db-{}", r.id),
                    role,
                    content: r.content,
                    request_id: r.request_id,
                    aenderungen,
                    created_at: format_short_time(&r.created_at),
                    is_welcome: false,
                }
            })
            .collect();
    }
    state.loaded_key = Some(key);
    refresh_link_entries(state, db);
    state.scroll_to_bottom = true;
}

fn refresh_link_entries(state: &mut ChatPanelState, db: &KampagneDb) {
    let mut entries = Vec::new();
    for c in db.get_all_characters().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: c.name,
            entity_type: "characters".into(),
            id: c.id,
        });
    }
    for n in db.get_all_npcs().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: n.name,
            entity_type: "npcs".into(),
            id: n.id,
        });
    }
    for l in db.get_all_locations().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: l.name,
            entity_type: "locations".into(),
            id: l.id,
        });
    }
    for s in db.get_all_story_scenes().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: s.title,
            entity_type: "story_scenes".into(),
            id: s.id,
        });
    }
    for q in db.get_all_quests().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: q.title,
            entity_type: "quests".into(),
            id: q.id,
        });
    }
    for f in db.get_all_factions().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: f.name,
            entity_type: "factions".into(),
            id: f.id,
        });
    }
    for i in db.get_all_items().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: i.name,
            entity_type: "items".into(),
            id: i.id,
        });
    }
    for c in db.get_all_clues().unwrap_or_default() {
        entries.push(LinkEintrag {
            name: c.title,
            entity_type: "clues".into(),
            id: c.id,
        });
    }
    state.link_entries = entries;
    state.link_cache_campaign = Some(db.name().to_string());
}

fn unix_millis() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

fn current_hhmm() -> String {
    let iso = schirmwerk_core::zeit::format_lokal(&schirmwerk_core::zeit::jetzt_iso_utc());
    format_short_time(&iso)
}

fn next_seq(state: &mut ChatPanelState) -> u64 {
    state.msg_seq = state.msg_seq.wrapping_add(1);
    state.msg_seq
}

fn format_short_time(raw: &str) -> String {
    if let Some(time_part) = raw.split(['T', ' ']).nth(1) {
        if time_part.len() >= 5 {
            return time_part[..5].to_string();
        }
    }
    String::new()
}

fn build_request_config(settings: &AppSettings, store: &SettingsStore) -> ChatRequestConfig {
    let key = store
        .resolve_provider_key(settings, &settings.api.api_backend)
        .unwrap_or_default();
    ChatRequestConfig {
        api_backend: settings.api.api_backend.clone(),
        api_key: key,
        ollama_endpoint: settings.api.ollama_endpoint.clone(),
        model: settings.api.model.clone(),
        temperature: settings.api.temperature,
        max_tokens: settings.api.max_tokens,
        tools: tools_schema(),
        stream: true,
    }
}

fn start_send_message(
    ctx: &egui::Context,
    state: &mut ChatPanelState,
    db: Option<&KampagneDb>,
    rules: &RegelwerkText,
    settings: &AppSettings,
    store: &SettingsStore,
    raw_input: &str,
) {
    let content = raw_input.trim_end();
    if content.trim().is_empty() || state.active.is_some() {
        return;
    }

    let Some(db) = db else {
        state.error_banner = "Keine Kampagnendatenbank geöffnet.".into();
        return;
    };

    state.error_banner.clear();

    let seq = next_seq(state);
    let request_id = format!("chat-{}-{seq}", unix_millis());
    let now_time = current_hhmm();

    let _ = db.append_chat_message("user", content, state.thread.as_str(), None);

    state.messages.push(UiChatMessage {
        id: format!("u-{seq}"),
        role: UiChatRole::User,
        content: content.to_string(),
        request_id: None,
        aenderungen: 0,
        created_at: now_time.clone(),
        is_welcome: false,
    });

    let sys_prompt = if let Ok(context) = build_context(db) {
        build_system_prompt(
            &context,
            &rules.fuer_prompt(),
            settings.use_custom_prompt,
            &settings.system_prompt,
            &settings.locale,
        )
    } else {
        build_system_prompt(
            &schirmwerk_core::db::context::CampaignContext {
                active_campaign: db.name().to_string(),
                characters: vec![],
                npcs: vec![],
                current_scene: None,
                location: None,
                last_session: None,
                kalender: Default::default(),
                fristen: vec![],
                factions: vec![],
                sicherheit: Default::default(),
                item_filter: Default::default(),
            },
            &rules.fuer_prompt(),
            settings.use_custom_prompt,
            &settings.system_prompt,
            &settings.locale,
        )
    };

    let mut api_msgs = vec![ApiChatMessage::simple("system", sys_prompt)];
    let history: Vec<&UiChatMessage> = state
        .messages
        .iter()
        .filter(|m| !m.is_welcome && matches!(m.role, UiChatRole::User | UiChatRole::Assistant))
        .collect();
    let skip = history.len().saturating_sub(MAX_VERLAUF_NACHRICHTEN);
    for m in history.into_iter().skip(skip) {
        let role = match m.role {
            UiChatRole::User => "user",
            _ => "assistant",
        };
        api_msgs.push(ApiChatMessage::simple(role, m.content.clone()));
    }

    let a_seq = next_seq(state);
    state.messages.push(UiChatMessage {
        id: format!("a-{a_seq}"),
        role: UiChatRole::Assistant,
        content: String::new(),
        request_id: Some(request_id.clone()),
        aenderungen: 0,
        created_at: now_time,
        is_welcome: false,
    });
    state.scroll_to_bottom = true;

    let (tx, rx) = mpsc::channel();
    let ctx_clone = ctx.clone();
    let wake: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
        ctx_clone.request_repaint();
    });
    let cfg = build_request_config(settings, store);
    let cancel = spawn_model_turn(request_id.clone(), api_msgs.clone(), cfg, tx, wake);

    state.active = Some(ActiveChatTurn {
        request_id,
        thread: state.thread,
        iteration: 0,
        conversation: api_msgs,
        cancel,
        rx,
        pending_tools: VecDeque::new(),
        auto_approve_turn: false,
        user_aborted: false,
        model_running: true,
    });
}

fn spawn_next_iteration(
    ctx: &egui::Context,
    act: &mut ActiveChatTurn,
    settings: &AppSettings,
    store: &SettingsStore,
) {
    act.iteration += 1;
    let (tx, rx) = mpsc::channel();
    let ctx_clone = ctx.clone();
    let wake: Arc<dyn Fn() + Send + Sync> = Arc::new(move || {
        ctx_clone.request_repaint();
    });
    let cfg = build_request_config(settings, store);
    act.cancel = spawn_model_turn(
        act.request_id.clone(),
        act.conversation.clone(),
        cfg,
        tx,
        wake,
    );
    act.rx = rx;
    act.model_running = true;
}

fn append_to_assistant_bubble(messages: &mut [UiChatMessage], request_id: &str, text: &str) {
    if let Some(msg) = messages.iter_mut().rev().find(|m| {
        m.request_id.as_deref() == Some(request_id) && m.role == UiChatRole::Assistant
    }) {
        msg.content.push_str(text);
    }
}

fn poll_active_chat(
    ctx: &egui::Context,
    state: &mut ChatPanelState,
    mut db: Option<&mut KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    settings: &AppSettings,
    store: &SettingsStore,
    actions: &mut ChatPanelActions,
) {
    let Some(mut act) = state.active.take() else {
        return;
    };

    let mut finished_completely = false;
    let mut error_to_report: Option<String> = None;

    while let Ok(ev) = act.rx.try_recv() {
        match ev {
            StreamEvent::Delta { request_id, text } if request_id == act.request_id => {
                append_to_assistant_bubble(&mut state.messages, &request_id, &text);
                state.scroll_to_bottom = true;
            }
            StreamEvent::Aborted { request_id } if request_id == act.request_id => {
                act.model_running = false;
                finalize_aborted_turn(&mut state.messages, &act, db.as_deref());
                state.error_banner.clear();
                return;
            }
            StreamEvent::Error {
                request_id,
                message,
            } if request_id == act.request_id => {
                act.model_running = false;
                if act.user_aborted {
                    finalize_aborted_turn(&mut state.messages, &act, db.as_deref());
                    state.error_banner.clear();
                    return;
                }
                error_to_report = Some(message);
                break;
            }
            StreamEvent::Finished { request_id, result } if request_id == act.request_id => {
                act.model_running = false;
                let letzte_runde = act.iteration + 1 >= MAX_TOOL_ITERATIONS;
                if result.tool_calls.is_empty() || letzte_runde {
                    if result.content.is_empty() && letzte_runde {
                        append_to_assistant_bubble(
                            &mut state.messages,
                            &request_id,
                            "Maximale Tool-Iterationen erreicht.",
                        );
                    }
                    finished_completely = true;
                } else {
                    act.conversation.push(ApiChatMessage {
                        role: "assistant".into(),
                        content: result.content,
                        tool_calls: result.tool_calls.clone(),
                        tool_call_id: None,
                    });
                    for tc in result.tool_calls {
                        act.pending_tools.push_back(tc);
                    }
                }
            }
            _ => {}
        }
    }

    if let Some(err_msg) = error_to_report {
        if let Some(pos) = state.messages.iter().position(|m| {
            m.request_id.as_deref() == Some(&act.request_id) && m.role == UiChatRole::Assistant
        }) {
            state.messages.remove(pos);
        }
        let e_seq = next_seq(state);
        state.messages.push(UiChatMessage {
            id: format!("e-{e_seq}"),
            role: UiChatRole::Error,
            content: err_msg.clone(),
            request_id: None,
            aenderungen: 0,
            created_at: current_hhmm(),
            is_welcome: false,
        });
        state.error_banner = err_msg;
        state.scroll_to_bottom = true;
        return;
    }

    // Automatische (Lese-)Werkzeuge abarbeiten, bis die nächste Schreib-Rückfrage ansteht
    if !act.model_running && !finished_completely {
        while let Some(front) = act.pending_tools.front() {
            if is_write_tool(&front.function_name) && !act.auto_approve_turn {
                break;
            }
            let tc = act.pending_tools.pop_front().unwrap();
            let result_text = execute_tool_call_in_db(
                &mut state.messages,
                &act.request_id,
                &tc,
                db.as_deref_mut(),
                bestiary,
                rules,
            );
            act.conversation.push(ApiChatMessage {
                role: "tool".into(),
                content: result_text,
                tool_calls: Vec::new(),
                tool_call_id: Some(tc.id),
            });
            state.scroll_to_bottom = true;
        }

        if act.pending_tools.is_empty() {
            if act.iteration + 1 >= MAX_TOOL_ITERATIONS {
                finished_completely = true;
            } else {
                spawn_next_iteration(ctx, &mut act, settings, store);
            }
        }
    }

    if finished_completely {
        if let Some(msg) = state.messages.iter_mut().rev().find(|m| {
            m.request_id.as_deref() == Some(&act.request_id) && m.role == UiChatRole::Assistant
        }) {
            if let Some(db) = db.as_deref() {
                let _ = db.append_chat_message(
                    "assistant",
                    &msg.content,
                    act.thread.as_str(),
                    Some(&act.request_id),
                );
                msg.aenderungen = db
                    .zaehle_quelle(&format!("ki:{}", act.request_id))
                    .unwrap_or(0);
                if msg.aenderungen > 0 {
                    actions.data_changed = true;
                }
                refresh_link_entries(state, db);
            }
        }
        return;
    }

    state.active = Some(act);
}

fn execute_tool_call_in_db(
    messages: &mut [UiChatMessage],
    request_id: &str,
    tc: &ApiToolCall,
    db: Option<&mut KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
) -> String {
    append_to_assistant_bubble(
        messages,
        request_id,
        &format!("\n\n*[Tool: {}]*\n", tc.function_name),
    );
    let args: Value = serde_json::from_str(&tc.arguments).unwrap_or_else(|_| Value::Object(Default::default()));
    let Some(db) = db else {
        return "[ERROR:EXECUTION_ERROR] Keine Kampagnendatenbank geöffnet.".into();
    };
    let quelle = format!("ki:{request_id}");
    db.mit_quelle(&quelle, |db| {
        Ok(execute_tool(db, bestiary, rules, &tc.function_name, &args))
    })
    .unwrap_or_else(|e| format!("[ERROR:EXECUTION_ERROR] {e}"))
}

pub fn show_chat_panel(
    ctx: &egui::Context,
    ui: &mut egui::Ui,
    state: &mut ChatPanelState,
    width: &mut f32,
    collapsed: bool,
    mut db: Option<&mut KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    settings: &AppSettings,
    store: &SettingsStore,
    colors: &ThemeColors,
) -> ChatPanelActions {
    let mut actions = ChatPanelActions::default();

    ensure_loaded(state, db.as_deref());

    // Externe Aufträge aus anderen Tabs (z.B. "Was bisher geschah")
    if state.active.is_none() {
        if let Some((target_thread, prompt)) = state.pending_external_prompt.take() {
            if let Some(th) = target_thread {
                if state.thread != th {
                    state.thread = th;
                    state.loaded_key = None;
                    ensure_loaded(state, db.as_deref());
                }
            }
            start_send_message(ctx, state, db.as_deref(), rules, settings, store, &prompt);
        }
    }

    poll_active_chat(
        ctx,
        state,
        db.as_deref_mut(),
        bestiary,
        rules,
        settings,
        store,
        &mut actions,
    );

    if collapsed {
        // Auch wenn eingeklappt: Rückfragen und Stream-Modals im Blick behalten
        show_tool_confirm_modal(
            ctx,
            state,
            db.as_deref_mut(),
            bestiary,
            rules,
            settings,
            store,
            colors,
            &mut actions,
        );
        return actions;
    }

    let panel_resp = egui::Panel::right("chat_side_panel")
        .resizable(true)
        .default_size(*width)
        .size_range(290.0..=640.0)
        .frame(
            egui::Frame::new()
                .fill(colors.bg_elevated)
                .inner_margin(egui::Margin::same(10))
                .stroke(egui::Stroke::new(1.0, colors.border_subtle)),
        )
        .show(ui, |ui| {
            // Kopfzeile
            ui.horizontal(|ui| {
                ui.label(
                    egui::RichText::new(t("chatTitle"))
                        .strong()
                        .color(colors.accent),
                );
                ui.with_layout(egui::Layout::right_to_left(egui::Align::Center), |ui| {
                    let loading = state.is_loading();
                    if ui
                        .add_enabled(!loading, egui::Button::new(t("chatClearButton")).small())
                        .on_hover_text(t("chatClearTitle"))
                        .clicked()
                    {
                        state.clear_confirm_open = true;
                    }
                    if ui
                        .small_button(t("chatChangelogButton"))
                        .on_hover_text(t("chatChangelogTitle"))
                        .clicked()
                    {
                        actions.open_changelog = true;
                    }
                });
            });

            if let Some(ref db_ref) = db {
                let mut parts = Vec::new();
                if rules.ist_verfuegbar() {
                    parts.push(t("chatContextRules"));
                }
                if let Ok(ctx_data) = build_context(db_ref) {
                    parts.push(t_params(
                        "chatContextChars",
                        &[("n", &ctx_data.characters.len().to_string())],
                    ));
                    parts.push(t_params(
                        "chatContextNpcs",
                        &[("n", &ctx_data.npcs.len().to_string())],
                    ));
                    if let Some(sc) = ctx_data.current_scene {
                        parts.push(sc.title);
                    }
                }
                if !parts.is_empty() {
                    ui.label(
                        egui::RichText::new(parts.join(" · "))
                            .small()
                            .color(colors.text_muted),
                    );
                }
            }

            ui.add_space(4.0);
            // Thread-Umschalter (Spielabend / Vorbereitung)
            let loading = state.is_loading();
            ui.horizontal(|ui| {
                for (th, key, tip_key) in [
                    (ChatThread::Spiel, "chatThreadGame", "chatThreadGameTitle"),
                    (
                        ChatThread::Vorbereitung,
                        "chatThreadPrep",
                        "chatThreadPrepTitle",
                    ),
                ] {
                    let enabled = !loading || state.thread == th;
                    let selected = state.thread == th;
                    if ui
                        .add_enabled(enabled, egui::Button::selectable(selected, t(key)))
                        .on_hover_text(t(tip_key))
                        .clicked()
                        && state.thread != th
                    {
                        state.thread = th;
                        state.loaded_key = None;
                        ensure_loaded(state, db.as_deref());
                    }
                }
            });
            ui.separator();

            // Nachrichtenverlauf + Composer-Aufteilung
            let footer_reserve = if state.error_banner.is_empty() {
                138.0
            } else {
                168.0
            };
            let list_height = (ui.available_height() - footer_reserve).max(120.0);

            egui::ScrollArea::vertical()
                .id_salt(("chat_messages_scroll", state.thread))
                .max_height(list_height)
                .auto_shrink([false, false])
                .stick_to_bottom(true)
                .show(ui, |ui| {
                    let link_entries = state.link_entries.clone();
                    let mut undo_click: Option<(String, String, usize)> = None;

                    for msg in &state.messages {
                        let (label, accent, bg) = match msg.role {
                            UiChatRole::User => (
                                t("chatRoleUser"),
                                colors.accent,
                                colors.accent_soft,
                            ),
                            UiChatRole::Assistant => (
                                t("chatRoleAssistant"),
                                colors.success,
                                colors.bg,
                            ),
                            UiChatRole::Error => (
                                t("error"),
                                colors.danger,
                                colors.bg,
                            ),
                        };

                        egui::Frame::new()
                            .fill(bg)
                            .stroke(egui::Stroke::new(1.0, colors.border_subtle))
                            .corner_radius(6)
                            .inner_margin(egui::Margin::same(8))
                            .show(ui, |ui| {
                                ui.set_min_width(ui.available_width());
                                ui.horizontal(|ui| {
                                    ui.label(egui::RichText::new(label).small().strong().color(accent));
                                    if !msg.created_at.is_empty() {
                                        ui.with_layout(
                                            egui::Layout::right_to_left(egui::Align::Center),
                                            |ui| {
                                                ui.label(
                                                    egui::RichText::new(&msg.created_at)
                                                        .small()
                                                        .color(colors.text_muted),
                                                );
                                            },
                                        );
                                    }
                                });
                                ui.add_space(2.0);

                                match msg.role {
                                    UiChatRole::Assistant => {
                                        let linked = if msg.is_welcome {
                                            msg.content.clone()
                                        } else {
                                            verlinke_namen(&msg.content, &link_entries)
                                        };
                                        render_assistant_markdown(
                                            ui,
                                            &linked,
                                            colors,
                                            &mut actions.jump,
                                        );
                                        if msg.aenderungen > 0 {
                                            if let Some(ref rid) = msg.request_id {
                                                ui.add_space(4.0);
                                                let btn_lbl = t_params(
                                                    "chatUndoButton",
                                                    &[("n", &msg.aenderungen.to_string())],
                                                );
                                                if ui
                                                    .small_button(btn_lbl)
                                                    .on_hover_text(t("chatUndoHint"))
                                                    .clicked()
                                                {
                                                    undo_click = Some((
                                                        msg.id.clone(),
                                                        rid.clone(),
                                                        msg.aenderungen,
                                                    ));
                                                }
                                            }
                                        }
                                    }
                                    UiChatRole::User => {
                                        ui.label(egui::RichText::new(&msg.content).color(colors.text));
                                    }
                                    UiChatRole::Error => {
                                        ui.colored_label(colors.danger, &msg.content);
                                    }
                                }
                            });
                        ui.add_space(6.0);
                    }

                    if state.is_loading() {
                        let waiting_text = if state
                            .active
                            .as_ref()
                            .is_some_and(|a| !a.pending_tools.is_empty())
                        {
                            "Warte auf Rückfrage-Bestätigung…"
                        } else {
                            "Antwort wird empfangen…"
                        };
                        ui.horizontal(|ui| {
                            ui.spinner();
                            ui.label(egui::RichText::new(waiting_text).small().color(colors.text_muted));
                        });
                    }

                    if let Some(undo_req) = undo_click {
                        state.undo_confirm = Some(undo_req);
                    }
                    if state.scroll_to_bottom {
                        ui.scroll_to_cursor(Some(egui::Align::BOTTOM));
                        state.scroll_to_bottom = false;
                    }
                });

            ui.separator();

            // Quick-Prompts
            let mut clicked_quick: Option<String> = None;
            ui.horizontal_wrapped(|ui| {
                ui.spacing_mut().item_spacing = egui::vec2(4.0, 4.0);
                for (label, prompt) in QUICK_PROMPTS {
                    if ui
                        .add_enabled(!state.is_loading(), egui::Button::new(*label).small())
                        .on_hover_text(*prompt)
                        .clicked()
                    {
                        clicked_quick = Some((*prompt).to_string());
                    }
                }
            });
            if let Some(p) = clicked_quick {
                start_send_message(ctx, state, db.as_deref(), rules, settings, store, &p);
            }

            ui.add_space(4.0);

            // Enter ohne Shift sendet die Nachricht
            let enter_to_send = state.input_had_focus
                && !state.is_loading()
                && !state.input.trim().is_empty()
                && ui.input_mut(|i| i.consume_key(egui::Modifiers::NONE, egui::Key::Enter));

            let mut send_clicked = false;
            let mut abort_clicked = false;

            ui.horizontal(|ui| {
                let is_loading = state.is_loading();
                let edit = egui::TextEdit::multiline(&mut state.input)
                    .hint_text(t("placeholderChat"))
                    .desired_rows(3)
                    .desired_width((ui.available_width() - 88.0).max(120.0))
                    .interactive(!is_loading);
                let resp = ui.add(edit);
                state.input_had_focus = resp.has_focus();

                ui.vertical(|ui| {
                    if is_loading {
                        if ui
                            .button(egui::RichText::new(t("chatAbort")).color(colors.danger))
                            .clicked()
                        {
                            abort_clicked = true;
                        }
                    } else {
                        let can_send = !state.input.trim().is_empty();
                        if ui
                            .add_enabled(can_send, egui::Button::new(t("chatSend")))
                            .clicked()
                        {
                            send_clicked = true;
                        }
                    }
                });
            });

            if enter_to_send || send_clicked {
                let txt = std::mem::take(&mut state.input);
                start_send_message(ctx, state, db.as_deref(), rules, settings, store, &txt);
            }
            if abort_clicked {
                state.abort_active(db.as_deref());
            }

            if !state.error_banner.is_empty() {
                ui.colored_label(
                    colors.danger,
                    t_params("errorPrefix", &[("message", &state.error_banner)]),
                );
            }
            ui.label(
                egui::RichText::new(t("chatInputHint"))
                    .small()
                    .color(colors.text_muted),
            );
        });

    *width = panel_resp.response.rect.width().clamp(290.0, 640.0);

    // Bestätigungs-Modals
    show_clear_confirm_modal(ctx, state, db.as_deref(), &mut actions);
    show_undo_confirm_modal(ctx, state, db.as_deref_mut(), &mut actions);
    show_tool_confirm_modal(
        ctx,
        state,
        db.as_deref_mut(),
        bestiary,
        rules,
        settings,
        store,
        colors,
        &mut actions,
    );

    actions
}

fn show_clear_confirm_modal(
    ctx: &egui::Context,
    state: &mut ChatPanelState,
    db: Option<&KampagneDb>,
    actions: &mut ChatPanelActions,
) {
    if !state.clear_confirm_open {
        return;
    }
    let mut open = true;
    egui::Window::new(t("chatClearTitle"))
        .open(&mut open)
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.label(t("chatClearConfirm"));
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                if ui.button(t("delete")).clicked() {
                    if let Some(db) = db {
                        match db.clear_chat_messages(state.thread.as_str()) {
                            Ok(()) => {
                                state.messages = vec![welcome_message()];
                                state.error_banner.clear();
                                actions.toast = Some(("Chat-Verlauf gelöscht.".into(), true));
                            }
                            Err(e) => {
                                state.error_banner = e.to_string();
                            }
                        }
                    }
                    state.clear_confirm_open = false;
                }
                if ui.button(t("cancel")).clicked() {
                    state.clear_confirm_open = false;
                }
            });
        });
    if !open {
        state.clear_confirm_open = false;
    }
}

fn show_undo_confirm_modal(
    ctx: &egui::Context,
    state: &mut ChatPanelState,
    db: Option<&mut KampagneDb>,
    actions: &mut ChatPanelActions,
) {
    let Some((msg_id, request_id, n)) = state.undo_confirm.clone() else {
        return;
    };
    let mut close = false;
    egui::Window::new(t("chatUndoTitle"))
        .collapsible(false)
        .resizable(false)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.label(t_params("chatUndoConfirm", &[("n", &n.to_string())]));
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                if ui.button(t("chatUndoAction")).clicked() {
                    if let Some(db) = db {
                        match db.undo_quelle(&format!("ki:{request_id}")) {
                            Ok(res) if res.ok => {
                                if let Some(m) = state.messages.iter_mut().find(|m| m.id == msg_id) {
                                    m.aenderungen = 0;
                                }
                                actions.data_changed = true;
                                actions.toast = Some((
                                    t_params("chatUndoDone", &[("n", &res.anzahl.to_string())]),
                                    true,
                                ));
                            }
                            Ok(res) => {
                                actions.toast = Some((
                                    t_params("chatUndoPartial", &[("fehler", &res.fehler.join("; "))]),
                                    false,
                                ));
                            }
                            Err(e) => {
                                actions.toast = Some((e.to_string(), false));
                            }
                        }
                    }
                    close = true;
                }
                if ui.button(t("cancel")).clicked() {
                    close = true;
                }
            });
        });
    if close {
        state.undo_confirm = None;
    }
}

#[allow(clippy::too_many_arguments)]
fn show_tool_confirm_modal(
    ctx: &egui::Context,
    state: &mut ChatPanelState,
    mut db: Option<&mut KampagneDb>,
    bestiary: Option<&BestiaryDb>,
    rules: &RegelwerkText,
    settings: &AppSettings,
    store: &SettingsStore,
    colors: &ThemeColors,
    actions: &mut ChatPanelActions,
) {
    let front_preview = match state.active.as_ref().and_then(|a| a.pending_tools.front()) {
        Some(tc)
            if !state.active.as_ref().unwrap().model_running
                && is_write_tool(&tc.function_name)
                && !state.active.as_ref().unwrap().auto_approve_turn =>
        {
            tc.clone()
        }
        _ => return,
    };

    let args: Value =
        serde_json::from_str(&front_preview.arguments).unwrap_or_else(|_| Value::Object(Default::default()));
    let summary = tool_human_description(&front_preview.function_name, &args);
    let pretty_args = serde_json::to_string_pretty(&args).unwrap_or_else(|_| front_preview.arguments.clone());

    let mut decision: Option<bool> = None;
    let mut approve_all = false;
    let mut abort_all = false;

    egui::Window::new("KI-Änderung bestätigen")
        .collapsible(false)
        .resizable(true)
        .default_width(460.0)
        .anchor(egui::Align2::CENTER_CENTER, [0.0, 0.0])
        .show(ctx, |ui| {
            ui.label(
                egui::RichText::new(&summary)
                    .strong()
                    .color(colors.accent),
            );
            ui.add_space(4.0);
            ui.label(
                egui::RichText::new(format!("Werkzeug: {}", front_preview.function_name))
                    .small()
                    .color(colors.text_muted),
            );
            ui.add_space(4.0);
            egui::ScrollArea::vertical()
                .id_salt("tool_confirm_args_scroll")
                .max_height(160.0)
                .show(ui, |ui| {
                    ui.monospace(&pretty_args);
                });
            ui.add_space(8.0);
            ui.horizontal(|ui| {
                if ui.button("Ausführen").clicked() {
                    decision = Some(true);
                }
                if ui.button("Alle in dieser Antwort erlauben").clicked() {
                    approve_all = true;
                    decision = Some(true);
                }
                if ui.button("Ablehnen").clicked() {
                    decision = Some(false);
                }
                if ui
                    .button(egui::RichText::new(t("chatAbort")).color(colors.danger))
                    .clicked()
                {
                    abort_all = true;
                }
            });
        });

    if abort_all {
        state.abort_active(db.as_deref());
        return;
    }

    let Some(approved) = decision else {
        return;
    };

    if let Some(mut act) = state.active.take() {
        if approve_all {
            act.auto_approve_turn = true;
        }
        if let Some(tc) = act.pending_tools.pop_front() {
            let result_text = if approved {
                actions.data_changed = true;
                execute_tool_call_in_db(
                    &mut state.messages,
                    &act.request_id,
                    &tc,
                    db.as_deref_mut(),
                    bestiary,
                    rules,
                )
            } else {
                "Tool-Ausführung vom Nutzer abgelehnt.".to_string()
            };
            act.conversation.push(ApiChatMessage {
                role: "tool".into(),
                content: result_text,
                tool_calls: Vec::new(),
                tool_call_id: Some(tc.id),
            });
        }
        state.active = Some(act);
        poll_active_chat(
            ctx,
            state,
            db,
            bestiary,
            rules,
            settings,
            store,
            actions,
        );
    }
}

/// Rendert Markdown-Grundelemente (`#`, `- `, `**fett**`, `` `code` ``) sowie
/// interne `[Name](schirmwerk:typ/id)`-Links als klickbare Buttons.
fn render_assistant_markdown(
    ui: &mut egui::Ui,
    text: &str,
    colors: &ThemeColors,
    jump_out: &mut Option<SprungZiel>,
) {
    let mut in_code_block = false;
    for raw_line in text.lines() {
        let trimmed = raw_line.trim_start();
        if trimmed.starts_with("```") {
            in_code_block = !in_code_block;
            continue;
        }
        if in_code_block {
            ui.label(egui::RichText::new(raw_line).monospace().color(colors.text));
            continue;
        }
        if trimmed.is_empty() {
            ui.add_space(4.0);
            continue;
        }
        if let Some(heading) = trimmed
            .strip_prefix("### ")
            .or_else(|| trimmed.strip_prefix("## "))
            .or_else(|| trimmed.strip_prefix("# "))
        {
            ui.label(egui::RichText::new(heading).strong().color(colors.accent));
            continue;
        }

        let (prefix, line_body) = if let Some(rest) = trimmed.strip_prefix("- ") {
            ("• ", rest)
        } else if let Some(rest) = trimmed.strip_prefix("* ") {
            ("• ", rest)
        } else {
            ("", trimmed)
        };

        render_inline_segments(ui, prefix, line_body, colors, jump_out);
    }
}

fn render_inline_segments(
    ui: &mut egui::Ui,
    prefix: &str,
    line: &str,
    colors: &ThemeColors,
    jump_out: &mut Option<SprungZiel>,
) {
    // Schneller Pfad: keine Links enthalten -> normaler umgebrochener Text
    if !line.contains("](schirmwerk:") && !line.contains("**") && !line.contains('`') {
        ui.label(egui::RichText::new(format!("{prefix}{line}")).color(colors.text));
        return;
    }

    ui.horizontal_wrapped(|ui| {
        ui.spacing_mut().item_spacing.x = 0.0;
        if !prefix.is_empty() {
            ui.label(egui::RichText::new(prefix).color(colors.text));
        }

        let mut rest = line;
        while !rest.is_empty() {
            let next_link = rest.find('[');
            let next_bold = rest.find("**");
            let next_code = rest.find('`');

            let earliest = [next_link, next_bold, next_code]
                .into_iter()
                .flatten()
                .min();

            let Some(pos) = earliest else {
                ui.label(egui::RichText::new(rest).color(colors.text));
                break;
            };

            if pos > 0 {
                ui.label(egui::RichText::new(&rest[..pos]).color(colors.text));
                rest = &rest[pos..];
            }

            if Some(pos) == next_link {
                if let Some(close_br) = rest[1..].find(']') {
                    let after_br = 1 + close_br + 1;
                    if rest.as_bytes().get(after_br) == Some(&b'(') {
                        if let Some(close_par) = rest[after_br + 1..].find(')') {
                            let label = rest[1..1 + close_br].replace('\\', "");
                            let href = &rest[after_br + 1..after_br + 1 + close_par];
                            if let Some(ziel) = lese_link_ziel(href) {
                                if ui
                                    .link(
                                        egui::RichText::new(label)
                                            .color(colors.accent)
                                            .underline(),
                                    )
                                    .clicked()
                                {
                                    *jump_out = Some(SprungZiel {
                                        entity_type: ziel.entity_type,
                                        id: ziel.id,
                                    });
                                }
                            } else {
                                ui.label(egui::RichText::new(label).color(colors.accent));
                            }
                            rest = &rest[after_br + 1 + close_par + 1..];
                            continue;
                        }
                    }
                }
                ui.label(egui::RichText::new("[").color(colors.text));
                rest = &rest[1..];
            } else if Some(pos) == next_bold {
                if let Some(end_bold) = rest[2..].find("**") {
                    let bold_text = &rest[2..2 + end_bold];
                    ui.label(egui::RichText::new(bold_text).strong().color(colors.text));
                    rest = &rest[2 + end_bold + 2..];
                } else {
                    ui.label(egui::RichText::new("**").color(colors.text));
                    rest = &rest[2..];
                }
            } else if Some(pos) == next_code {
                if let Some(end_code) = rest[1..].find('`') {
                    let code_text = &rest[1..1 + end_code];
                    ui.label(
                        egui::RichText::new(code_text)
                            .monospace()
                            .background_color(colors.bg_elevated)
                            .color(colors.text),
                    );
                    rest = &rest[1 + end_code + 1..];
                } else {
                    ui.label(egui::RichText::new("`").color(colors.text));
                    rest = &rest[1..];
                }
            }
        }
    });
}
