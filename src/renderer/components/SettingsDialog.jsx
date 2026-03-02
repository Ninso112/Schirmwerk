import React, { useCallback, useEffect, useMemo, useState } from 'react';

const MODEL_OPTIONS = [
  { value: 'openai/gpt-4o', label: 'GPT-4o (OpenAI)' },
  { value: 'openai/gpt-4o-mini', label: 'GPT-4o mini (OpenAI)' },
  { value: 'anthropic/claude-4-sonnet', label: 'Claude 4 Sonnet (Anthropic)' },
  { value: 'anthropic/claude-3.5-sonnet', label: 'Claude 3.5 Sonnet (Anthropic)' },
  { value: 'meta-llama/llama-3.1-70b-instruct', label: 'Llama 3.1 70B Instruct (Meta)' },
  { value: 'mistralai/mistral-large', label: 'Mistral Large (Mistral)' },
];

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export default function SettingsDialog({ open, onClose }) {
  const [activeTab, setActiveTab] = useState('api');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeyPresent, setApiKeyPresent] = useState(false);

  const [model, setModel] = useState(MODEL_OPTIONS[1]?.value ?? 'openai/gpt-4o-mini');
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(4096);

  const [status, setStatus] = useState('');
  const [testResult, setTestResult] = useState(null);

  const ipc = window?.electron?.ipc;

  const canInteract = useMemo(() => Boolean(ipc?.invoke), [ipc]);

  const load = useCallback(async () => {
    if (!ipc?.invoke) return;
    setLoading(true);
    setStatus('');
    setTestResult(null);

    try {
      const res = await ipc.invoke('settings:get');
      const api = res?.api ?? {};

      setApiKeyPresent(Boolean(api.apiKeyPresent));
      setApiKey('');
      setShowApiKey(false);
      setModel(typeof api.model === 'string' && api.model.trim() ? api.model.trim() : model);
      setTemperature(
        typeof api.temperature === 'number' && Number.isFinite(api.temperature)
          ? clamp(api.temperature, 0, 1)
          : 0.7,
      );
      setMaxTokens(
        typeof api.maxTokens === 'number' && Number.isFinite(api.maxTokens) ? Math.max(1, Math.round(api.maxTokens)) : 4096,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(`Konnte Einstellungen nicht laden: ${message}`);
    } finally {
      setLoading(false);
    }
  }, [ipc, model]);

  useEffect(() => {
    if (!open) return;
    void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleSave = useCallback(async () => {
    if (!ipc?.invoke) return;
    setSaving(true);
    setStatus('');
    setTestResult(null);

    try {
      const payload = {
        api: {
          apiKey: apiKey.trim(),
          model,
          temperature,
          maxTokens,
        },
      };

      const res = await ipc.invoke('settings:set', payload);
      setApiKeyPresent(Boolean(res?.api?.apiKeyPresent));
      setApiKey('');
      setShowApiKey(false);
      setStatus('Gespeichert.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(`Speichern fehlgeschlagen: ${message}`);
    } finally {
      setSaving(false);
    }
  }, [apiKey, ipc, maxTokens, model, temperature]);

  const handleTest = useCallback(async () => {
    if (!ipc?.invoke) return;
    setTesting(true);
    setStatus('');
    setTestResult(null);

    try {
      const res = await ipc.invoke('settings:testConnection', {
        apiKey: apiKey.trim(),
        model,
        temperature,
        maxTokens,
      });
      setTestResult(res);
      setStatus('Verbindung erfolgreich.');
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(`Verbindung fehlgeschlagen: ${message}`);
      setTestResult({ ok: false, error: message });
    } finally {
      setTesting(false);
    }
  }, [apiKey, ipc, maxTokens, model, temperature]);

  if (!open) return null;

  return (
    <div
      className="settings-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="settings-dialog" role="dialog" aria-modal="true" aria-label="Einstellungen">
        <header className="settings-header">
          <div>
            <div className="settings-title">Einstellungen</div>
            <div className="settings-subtitle">API-Konfiguration und App-Defaults</div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label="Schließen">
            ✕
          </button>
        </header>

        <div className="settings-body">
          <nav className="settings-tabs" aria-label="Settings Tabs">
            <button
              type="button"
              className={`settings-tab ${activeTab === 'api' ? 'is-active' : ''}`}
              onClick={() => setActiveTab('api')}
            >
              API-Konfiguration
            </button>
          </nav>

          <section className="settings-panel">
            {activeTab === 'api' && (
              <div className="settings-form">
                <div className="settings-field">
                  <label className="settings-label" htmlFor="api-key">
                    OpenRouter API-Key
                  </label>
                  <div className="settings-row">
                    <input
                      id="api-key"
                      className="settings-input"
                      type={showApiKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder={apiKeyPresent ? '•••••••• (gespeichert)' : 'sk-or-v1…'}
                      autoComplete="off"
                      spellCheck={false}
                      disabled={!canInteract || loading || saving}
                    />
                    <button
                      type="button"
                      className="settings-button"
                      onClick={() => setShowApiKey((p) => !p)}
                      disabled={!canInteract || loading || saving}
                    >
                      {showApiKey ? 'Verbergen' : 'Anzeigen'}
                    </button>
                  </div>
                  <div className="settings-help">
                    {apiKeyPresent && !apiKey.trim()
                      ? 'Ein API-Key ist gespeichert. Leer lassen, um ihn beizubehalten.'
                      : 'Der Key wird verschlüsselt gespeichert.'}
                  </div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="model">
                    Modell
                  </label>
                  <select
                    id="model"
                    className="settings-select"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    disabled={!canInteract || loading || saving}
                  >
                    {MODEL_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <div className="settings-help">Hardcoded-Liste (kann später dynamisch geladen werden).</div>
                </div>

                <div className="settings-field">
                  <div className="settings-row settings-row--between">
                    <label className="settings-label" htmlFor="temperature">
                      Temperatur
                    </label>
                    <div className="settings-value">{temperature.toFixed(2)}</div>
                  </div>
                  <input
                    id="temperature"
                    className="settings-slider"
                    type="range"
                    min="0"
                    max="1"
                    step="0.01"
                    value={temperature}
                    onChange={(e) => setTemperature(clamp(Number(e.target.value), 0, 1))}
                    disabled={!canInteract || loading || saving}
                  />
                  <div className="settings-help">0.00 = deterministisch · 1.00 = kreativer</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="maxTokens">
                    Max Token Limit
                  </label>
                  <input
                    id="maxTokens"
                    className="settings-input"
                    type="number"
                    min="1"
                    step="1"
                    value={maxTokens}
                    onChange={(e) => setMaxTokens(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                    disabled={!canInteract || loading || saving}
                  />
                  <div className="settings-help">Default: 4096</div>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleTest}
                    disabled={!canInteract || loading || saving || testing}
                  >
                    {testing ? 'Teste…' : 'Verbindung testen'}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleSave}
                    disabled={!canInteract || loading || saving}
                  >
                    {saving ? 'Speichere…' : 'Speichern'}
                  </button>
                </div>

                {status && <div className="settings-status">{status}</div>}

                {testResult && (
                  <div className="settings-test-result">
                    <div className="settings-test-line">
                      <span className="settings-test-label">Ergebnis</span>
                      <span className="settings-test-value">{testResult.ok ? 'OK' : 'Fehler'}</span>
                    </div>
                    {typeof testResult.latencyMs === 'number' && (
                      <div className="settings-test-line">
                        <span className="settings-test-label">Latenz</span>
                        <span className="settings-test-value">{testResult.latencyMs} ms</span>
                      </div>
                    )}
                    {typeof testResult.preview === 'string' && testResult.preview && (
                      <div className="settings-test-preview">{testResult.preview}</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>

        <footer className="settings-footer">
          <button type="button" className="settings-button" onClick={onClose}>
            Schließen
          </button>
        </footer>
      </div>
    </div>
  );
}

