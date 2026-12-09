//! OpenAI-kompatibler Streaming-HTTP-Client (OpenRouter, OpenCode Zen, Command Code, Ollama).
//! Port von `src/main/api.js` inkl. Ollama-SSRF-Schutz, Key-Schwärzung, Idle-Watchdog und Abbruch.

use std::collections::BTreeMap;
use std::net::Ipv4Addr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use reqwest::header::{HeaderMap, HeaderName, HeaderValue, AUTHORIZATION, CONTENT_TYPE};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::Notify;
use url::Url;

use crate::providers::{finde_provider, PROVIDERS};
use crate::settings::redact_secrets;

pub const CHAT_TIMEOUT_MS: u64 = 90_000;
pub const MODELS_TIMEOUT_MS: u64 = 15_000;
pub const MAX_RETRY_WARTEN_MS: u64 = 60_000;

static RUNTIME: OnceLock<tokio::runtime::Runtime> = OnceLock::new();
static HTTP_CLIENT: OnceLock<reqwest::Client> = OnceLock::new();

fn runtime() -> &'static tokio::runtime::Runtime {
    RUNTIME.get_or_init(|| {
        tokio::runtime::Builder::new_multi_thread()
            .worker_threads(2)
            .enable_all()
            .build()
            .expect("Tokio-Runtime für KI-Client")
    })
}

fn client() -> &'static reqwest::Client {
    HTTP_CLIENT.get_or_init(|| {
        reqwest::Client::builder()
            .build()
            .expect("Reqwest-HTTP-Client")
    })
}

/// Entfernt bekannte API-Keys sowie Bearer- und `sk-`-Tokens aus Log- und Fehlermeldungen.
pub fn redact_api_key(input: &str, extra_keys: &[&str]) -> String {
    let mut out = redact_secrets(input, extra_keys);
    out = redact_token_after_prefix(&out, "Bearer ");
    out = redact_token_after_prefix(&out, "bearer ");
    out = redact_sk_tokens(&out, "sk-or-");
    out = redact_sk_tokens(&out, "sk-");
    out
}

fn is_token_char(b: u8) -> bool {
    b.is_ascii_alphanumeric() || b == b'_' || b == b'-'
}

fn redact_token_after_prefix(input: &str, prefix: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(pos) = rest.find(prefix) {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + prefix.len()..];
        let trimmed_len = after.bytes().take_while(|b| *b == b' ').count();
        let token_start = &after[trimmed_len..];
        let tok_len = token_start.bytes().take_while(|b| is_token_char(*b)).count();
        if tok_len >= 16 {
            out.push_str("Bearer [REDACTED]");
            rest = &token_start[tok_len..];
        } else {
            out.push_str(&rest[pos..pos + prefix.len()]);
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

fn redact_sk_tokens(input: &str, prefix: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut rest = input;
    while let Some(pos) = rest.find(prefix) {
        let prev_ok = pos == 0
            || prefix == "sk-or-"
            || !is_token_char(rest.as_bytes()[pos - 1]);
        let after = &rest[pos + prefix.len()..];
        let tok_len = after.bytes().take_while(|b| is_token_char(*b)).count();
        if prev_ok && tok_len >= 16 {
            out.push_str(&rest[..pos]);
            out.push_str(prefix);
            out.push_str("[REDACTED]");
            rest = &after[tok_len..];
        } else {
            out.push_str(&rest[..pos + prefix.len()]);
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

/// Validiert eine Ollama-Endpoint-URL gegen SSRF: nur `http`/`https` und Loopback oder privates IPv4-Netz.
pub fn validate_ollama_endpoint(raw: &str) -> Result<String, String> {
    let candidate = raw.trim();
    if candidate.is_empty() {
        return Ok("http://localhost:11434".to_string());
    }
    let mut parsed = Url::parse(candidate).map_err(|_| "Ungültige URL.".to_string())?;
    if !matches!(parsed.scheme(), "http" | "https") {
        return Err("Nur http und https erlaubt.".to_string());
    }
    let host_raw = parsed
        .host_str()
        .ok_or_else(|| "Ungültige URL.".to_string())?
        .to_lowercase();
    let is_loopback = matches!(host_raw.as_str(), "localhost" | "127.0.0.1" | "::1" | "[::1]");
    let is_private = if let Ok(ip) = host_raw.parse::<Ipv4Addr>() {
        let oct = ip.octets();
        oct[0] == 10
            || (oct[0] == 192 && oct[1] == 168)
            || (oct[0] == 169 && oct[1] == 254)
            || (oct[0] == 172 && (16..=31).contains(&oct[1]))
    } else {
        false
    };
    if !is_loopback && !is_private {
        return Err("Ollama-Endpoint muss Loopback oder privates Netz sein.".to_string());
    }
    let mut path = parsed.path().trim_end_matches('/').to_string();
    if path.to_lowercase().ends_with("/v1") {
        let new_len = path.len() - 3;
        path.truncate(new_len);
    }
    parsed.set_path(&path);
    Ok(parsed.to_string().trim_end_matches('/').to_string())
}

fn get_ollama_base(ollama_endpoint: &str) -> Result<String, String> {
    validate_ollama_endpoint(ollama_endpoint).map_err(|e| format!("Ollama-Endpoint ungültig: {e}"))
}

fn get_api_base(api_backend: &str, ollama_endpoint: &str) -> Result<String, String> {
    if api_backend == "ollama" {
        return Ok(format!("{}/v1", get_ollama_base(ollama_endpoint)?));
    }
    let provider = finde_provider(api_backend).unwrap_or(&PROVIDERS[0]);
    Ok(provider.base_url.to_string())
}

fn resolve_env_key(api_backend: &str) -> String {
    let provider = finde_provider(api_backend).unwrap_or(&PROVIDERS[0]);
    for name in provider.env_keys {
        if let Ok(val) = std::env::var(name) {
            if !val.trim().is_empty() {
                return val.trim().to_string();
            }
        }
    }
    String::new()
}

fn effective_api_key(explicit_key: &str, api_backend: &str) -> String {
    let trimmed = explicit_key.trim();
    if !trimmed.is_empty() {
        trimmed.to_string()
    } else {
        resolve_env_key(api_backend)
    }
}

fn provider_headers(api_backend: &str, api_key: &str) -> HeaderMap {
    let mut headers = HeaderMap::new();
    if api_backend == "ollama" {
        return headers;
    }
    if !api_key.is_empty() {
        if let Ok(val) = HeaderValue::from_str(&format!("Bearer {api_key}")) {
            headers.insert(AUTHORIZATION, val);
        }
    }
    if api_backend == "openrouter" {
        let referer =
            std::env::var("OPENROUTER_HTTP_REFERER").unwrap_or_else(|_| "http://localhost".into());
        let title =
            std::env::var("OPENROUTER_APP_TITLE").unwrap_or_else(|_| "Schirmwerk".into());
        if let (Ok(n), Ok(v)) = (
            HeaderName::from_bytes(b"http-referer"),
            HeaderValue::from_str(&referer),
        ) {
            headers.insert(n, v);
        }
        if let (Ok(n), Ok(v)) = (
            HeaderName::from_bytes(b"x-title"),
            HeaderValue::from_str(&title),
        ) {
            headers.insert(n, v);
        }
    }
    headers
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApiToolCall {
    pub id: String,
    #[serde(rename = "type", default = "default_function_type")]
    pub kind: String,
    pub function_name: String,
    pub arguments: String,
}

fn default_function_type() -> String {
    "function".to_string()
}

impl ApiToolCall {
    pub fn to_openai_json(&self) -> Value {
        json!({
            "id": self.id,
            "type": if self.kind.is_empty() { "function" } else { self.kind.as_str() },
            "function": {
                "name": self.function_name,
                "arguments": self.arguments,
            }
        })
    }
}

#[derive(Debug, Clone)]
pub struct ApiChatMessage {
    pub role: String,
    pub content: String,
    pub tool_calls: Vec<ApiToolCall>,
    pub tool_call_id: Option<String>,
}

impl ApiChatMessage {
    pub fn simple(role: impl Into<String>, content: impl Into<String>) -> Self {
        Self {
            role: role.into(),
            content: content.into(),
            tool_calls: Vec::new(),
            tool_call_id: None,
        }
    }

    fn to_json(&self) -> Value {
        let mut obj = serde_json::Map::new();
        obj.insert("role".into(), Value::String(self.role.clone()));
        obj.insert("content".into(), Value::String(self.content.clone()));
        if !self.tool_calls.is_empty() {
            obj.insert(
                "tool_calls".into(),
                Value::Array(self.tool_calls.iter().map(ApiToolCall::to_openai_json).collect()),
            );
        }
        if let Some(id) = &self.tool_call_id {
            obj.insert("tool_call_id".into(), Value::String(id.clone()));
        }
        Value::Object(obj)
    }
}

#[derive(Debug, Clone)]
pub struct ChatRequestConfig {
    pub api_backend: String,
    pub api_key: String,
    pub ollama_endpoint: String,
    pub model: String,
    pub temperature: f32,
    pub max_tokens: u32,
    pub tools: Vec<Value>,
    pub stream: bool,
}

#[derive(Debug, Clone)]
pub struct ModelTurnResult {
    pub content: String,
    pub tool_calls: Vec<ApiToolCall>,
}

#[derive(Debug, Clone)]
pub enum StreamEvent {
    Delta {
        request_id: String,
        text: String,
    },
    Finished {
        request_id: String,
        result: ModelTurnResult,
    },
    Aborted {
        request_id: String,
    },
    Error {
        request_id: String,
        message: String,
    },
}

#[derive(Clone)]
pub struct CancelHandle {
    aborted: Arc<AtomicBool>,
    notify: Arc<Notify>,
}

impl CancelHandle {
    pub fn new() -> Self {
        Self {
            aborted: Arc::new(AtomicBool::new(false)),
            notify: Arc::new(Notify::new()),
        }
    }

    pub fn abort(&self) {
        self.aborted.store(true, Ordering::SeqCst);
        self.notify.notify_waiters();
    }

    pub fn is_aborted(&self) -> bool {
        self.aborted.load(Ordering::SeqCst)
    }
}

impl Default for CancelHandle {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug)]
enum CallError {
    Aborted,
    Timeout,
    Http {
        status: u16,
        retry_after_ms: Option<u64>,
        message: String,
    },
    Network(String),
    Fatal(String),
}

impl CallError {
    fn is_retryable(&self, delta_delivered: bool) -> bool {
        if delta_delivered {
            return false;
        }
        match self {
            CallError::Aborted | CallError::Timeout | CallError::Fatal(_) => false,
            CallError::Http { status, .. } => *status == 429 || (500..=599).contains(status),
            CallError::Network(_) => true,
        }
    }

    fn message(&self) -> String {
        match self {
            CallError::Aborted => "Anfrage abgebrochen.".into(),
            CallError::Timeout => {
                format!(
                    "Keine Antwort seit {} Sekunden — Anfrage abgebrochen.",
                    CHAT_TIMEOUT_MS / 1000
                )
            }
            CallError::Http { message, .. }
            | CallError::Network(message)
            | CallError::Fatal(message) => message.clone(),
        }
    }
}

fn parse_retry_after(headers: &HeaderMap) -> Option<u64> {
    let val = headers.get("retry-after")?.to_str().ok()?.trim();
    if let Ok(sec) = val.parse::<f64>() {
        if sec.is_finite() && sec >= 0.0 {
            return Some((sec * 1000.0).round() as u64);
        }
    }
    None
}

async fn read_http_error(resp: reqwest::Response, art: &str, api_key: &str) -> CallError {
    let status = resp.status();
    let status_code = status.as_u16();
    let reason = status.canonical_reason().unwrap_or("");
    let retry_after_ms = parse_retry_after(resp.headers());
    let content_type = resp
        .headers()
        .get(CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_string();

    let body = resp.text().await.unwrap_or_default();
    let details = if content_type.contains("application/json") {
        if let Ok(json) = serde_json::from_str::<Value>(&body) {
            json.pointer("/error/message")
                .and_then(|v| v.as_str())
                .or_else(|| json.get("message").and_then(|v| v.as_str()))
                .or_else(|| json.get("error").and_then(|v| v.as_str()))
                .or_else(|| json.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| body.clone())
        } else {
            body
        }
    } else {
        body
    };

    let hint = if status_code == 401 || status_code == 403 {
        " (API-Key ungültig oder nicht berechtigt)"
    } else if status_code == 429 {
        " (Rate-Limit)"
    } else {
        ""
    };
    let det_part = if details.trim().is_empty() {
        String::new()
    } else {
        format!(": {}", details.trim())
    };
    let raw_msg = format!("{art} fehlgeschlagen ({status_code} {reason}){hint}{det_part}");
    let clean_msg = if api_key.is_empty() {
        redact_api_key(&raw_msg, &[])
    } else {
        redact_api_key(&raw_msg, &[api_key])
    };
    CallError::Http {
        status: status_code,
        retry_after_ms,
        message: clean_msg,
    }
}

/// Lädt die verfügbaren Modell-IDs für den gewählten Anbieter (synchron für Einstellungen-Test/Refresh).
pub fn list_models_sync(
    api_backend: &str,
    explicit_key: &str,
    ollama_endpoint: &str,
) -> Result<Vec<String>, String> {
    let api_key = effective_api_key(explicit_key, api_backend);
    let backend = api_backend.to_string();
    let endpoint = ollama_endpoint.to_string();

    runtime().block_on(async move {
        let timeout = Duration::from_millis(MODELS_TIMEOUT_MS);
        if backend == "ollama" {
            let base = get_ollama_base(&endpoint)?;
            let resp = client()
                .get(format!("{base}/api/tags"))
                .timeout(timeout)
                .send()
                .await
                .map_err(|e| redact_api_key(&format!("Ollama nicht erreichbar ({base}): {e}"), &[]))?;
            if !resp.status().is_success() {
                return Err(format!(
                    "Ollama antwortet nicht ({}). Läuft Ollama auf {base}?",
                    resp.status().as_u16()
                ));
            }
            let json: Value = resp
                .json()
                .await
                .map_err(|e| format!("Ungültige Ollama-Antwort: {e}"))?;
            let models = json
                .get("models")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|m| {
                            m.get("name")
                                .or_else(|| m.get("model"))
                                .and_then(|v| v.as_str())
                                .map(str::to_string)
                        })
                        .collect()
                })
                .unwrap_or_default();
            return Ok(models);
        }

        let base = get_api_base(&backend, &endpoint)?;
        let resp = client()
            .get(format!("{base}/models"))
            .headers(provider_headers(&backend, &api_key))
            .timeout(timeout)
            .send()
            .await
            .map_err(|e| redact_api_key(&format!("Verbindungsfehler: {e}"), &[&api_key]))?;

        if !resp.status().is_success() {
            return Err(read_http_error(resp, "Modellliste", &api_key).await.message());
        }
        let json: Value = resp
            .json()
            .await
            .map_err(|e| format!("Ungültige Modellliste: {e}"))?;
        let mut ids: Vec<String> = json
            .get("data")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|m| m.get("id").and_then(|v| v.as_str()))
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .collect()
            })
            .unwrap_or_default();
        ids.sort_by(|a, b| a.to_lowercase().cmp(&b.to_lowercase()));
        Ok(ids)
    })
}

/// Startet genau eine (gestreamte) Modell-Anfrage im Hintergrund und liefert Deltas sowie
/// evtl. akkumulierte `tool_calls` über `tx`.
pub fn spawn_model_turn(
    request_id: String,
    messages: Vec<ApiChatMessage>,
    config: ChatRequestConfig,
    tx: mpsc::Sender<StreamEvent>,
    wake_ui: Arc<dyn Fn() + Send + Sync>,
) -> CancelHandle {
    let cancel = CancelHandle::new();
    let cancel_bg = cancel.clone();

    runtime().spawn(async move {
        let outcome = run_single_turn(&request_id, &messages, &config, &cancel_bg, &tx, &wake_ui).await;
        let event = match outcome {
            Ok(result) => StreamEvent::Finished { request_id, result },
            Err(CallError::Aborted) => StreamEvent::Aborted { request_id },
            Err(err) => StreamEvent::Error {
                request_id,
                message: err.message(),
            },
        };
        let _ = tx.send(event);
        wake_ui();
    });

    cancel
}

fn build_body(messages: &[ApiChatMessage], config: &ChatRequestConfig, stream: bool) -> Value {
    let mut obj = serde_json::Map::new();
    obj.insert("model".into(), Value::String(config.model.clone()));
    obj.insert(
        "messages".into(),
        Value::Array(messages.iter().map(ApiChatMessage::to_json).collect()),
    );
    obj.insert("temperature".into(), json!(config.temperature));
    obj.insert("max_tokens".into(), json!(config.max_tokens));
    obj.insert("stream".into(), Value::Bool(stream));
    if !config.tools.is_empty() {
        obj.insert("tools".into(), Value::Array(config.tools.clone()));
    }
    Value::Object(obj)
}

async fn run_single_turn(
    request_id: &str,
    messages: &[ApiChatMessage],
    config: &ChatRequestConfig,
    cancel: &CancelHandle,
    tx: &mpsc::Sender<StreamEvent>,
    wake_ui: &Arc<dyn Fn() + Send + Sync>,
) -> Result<ModelTurnResult, CallError> {
    let api_key = effective_api_key(&config.api_key, &config.api_backend);
    if api_key.is_empty() && config.api_backend != "ollama" {
        let provider = finde_provider(&config.api_backend).unwrap_or(&PROVIDERS[0]);
        return Err(CallError::Fatal(format!(
            "{} API-Key fehlt. Hinterlege ihn in den Einstellungen oder setze `{}` in der Umgebung.",
            provider.label, provider.env_keys[0]
        )));
    }

    let base = get_api_base(&config.api_backend, &config.ollama_endpoint)
        .map_err(CallError::Fatal)?;
    let url = format!("{base}/chat/completions");
    let headers = provider_headers(&config.api_backend, &api_key);

    let max_retries = 3u32;
    let base_delay_ms = 450u64;
    let mut delta_delivered = false;

    for attempt in 0..=max_retries {
        if cancel.is_aborted() {
            return Err(CallError::Aborted);
        }

        let res = if config.stream {
            send_streaming(
                request_id,
                &url,
                &headers,
                &api_key,
                build_body(messages, config, true),
                cancel,
                tx,
                wake_ui,
                &mut delta_delivered,
            )
            .await
        } else {
            send_non_streaming(
                &url,
                &headers,
                &api_key,
                build_body(messages, config, false),
                cancel,
            )
            .await
        };

        match res {
            Ok(turn) => return Ok(turn),
            Err(err) => {
                if attempt == max_retries || !err.is_retryable(delta_delivered) {
                    if config.stream
                        && !delta_delivered
                        && matches!(err, CallError::Http { status, .. } if status == 429 || (500..=599).contains(&status))
                    {
                        // Non-Streaming-Fallback ohne erneuten Retry-Loop, falls Stream fehlschlug
                        return send_non_streaming(
                            &url,
                            &headers,
                            &api_key,
                            build_body(messages, config, false),
                            cancel,
                        )
                        .await;
                    }
                    return Err(err);
                }
                let jitter = SystemTime::now()
                    .duration_since(UNIX_EPOCH)
                    .map(|d| (d.subsec_millis() % 200) as u64)
                    .unwrap_or(50);
                let backoff = base_delay_ms * 2u64.pow(attempt) + jitter;
                let delay = match &err {
                    CallError::Http {
                        retry_after_ms: Some(ra),
                        ..
                    } => backoff.max(*ra),
                    _ => backoff,
                };
                if delay > MAX_RETRY_WARTEN_MS {
                    return Err(err);
                }
                sleep_abortable(Duration::from_millis(delay), cancel).await?;
            }
        }
    }

    unreachable!("Retry-Loop endet immer mit return");
}

async fn sleep_abortable(dur: Duration, cancel: &CancelHandle) -> Result<(), CallError> {
    if cancel.is_aborted() {
        return Err(CallError::Aborted);
    }
    tokio::select! {
        _ = tokio::time::sleep(dur) => Ok(()),
        _ = cancel.notify.notified() => Err(CallError::Aborted),
    }
}

async fn send_non_streaming(
    url: &str,
    headers: &HeaderMap,
    api_key: &str,
    body: Value,
    cancel: &CancelHandle,
) -> Result<ModelTurnResult, CallError> {
    if cancel.is_aborted() {
        return Err(CallError::Aborted);
    }
    let timeout = Duration::from_millis(CHAT_TIMEOUT_MS);
    let resp = tokio::select! {
        _ = cancel.notify.notified() => return Err(CallError::Aborted),
        _ = tokio::time::sleep(timeout) => return Err(CallError::Timeout),
        res = client()
            .post(url)
            .headers(headers.clone())
            .header(CONTENT_TYPE, "application/json")
            .json(&body)
            .send() => {
                res.map_err(|e| CallError::Network(redact_api_key(&e.to_string(), &[api_key])))?
            }
    };

    if !resp.status().is_success() {
        return Err(read_http_error(resp, "API-Request", api_key).await);
    }

    let json: Value = tokio::select! {
        _ = cancel.notify.notified() => return Err(CallError::Aborted),
        _ = tokio::time::sleep(timeout) => return Err(CallError::Timeout),
        res = resp.json() => {
            res.map_err(|e| CallError::Fatal(format!("Ungültige API-Antwort: {e}")))?
        }
    };

    let msg = json.pointer("/choices/0/message");
    let content = msg
        .and_then(|m| m.get("content"))
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let tool_calls = msg
        .and_then(|m| m.get("tool_calls"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .map(|tc| ApiToolCall {
                    id: tc
                        .get("id")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    kind: tc
                        .get("type")
                        .and_then(|v| v.as_str())
                        .unwrap_or("function")
                        .to_string(),
                    function_name: tc
                        .pointer("/function/name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                    arguments: tc
                        .pointer("/function/arguments")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string(),
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(ModelTurnResult { content, tool_calls })
}

#[allow(clippy::too_many_arguments)]
async fn send_streaming(
    request_id: &str,
    url: &str,
    headers: &HeaderMap,
    api_key: &str,
    body: Value,
    cancel: &CancelHandle,
    tx: &mpsc::Sender<StreamEvent>,
    wake_ui: &Arc<dyn Fn() + Send + Sync>,
    delta_delivered: &mut bool,
) -> Result<ModelTurnResult, CallError> {
    if cancel.is_aborted() {
        return Err(CallError::Aborted);
    }

    let timeout = Duration::from_millis(CHAT_TIMEOUT_MS);
    let mut resp = tokio::select! {
        _ = cancel.notify.notified() => return Err(CallError::Aborted),
        _ = tokio::time::sleep(timeout) => return Err(CallError::Timeout),
        res = client()
            .post(url)
            .headers(headers.clone())
            .header(CONTENT_TYPE, "application/json")
            .json(&body)
            .send() => {
                res.map_err(|e| CallError::Network(redact_api_key(&e.to_string(), &[api_key])))?
            }
    };

    if !resp.status().is_success() {
        return Err(read_http_error(resp, "API-Stream", api_key).await);
    }

    let mut buffer = String::new();
    let mut full_text = String::new();
    let mut tool_calls_map: BTreeMap<usize, ApiToolCall> = BTreeMap::new();
    let mut done = false;

    while !done {
        if cancel.is_aborted() {
            return Err(CallError::Aborted);
        }

        let next_chunk = tokio::select! {
            _ = cancel.notify.notified() => return Err(CallError::Aborted),
            _ = tokio::time::sleep(timeout) => return Err(CallError::Timeout),
            res = resp.chunk() => res,
        };

        let chunk = match next_chunk {
            Ok(Some(bytes)) => bytes,
            Ok(None) => break,
            Err(e) => {
                return Err(CallError::Network(redact_api_key(
                    &e.to_string(),
                    &[api_key],
                )));
            }
        };

        buffer.push_str(&String::from_utf8_lossy(&chunk));
        while let Some(nl) = buffer.find('\n') {
            let line = buffer[..nl].to_string();
            buffer.drain(..=nl);
            if process_sse_line(
                &line,
                request_id,
                &mut full_text,
                &mut tool_calls_map,
                tx,
                wake_ui,
                delta_delivered,
            ) {
                done = true;
                break;
            }
        }
    }

    if !done && !buffer.trim().is_empty() {
        process_sse_line(
            &buffer,
            request_id,
            &mut full_text,
            &mut tool_calls_map,
            tx,
            wake_ui,
            delta_delivered,
        );
    }

    let tool_calls: Vec<ApiToolCall> = tool_calls_map.into_values().collect();
    Ok(ModelTurnResult {
        content: full_text,
        tool_calls,
    })
}

fn process_sse_line(
    raw_line: &str,
    request_id: &str,
    full_text: &mut String,
    tool_calls_map: &mut BTreeMap<usize, ApiToolCall>,
    tx: &mpsc::Sender<StreamEvent>,
    wake_ui: &Arc<dyn Fn() + Send + Sync>,
    delta_delivered: &mut bool,
) -> bool {
    let line = raw_line.trim();
    let Some(rest) = line.strip_prefix("data:") else {
        return false;
    };
    let data = rest.trim();
    if data.is_empty() {
        return false;
    }
    if data == "[DONE]" {
        return true;
    }

    let Ok(json) = serde_json::from_str::<Value>(data) else {
        return false;
    };

    let delta = json
        .pointer("/choices/0/delta/content")
        .and_then(|v| v.as_str())
        .or_else(|| {
            json.pointer("/choices/0/message/content")
                .and_then(|v| v.as_str())
        })
        .or_else(|| json.pointer("/choices/0/text").and_then(|v| v.as_str()))
        .unwrap_or("");

    if !delta.is_empty() {
        *delta_delivered = true;
        full_text.push_str(delta);
        let _ = tx.send(StreamEvent::Delta {
            request_id: request_id.to_string(),
            text: delta.to_string(),
        });
        wake_ui();
    }

    if let Some(arr) = json
        .pointer("/choices/0/delta/tool_calls")
        .and_then(|v| v.as_array())
    {
        for tc in arr {
            let idx = tc.get("index").and_then(|v| v.as_u64()).unwrap_or(0) as usize;
            let entry = tool_calls_map.entry(idx).or_insert_with(|| ApiToolCall {
                id: tc
                    .get("id")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                kind: "function".to_string(),
                function_name: tc
                    .pointer("/function/name")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string(),
                arguments: String::new(),
            });
            if let Some(args) = tc.pointer("/function/arguments").and_then(|v| v.as_str()) {
                entry.arguments.push_str(args);
            }
            if entry.id.is_empty() {
                if let Some(id) = tc.get("id").and_then(|v| v.as_str()) {
                    entry.id = id.to_string();
                }
            }
            if entry.function_name.is_empty() {
                if let Some(name) = tc.pointer("/function/name").and_then(|v| v.as_str()) {
                    entry.function_name = name.to_string();
                }
            }
        }
    }

    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ollama_endpoint_schuetzt_gegen_ssrf() {
        assert_eq!(
            validate_ollama_endpoint("").unwrap(),
            "http://localhost:11434"
        );
        assert_eq!(
            validate_ollama_endpoint("http://localhost:11434/v1/").unwrap(),
            "http://localhost:11434"
        );
        assert_eq!(
            validate_ollama_endpoint("http://192.168.1.42:11434/v1").unwrap(),
            "http://192.168.1.42:11434"
        );
        assert!(validate_ollama_endpoint("http://10.angreifer.de:11434").is_err());
        assert!(validate_ollama_endpoint("https://example.com").is_err());
        assert!(validate_ollama_endpoint("file:///etc/passwd").is_err());
    }

    #[test]
    fn schwaerzt_api_keys_in_fehlermeldungen() {
        let s = "401 Unauthorized: Bearer abcdefghijklmnopqrstuv sk-or-v1234567890abcdef";
        let clean = redact_api_key(s, &[]);
        assert!(!clean.contains("abcdefghijklmnopqrstuv"));
        assert!(!clean.contains("v1234567890abcdef"));
        assert!(clean.contains("[REDACTED]"));
    }

    #[test]
    fn sse_parser_akkumuliert_deltas_und_tool_calls() {
        let (tx, rx) = mpsc::channel();
        let wake: Arc<dyn Fn() + Send + Sync> = Arc::new(|| {});
        let mut full = String::new();
        let mut tcs = BTreeMap::new();
        let mut delivered = false;

        assert!(!process_sse_line(
            r#"data: {"choices":[{"delta":{"content":"Hallo "}}]}"#,
            "req-1",
            &mut full,
            &mut tcs,
            &tx,
            &wake,
            &mut delivered,
        ));
        assert!(!process_sse_line(
            r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"tc1","function":{"name":"roll_dice","arguments":"{\"formula\":"}}]}}]}"#,
            "req-1",
            &mut full,
            &mut tcs,
            &tx,
            &wake,
            &mut delivered,
        ));
        assert!(!process_sse_line(
            r#"data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\"1W100\"}"}}]}}]}"#,
            "req-1",
            &mut full,
            &mut tcs,
            &tx,
            &wake,
            &mut delivered,
        ));
        assert!(process_sse_line(
            "data: [DONE]",
            "req-1",
            &mut full,
            &mut tcs,
            &tx,
            &wake,
            &mut delivered,
        ));

        assert!(delivered);
        assert_eq!(full, "Hallo ");
        assert_eq!(tcs.len(), 1);
        assert_eq!(tcs[&0].function_name, "roll_dice");
        assert_eq!(tcs[&0].arguments, r#"{"formula":"1W100"}"#);
        assert!(matches!(rx.try_recv(), Ok(StreamEvent::Delta { text, .. }) if text == "Hallo "));
    }
}
