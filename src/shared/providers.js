/**
 * Anbieter mit OpenAI-kompatibler Chat-API. Ollama steht nicht hier: es
 * läuft lokal, braucht keinen Key und hat einen frei wählbaren Endpunkt.
 *
 * `baseUrl` ist die Wurzel für /chat/completions und /models, `envKeys`
 * die Umgebungsvariablen, die als Ersatz für einen gespeicherten Key gelten.
 */
export const PROVIDERS = {
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    envKeys: ['OPENROUTER_API_KEY', 'OPENROUTER_KEY', 'OPENROUTER_TOKEN'],
    keyUrl: 'https://openrouter.ai/keys',
    keyPlaceholder: 'sk-or-v1…',
    defaultModel: 'openai/gpt-4o-mini',
  },
  opencode: {
    label: 'OpenCode Zen',
    baseUrl: 'https://opencode.ai/zen/v1',
    envKeys: ['OPENCODE_API_KEY', 'OPENCODE_ZEN_API_KEY'],
    keyUrl: 'https://opencode.ai/auth',
    keyPlaceholder: 'sk-…',
    // Zen bedient über /chat/completions nur einen Teil seiner Modelle
    // (DeepSeek, GLM, Kimi, MiniMax u.a.), nicht GPT oder Claude.
    defaultModel: 'deepseek-v4-flash',
  },
  commandcode: {
    label: 'Command Code',
    baseUrl: 'https://api.commandcode.ai/provider/v1',
    envKeys: ['CMD_API_KEY', 'COMMANDCODE_API_KEY'],
    keyUrl: 'https://commandcode.ai/provider',
    keyPlaceholder: 'API-Key',
    defaultModel: 'deepseek/deepseek-v4-flash',
  },
};

export const BACKENDS = [...Object.keys(PROVIDERS), 'ollama'];

/** Unbekannte oder fehlende Werte fallen auf den Ersatz zurück. */
export function normalizeBackend(value, fallback = 'openrouter') {
  return BACKENDS.includes(value) ? value : fallback;
}
