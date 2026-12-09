//! App-Einstellungen (`config.json`), atomar geschrieben, mit AES-256-GCM
//! verschlüsselten API-Keys (`local_secret.bin`) und Env-Fallbacks.

use std::collections::BTreeMap;
use std::fs;
use std::path::PathBuf;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use directories::BaseDirs;
use rand::RngExt;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::prompt_template::CUSTOM_PROMPT_TEMPLATE;
use crate::providers::{finde_provider, normalize_backend, PROVIDERS};

pub const SETTINGS_VERSION: u32 = 1;
const CONFIG_FILENAME: &str = "config.json";
const LOCAL_SECRET_FILENAME: &str = "local_secret.bin";

pub fn default_hotkeys() -> BTreeMap<String, String> {
    BTreeMap::from([
        ("tabPrefix".into(), "Digit".into()),
        ("search".into(), "KeyF".into()),
        ("combat".into(), "KeyK".into()),
        ("undo".into(), "KeyZ".into()),
        ("palette".into(), "KeyP".into()),
        ("xCard".into(), "KeyX".into()),
        ("quickNote".into(), "KeyN".into()),
    ])
}

#[derive(Debug, Error)]
pub enum SettingsError {
    #[error("Dateifehler beim Laden/Speichern der Einstellungen: {0}")]
    Io(#[from] std::io::Error),
    #[error("Ungültiges Einstellungs-JSON: {0}")]
    Json(#[from] serde_json::Error),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EncryptedKey {
    pub encrypted: String,
    pub encryption: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct ApiSettings {
    pub model: String,
    pub temperature: f32,
    pub max_tokens: u32,
    pub api_keys: BTreeMap<String, EncryptedKey>,
    pub api_backend: String,
    pub ollama_endpoint: String,
}

impl Default for ApiSettings {
    fn default() -> Self {
        Self {
            model: "openai/gpt-4o-mini".to_string(),
            temperature: 0.7,
            max_tokens: 4096,
            api_keys: BTreeMap::new(),
            api_backend: "openrouter".to_string(),
            ollama_endpoint: "http://localhost:11434".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct UiSettings {
    pub theme: String,
    pub palette: String,
    pub font_size: f32,
    pub backup_interval_minutes: u32,
    pub player_portraits: bool,
    pub player_scale: u32,
    pub player_contrast: bool,
    pub hotkeys: BTreeMap<String, String>,
}

impl Default for UiSettings {
    fn default() -> Self {
        Self {
            theme: "dark".to_string(),
            palette: "standard".to_string(),
            font_size: 13.0,
            backup_interval_minutes: 30,
            player_portraits: false,
            player_scale: 100,
            player_contrast: false,
            hotkeys: default_hotkeys(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AppSettings {
    pub version: u32,
    pub api: ApiSettings,
    pub system_prompt: String,
    pub use_custom_prompt: bool,
    pub last_campaign: String,
    pub locale: String,
    pub ui: UiSettings,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            version: SETTINGS_VERSION,
            api: ApiSettings::default(),
            system_prompt: CUSTOM_PROMPT_TEMPLATE.to_string(),
            use_custom_prompt: false,
            last_campaign: "default".to_string(),
            locale: "de".to_string(),
            ui: UiSettings::default(),
        }
    }
}

impl AppSettings {
    pub fn normalize(&mut self) {
        self.version = SETTINGS_VERSION;
        if self.api.model.trim().is_empty() {
            self.api.model = ApiSettings::default().model;
        } else {
            self.api.model = self.api.model.trim().to_string();
        }
        self.api.temperature = if self.api.temperature.is_finite() {
            self.api.temperature.clamp(0.0, 1.0)
        } else {
            0.7
        };
        self.api.max_tokens = self.api.max_tokens.clamp(1, 200_000);
        self.api.api_backend = normalize_backend(&self.api.api_backend, "openrouter").to_string();
        if self.api.ollama_endpoint.trim().is_empty() {
            self.api.ollama_endpoint = ApiSettings::default().ollama_endpoint;
        } else {
            self.api.ollama_endpoint = self.api.ollama_endpoint.trim().to_string();
        }

        if self.last_campaign.trim().is_empty() {
            self.last_campaign = "default".to_string();
        } else {
            self.last_campaign = self.last_campaign.trim().to_string();
        }

        if !matches!(self.locale.as_str(), "de" | "en") {
            self.locale = "de".to_string();
        }
        if !matches!(self.ui.theme.as_str(), "system" | "dark" | "light") {
            self.ui.theme = "dark".to_string();
        }
        if !matches!(
            self.ui.palette.as_str(),
            "standard"
                | "gruvbox"
                | "nord"
                | "dracula"
                | "solarized"
                | "catppuccin"
                | "everforest"
                | "tokyonight"
        ) {
            self.ui.palette = "standard".to_string();
        }
        self.ui.font_size = if self.ui.font_size.is_finite() {
            self.ui.font_size.clamp(11.0, 18.0)
        } else {
            13.0
        };
        self.ui.backup_interval_minutes = self.ui.backup_interval_minutes.min(1440);
        self.ui.player_scale = self.ui.player_scale.clamp(100, 250);

        let mut merged_hotkeys = default_hotkeys();
        for (k, v) in &self.ui.hotkeys {
            if !v.trim().is_empty() {
                merged_hotkeys.insert(k.clone(), v.clone());
            }
        }
        self.ui.hotkeys = merged_hotkeys;
    }
}

pub fn default_user_data_dir() -> PathBuf {
    if let Some(dirs) = BaseDirs::new() {
        return dirs.config_dir().join("schirmwerk");
    }
    PathBuf::from(".schirmwerk")
}

pub struct SettingsStore {
    user_data_dir: PathBuf,
}

impl SettingsStore {
    pub fn new(user_data_dir: impl Into<PathBuf>) -> Self {
        Self {
            user_data_dir: user_data_dir.into(),
        }
    }

    pub fn config_path(&self) -> PathBuf {
        self.user_data_dir.join(CONFIG_FILENAME)
    }

    fn local_secret_path(&self) -> PathBuf {
        self.user_data_dir.join(LOCAL_SECRET_FILENAME)
    }

    pub fn load(&self) -> AppSettings {
        let path = self.config_path();
        let Ok(raw) = fs::read_to_string(&path) else {
            let mut def = AppSettings::default();
            def.normalize();
            return def;
        };
        let mut settings: AppSettings = serde_json::from_str(&raw).unwrap_or_default();
        settings.normalize();
        settings
    }

    /// Speichert atomar über eine temporäre Datei im selben Verzeichnis.
    pub fn save(&self, settings: &AppSettings) -> Result<(), SettingsError> {
        fs::create_dir_all(&self.user_data_dir)?;
        let mut clean = settings.clone();
        clean.normalize();
        let json = serde_json::to_string_pretty(&clean)?;
        let tmp = self.user_data_dir.join(format!("{CONFIG_FILENAME}.tmp"));
        fs::write(&tmp, json)?;
        fs::rename(&tmp, self.config_path())?;
        Ok(())
    }

    fn ensure_local_secret(&self) -> Result<[u8; 32], SettingsError> {
        fs::create_dir_all(&self.user_data_dir)?;
        let path = self.local_secret_path();
        if let Ok(bytes) = fs::read(&path) {
            if bytes.len() == 32 {
                let mut arr = [0u8; 32];
                arr.copy_from_slice(&bytes);
                return Ok(arr);
            }
        }
        let mut secret = [0u8; 32];
        rand::rng().fill(&mut secret);
        fs::write(&path, secret)?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
        }
        Ok(secret)
    }

    pub fn encrypt_api_key(&self, plaintext: &str) -> Result<EncryptedKey, SettingsError> {
        let secret = self.ensure_local_secret()?;
        let cipher = Aes256Gcm::new_from_slice(&secret).expect("32-Byte-Schlüssel");
        let mut nonce_bytes = [0u8; 12];
        rand::rng().fill(&mut nonce_bytes);
        let nonce = Nonce::from(nonce_bytes);
        let ciphertext = cipher
            .encrypt(&nonce, plaintext.as_bytes())
            .expect("AES-GCM-Verschlüsselung");
        let mut combined = Vec::with_capacity(12 + ciphertext.len());
        combined.extend_from_slice(&nonce_bytes);
        combined.extend_from_slice(&ciphertext);
        Ok(EncryptedKey {
            encrypted: B64.encode(&combined),
            encryption: "local-aes-256-gcm".to_string(),
        })
    }

    pub fn decrypt_api_key(&self, entry: &EncryptedKey) -> Option<String> {
        if entry.encryption != "local-aes-256-gcm" {
            return None;
        }
        let bytes = B64.decode(&entry.encrypted).ok()?;
        if bytes.len() < 13 {
            return None;
        }
        let secret = self.ensure_local_secret().ok()?;
        let cipher = Aes256Gcm::new_from_slice(&secret).ok()?;
        let nonce = Nonce::try_from(&bytes[..12]).ok()?;
        let plain = cipher.decrypt(&nonce, &bytes[12..]).ok()?;
        String::from_utf8(plain).ok()
    }

    pub fn set_provider_key(
        &self,
        settings: &mut AppSettings,
        provider_id: &str,
        plaintext: &str,
    ) -> Result<(), SettingsError> {
        let trimmed = plaintext.trim();
        if trimmed.is_empty() {
            settings.api.api_keys.remove(provider_id);
        } else {
            let enc = self.encrypt_api_key(trimmed)?;
            settings.api.api_keys.insert(provider_id.to_string(), enc);
        }
        self.save(settings)
    }

    pub fn resolve_provider_key(&self, settings: &AppSettings, provider_id: &str) -> Option<String> {
        if let Some(entry) = settings.api.api_keys.get(provider_id) {
            if let Some(k) = self.decrypt_api_key(entry) {
                if !k.trim().is_empty() {
                    return Some(k);
                }
            }
        }
        if let Some(info) = finde_provider(provider_id) {
            for env_name in info.env_keys {
                if let Ok(val) = std::env::var(env_name) {
                    if !val.trim().is_empty() {
                        return Some(val);
                    }
                }
            }
        }
        None
    }
}

/// Entfernt bekannte API-Key-Muster aus Fehlermeldungen oder Logs.
pub fn redact_secrets(text: &str, known_keys: &[&str]) -> String {
    let mut out = text.to_string();
    for &key in known_keys {
        if key.len() >= 6 {
            out = out.replace(key, "[REDACTED]");
        }
    }
    for info in PROVIDERS {
        for env_name in info.env_keys {
            if let Ok(val) = std::env::var(env_name) {
                if val.len() >= 6 {
                    out = out.replace(&val, "[REDACTED]");
                }
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir() -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "schirmwerk-settings-test-{}",
            rand::random::<u64>()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn rundreise_einstellungen_und_verschluesselte_keys() {
        let dir = temp_dir();
        let store = SettingsStore::new(&dir);
        let mut s = store.load();
        s.last_campaign = "Ravenna".into();
        s.ui.palette = "gruvbox".into();
        s.ui.font_size = 15.0;
        store
            .set_provider_key(&mut s, "openrouter", "sk-or-v1-geheim-123456")
            .unwrap();

        let geladen = store.load();
        assert_eq!(geladen.last_campaign, "Ravenna");
        assert_eq!(geladen.ui.palette, "gruvbox");
        assert_eq!(geladen.ui.font_size, 15.0);
        assert_eq!(
            store.resolve_provider_key(&geladen, "openrouter").as_deref(),
            Some("sk-or-v1-geheim-123456")
        );
        assert_eq!(
            redact_secrets("Fehler mit sk-or-v1-geheim-123456!", &["sk-or-v1-geheim-123456"]),
            "Fehler mit [REDACTED]!"
        );

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn normalisiert_grenzen_und_behaelt_hotkeys() {
        let mut s = AppSettings::default();
        s.api.temperature = 99.0;
        s.ui.font_size = 50.0;
        s.ui.palette = "unbekannt".into();
        s.ui.hotkeys.insert("search".into(), "KeyS".into());
        s.normalize();

        assert_eq!(s.api.temperature, 1.0);
        assert_eq!(s.ui.font_size, 18.0);
        assert_eq!(s.ui.palette, "standard");
        assert_eq!(s.ui.hotkeys.get("search").map(String::as_str), Some("KeyS"));
        assert_eq!(s.ui.hotkeys.get("combat").map(String::as_str), Some("KeyK"));
    }
}
