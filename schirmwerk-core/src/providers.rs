//! KI-Anbieter mit OpenAI-kompatibler Chat-API sowie Ollama-Backend.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ProviderInfo {
    pub id: &'static str,
    pub label: &'static str,
    pub base_url: &'static str,
    pub env_keys: &'static [&'static str],
    pub key_url: &'static str,
    pub key_placeholder: &'static str,
    pub default_model: &'static str,
}

pub const PROVIDERS: &[ProviderInfo] = &[
    ProviderInfo {
        id: "openrouter",
        label: "OpenRouter",
        base_url: "https://openrouter.ai/api/v1",
        env_keys: &["OPENROUTER_API_KEY", "OPENROUTER_KEY", "OPENROUTER_TOKEN"],
        key_url: "https://openrouter.ai/keys",
        key_placeholder: "sk-or-v1…",
        default_model: "openai/gpt-4o-mini",
    },
    ProviderInfo {
        id: "opencode",
        label: "OpenCode Zen",
        base_url: "https://opencode.ai/zen/v1",
        env_keys: &["OPENCODE_API_KEY", "OPENCODE_ZEN_API_KEY"],
        key_url: "https://opencode.ai/auth",
        key_placeholder: "sk-…",
        default_model: "deepseek-v4-flash",
    },
    ProviderInfo {
        id: "commandcode",
        label: "Command Code",
        base_url: "https://api.commandcode.ai/provider/v1",
        env_keys: &["CMD_API_KEY", "COMMANDCODE_API_KEY"],
        key_url: "https://commandcode.ai/provider",
        key_placeholder: "API-Key",
        default_model: "deepseek/deepseek-v4-flash",
    },
];

pub const BACKENDS: &[&str] = &["openrouter", "opencode", "commandcode", "ollama"];

pub fn finde_provider(id: &str) -> Option<&'static ProviderInfo> {
    PROVIDERS.iter().find(|p| p.id == id)
}

/// Unbekannte oder fehlende Werte fallen auf den Ersatz zurück.
pub fn normalize_backend<'a>(value: &'a str, fallback: &'a str) -> &'a str {
    if BACKENDS.contains(&value) {
        value
    } else {
        fallback
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalisiert_bekannte_und_unbekannte_backends() {
        assert_eq!(normalize_backend("ollama", "openrouter"), "ollama");
        assert_eq!(normalize_backend("opencode", "openrouter"), "opencode");
        assert_eq!(normalize_backend("unbekannt", "openrouter"), "openrouter");
        assert!(finde_provider("openrouter").is_some());
        assert!(finde_provider("ollama").is_none());
    }
}
