import React, { useCallback, useEffect, useMemo, useState } from 'react';
import '../styles/settings.css';
import { swallow } from '../hooks/useSwallowError.js';
import { useLocale } from '../hooks/useLocale.js';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { CUSTOM_PROMPT_TEMPLATE, PROMPT_VARIABLES } from '../../shared/promptTemplate.js';
import HotkeySettings from './HotkeySettings.jsx';
import { PROVIDERS } from '../../shared/providers.js';
import { HOTKEY_DEFAULTS } from '../../shared/constants.js';

// Die ids entsprechen den data-palette-Werten in themes.css.
const PALETTES = [
  { id: 'standard', label: 'Schirmwerk' },
  { id: 'gruvbox', label: 'Gruvbox' },
  { id: 'nord', label: 'Nord' },
  { id: 'dracula', label: 'Dracula' },
  { id: 'solarized', label: 'Solarized' },
  { id: 'catppuccin', label: 'Catppuccin' },
  { id: 'everforest', label: 'Everforest' },
  { id: 'tokyonight', label: 'Tokyo Night' },
];

// Vorschläge für OpenRouter, solange die Modellliste nicht geladen ist.
const OPENROUTER_SUGGESTIONS = [
  'openai/gpt-4o',
  'openai/gpt-4o-mini',
  'anthropic/claude-sonnet-4-6',
  'meta-llama/llama-3.1-70b-instruct',
  'mistralai/mistral-large',
];

const DEFAULT_SYSTEM_PROMPT_HINT = PROMPT_VARIABLES
  .map((v) => `${v.name} — ${v.description}`)
  .join('\n');

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export default function SettingsDialog({ open, onClose, onThemeChange }) {
  const t = useT();
  const [activeTab, setActiveTab] = useState('api');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  // API tab
  const [apiKey, setApiKey] = useState('');
  const [showApiKey, setShowApiKey] = useState(false);
  const [apiKeysPresent, setApiKeysPresent] = useState({});
  const [model, setModel] = useState(PROVIDERS.openrouter.defaultModel);
  const [temperature, setTemperature] = useState(0.7);
  const [maxTokens, setMaxTokens] = useState(4096);
  const [testResult, setTestResult] = useState(null);
  const [apiBackend, setApiBackend] = useState('openrouter');
  const [ollamaEndpoint, setOllamaEndpoint] = useState('http://localhost:11434');
  const [models, setModels] = useState([]);
  const [loadingModels, setLoadingModels] = useState(false);

  // System-Prompt tab
  const [customSystemPrompt, setCustomSystemPrompt] = useState('');
  const [useCustomPrompt, setUseCustomPrompt] = useState(false);

  // Darstellung tab
  const [theme, setTheme] = useState('system');
  const [palette, setPalette] = useState('standard');
  const [fontSize, setFontSize] = useState(13);
  const [backupInterval, setBackupInterval] = useState(30);
  const [playerPortraits, setPlayerPortraits] = useState(false);
  const [playerScale, setPlayerScale] = useState(100);
  const [playerContrast, setPlayerContrast] = useState(false);
  const [hotkeys, setHotkeys] = useState(HOTKEY_DEFAULTS);

  const [status, setStatus] = useState('');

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

      setApiKeysPresent(api.apiKeysPresent || {});
      setApiKey('');
      setModels([]);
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

      // Load backend settings
      setApiBackend(api.apiBackend || 'openrouter');
      setOllamaEndpoint(api.ollamaEndpoint || 'http://localhost:11434');

      // Load custom system prompt
      if (res?.systemPrompt !== undefined) {
        setCustomSystemPrompt(res.systemPrompt || '');
        setUseCustomPrompt(Boolean(res.useCustomPrompt));
      }

      // Load theme
      if (res?.ui) {
        setTheme(res.ui.theme || 'dark');
        setPalette(res.ui.palette || 'standard');
        setFontSize(res.ui.fontSize || 13);
        setBackupInterval(typeof res.ui.backupIntervalMinutes === 'number' ? res.ui.backupIntervalMinutes : 30);
        setPlayerPortraits(Boolean(res.ui.playerPortraits));
        setPlayerScale(Number(res.ui.playerScale) || 100);
        setPlayerContrast(Boolean(res.ui.playerContrast));
        if (res.ui.hotkeys) setHotkeys((prev) => ({ ...prev, ...res.ui.hotkeys }));
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(t('settingsLoadFailed', { msg: message }));
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ipc]);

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

  // Theme-Änderung an App weitergeben (App wendet es global auf <html> an)
  const handleThemeChange = useCallback((next) => {
    setTheme(next);
    onThemeChange?.(next);
  }, [onThemeChange]);

  // Die Palette wirkt sofort, damit man sie beim Durchklicken sieht;
  // gespeichert wird sie erst mit den übrigen Einstellungen.
  // Die Kacheln brauchen die aufgeloeste Helligkeit als eigenes Attribut:
  // [data-palette][data-theme] muss auf demselben Element stehen, sonst
  // zeigen sie in hellen Schemata ihre dunklen Werte.
  const aktiveHelligkeit = typeof document !== 'undefined'
    ? document.documentElement.getAttribute('data-theme') || 'dark'
    : 'dark';

  const handlePaletteChange = useCallback((next) => {
    setPalette(next);
    document.documentElement.setAttribute('data-palette', next);
  }, []);

  // Apply font size
  // Nur als Vorschau, solange der Dialog offen ist. Sonst setzte der
  // (immer eingehängte) Dialog beim Start seine Vorgabe von 13 px; den
  // gespeicherten Wert wendet App an.
  useEffect(() => {
    if (open) document.documentElement.style.setProperty('--font-size-base', `${fontSize}px`);
  }, [open, fontSize]);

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
          apiBackend,
          ollamaEndpoint,
        },
        systemPrompt: customSystemPrompt,
        useCustomPrompt,
        ui: { theme, palette, fontSize, hotkeys, backupIntervalMinutes: backupInterval, playerPortraits, playerScale, playerContrast },
      };

      const res = await ipc.invoke('settings:set', payload);
      setApiKeysPresent(res?.api?.apiKeysPresent || {});
      setApiKey('');
      setShowApiKey(false);
      setStatus(t('settingsSaved'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(t('settingsSaveFailed', { msg: message }));
    } finally {
      setSaving(false);
    }
  }, [apiKey, ipc, maxTokens, model, temperature, customSystemPrompt, useCustomPrompt, theme, palette, fontSize, hotkeys, backupInterval, playerPortraits, playerScale, playerContrast, apiBackend, ollamaEndpoint, t]);

  const handleReset = useCallback(async () => {
    if (!ipc?.invoke) return;
    const ok = await confirmDialog({
      title: t('dialogResetSettings'),
      message: t('settingsResetConfirm'),
      confirmLabel: t('reset'),
      danger: true,
    });
    if (!ok) return;
    try {
      await ipc.invoke('settings:reset');
      const res = await swallow(() => ipc.invoke('settings:get'), null);
      if (res?.api) {
        setModel(res.api.model || 'openai/gpt-4o-mini');
        setTemperature(typeof res.api.temperature === 'number' ? res.api.temperature : 0.7);
        setMaxTokens(res.api.maxTokens || 4096);
        setApiBackend(res.api.apiBackend || 'openrouter');
        setOllamaEndpoint(res.api.ollamaEndpoint || 'http://localhost:11434');
        setModels([]);
      }
      if (res?.ui) {
        setTheme(res.ui.theme || 'system');
        setPalette(res.ui.palette || 'standard');
        setFontSize(res.ui.fontSize || 13);
        setBackupInterval(typeof res.ui.backupIntervalMinutes === 'number' ? res.ui.backupIntervalMinutes : 30);
        setPlayerPortraits(Boolean(res.ui.playerPortraits));
        setPlayerScale(Number(res.ui.playerScale) || 100);
        setPlayerContrast(Boolean(res.ui.playerContrast));
        if (res.ui.hotkeys) setHotkeys((prev) => ({ ...prev, ...res.ui.hotkeys }));
      }
      if (res?.systemPrompt !== undefined) {
        setCustomSystemPrompt(res.systemPrompt || '');
        setUseCustomPrompt(Boolean(res.useCustomPrompt));
      }
      setStatus(t('settingsReset'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(t('settingsResetFailed', { msg: message }));
    }
  }, [ipc, t]);

  // Ein Wechsel des Anbieters setzt dessen Standardmodell: die Modell-IDs
  // der Anbieter sind nicht austauschbar.
  const handleBackendChange = useCallback((next) => {
    setApiBackend(next);
    setApiKey('');
    setShowApiKey(false);
    setModels([]);
    setModel(PROVIDERS[next]?.defaultModel ?? '');
    setTestResult(null);
    setStatus('');
  }, []);

  const handleLoadModels = useCallback(async () => {
    if (!ipc?.invoke) return;
    setLoadingModels(true);
    setStatus('');
    try {
      const res = await ipc.invoke('settings:getModels', { apiBackend, apiKey: apiKey.trim(), ollamaEndpoint });
      const list = Array.isArray(res) ? res : [];
      setModels(list);
      if (list.length > 0 && !list.includes(model)) setModel(list[0]);
      setStatus(t('modelsFound', { count: list.length }));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(t('modelsLoadFailed', { msg: message }));
    } finally {
      setLoadingModels(false);
    }
  }, [ipc, apiBackend, apiKey, ollamaEndpoint, model, t]);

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
        apiBackend,
        ollamaEndpoint,
      });
      setTestResult(res);
      setStatus(t('connectionOk'));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus(t('connectionFailed', { msg: message }));
      setTestResult({ ok: false, error: message });
    } finally {
      setTesting(false);
    }
  }, [apiKey, ipc, maxTokens, model, temperature, apiBackend, ollamaEndpoint, t]);

  if (!open) return null;

  const provider = PROVIDERS[apiBackend];
  const keyPresent = Boolean(apiKeysPresent[apiBackend]);
  const modelSuggestions = models.length > 0
    ? models
    : apiBackend === 'openrouter' ? OPENROUTER_SUGGESTIONS : [];

  return (
    <div
      className="settings-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="settings-dialog" role="dialog" aria-modal="true" aria-label={t('tabSettings')}>
        <header className="settings-header">
          <div>
            <div className="settings-title">{t('tabSettings')}</div>
            <div className="settings-subtitle">{t('settingsSubtitle')}</div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label={t('close')}>

          </button>
        </header>

        <div className="settings-body">
          <nav className="settings-tabs" aria-label={t('settingsTabsAria')}>
            {[
              { id: 'api', i18nKey: 'settingsTabApi' },
              { id: 'prompt', i18nKey: 'settingsTabPrompt' },
              { id: 'ui', i18nKey: 'settingsTabUI' },
            ].map(tab => (
              <button
                key={tab.id}
                type="button"
                className={`settings-tab ${activeTab === tab.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(tab.id)}
              >
                {t(tab.i18nKey)}
              </button>
            ))}
          </nav>

          <section className="settings-panel">
            {activeTab === 'api' && (
              <div className="settings-form">
                <div className="settings-field">
                  <label className="settings-label" htmlFor="api-backend">{t('apiBackend')}</label>
                  <select
                    id="api-backend"
                    className="settings-select"
                    value={apiBackend}
                    onChange={(e) => handleBackendChange(e.target.value)}
                    disabled={!canInteract || loading || saving}
                  >
                    {Object.entries(PROVIDERS).map(([id, p]) => (
                      <option key={id} value={id}>{p.label}</option>
                    ))}
                    <option value="ollama">{t('backendOllama')}</option>
                  </select>
                </div>

                {apiBackend === 'ollama' && (
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="ollama-endpoint">{t('ollamaEndpointLabel')}</label>
                    <input
                      id="ollama-endpoint"
                      className="settings-input"
                      type="text"
                      value={ollamaEndpoint}
                      onChange={e => setOllamaEndpoint(e.target.value)}
                      placeholder="http://localhost:11434"
                      disabled={!canInteract || loading || saving}
                    />
                    <div className="settings-help">{t('ollamaHint')}</div>
                  </div>
                )}

                {provider && (
                  <div className="settings-field">
                    <label className="settings-label" htmlFor="api-key">
                      {t('apiKeyFor', { provider: provider.label })}
                    </label>
                    <div className="settings-row">
                      <input
                        id="api-key"
                        className="settings-input"
                        type={showApiKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(e) => setApiKey(e.target.value)}
                        placeholder={keyPresent ? t('apiKeyStoredPlaceholder') : provider.keyPlaceholder}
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
                        {showApiKey ? t('apiKeyHide') : t('apiKeyShow')}
                      </button>
                    </div>
                    <div className="settings-help">
                      {keyPresent && !apiKey.trim()
                        ? t('apiKeyStoredHint')
                        : t('apiKeyNewHint', { url: provider.keyUrl })}
                    </div>
                  </div>
                )}

                <div className="settings-field">
                  <label className="settings-label" htmlFor="model">
                    {t('modelLabel')}
                  </label>
                  <div className="settings-row">
                    <input
                      id="model"
                      className="settings-input"
                      type="text"
                      list="model-suggestions"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      spellCheck={false}
                      disabled={!canInteract || loading || saving}
                    />
                    <datalist id="model-suggestions">
                      {modelSuggestions.map((m) => <option key={m} value={m} />)}
                    </datalist>
                    <button
                      type="button"
                      className="settings-button"
                      onClick={handleLoadModels}
                      disabled={!canInteract || loading || saving || loadingModels}
                    >
                      {loadingModels ? t('loading') : t('loadModels')}
                    </button>
                  </div>
                  <div className="settings-help">
                    {apiBackend === 'opencode' ? t('opencodeModelsHint') : t('modelsHint')}
                  </div>
                </div>

                <div className="settings-field">
                  <div className="settings-row settings-row--between">
                    <label className="settings-label" htmlFor="temperature">
                      {t('temperatureLabel')}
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
                  <div className="settings-help">{t('temperatureHint')}</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="maxTokens">
                    {t('maxTokensLabel')}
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
                  <div className="settings-help">{t('maxTokensHelp')}</div>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleTest}
                    disabled={!canInteract || loading || saving || testing}
                  >
                    {testing ? t('testing') : t('testConnection')}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleSave}
                    disabled={!canInteract || loading || saving}
                  >
                    {saving ? t('saving') : t('save')}
                  </button>
                </div>

                {status && <div className="settings-status">{status}</div>}

                {testResult && (
                  <div className="settings-test-result">
                    <div className="settings-test-line">
                      <span className="settings-test-label">{t('settingsTestResult')}</span>
                      <span className="settings-test-value">{testResult.ok ? t('settingsTestOK') : t('settingsTestError')}</span>
                    </div>
                    {typeof testResult.latencyMs === 'number' && (
                      <div className="settings-test-line">
                        <span className="settings-test-label">{t('settingsTestLatency')}</span>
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

            {activeTab === 'prompt' && (
              <div className="settings-form">
                <div className="settings-field">
                  <label className="settings-label">
                    <input
                      type="checkbox"
                      checked={useCustomPrompt}
                      onChange={e => setUseCustomPrompt(e.target.checked)}
                      style={{ marginRight: 8 }}
                    />
                    {t('useCustomPrompt')}
                  </label>
                  <div className="settings-help">{t('customPromptHelp')}</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="custom-prompt">{t('customPrompt')}</label>
                  <textarea
                    id="custom-prompt"
                    className="settings-textarea"
                    rows={12}
                    value={customSystemPrompt}
                    onChange={e => setCustomSystemPrompt(e.target.value)}
                    placeholder={t('promptPlaceholder')}
                    disabled={!useCustomPrompt}
                  />
                </div>

                <div className="settings-field">
                  <div className="settings-label">{t('promptVariables')}</div>
                  <pre className="settings-prompt-hint">{DEFAULT_SYSTEM_PROMPT_HINT}</pre>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={() => setCustomSystemPrompt(CUSTOM_PROMPT_TEMPLATE)}
                    disabled={!useCustomPrompt}
                  >
                    {t('insertTemplate')}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={() => { setCustomSystemPrompt(''); setUseCustomPrompt(false); }}
                  >
                    {t('reset')}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? t('saving') : t('save')}
                  </button>
                </div>
                {status && <div className="settings-status">{status}</div>}
              </div>
            )}

            {activeTab === 'ui' && (
              <div className="settings-form">
                <div className="settings-field">
                  <label className="settings-label">{t('settingsThemeLabel')}</label>
                  <div className="settings-theme-row">
                    <label className="settings-theme-option">
                      <input type="radio" name="theme" value="dark" checked={theme === 'dark'} onChange={() => handleThemeChange('dark')} />
                      <span className="settings-theme-preview settings-theme-preview--dark">{t('themeDark')}</span>
                    </label>
                    <label className="settings-theme-option">
                      <input type="radio" name="theme" value="light" checked={theme === 'light'} onChange={() => handleThemeChange('light')} />
                      <span className="settings-theme-preview settings-theme-preview--light">{t('themeLight')}</span>
                    </label>
                    <label className="settings-theme-option">
                      <input type="radio" name="theme" value="system" checked={theme === 'system'} onChange={() => handleThemeChange('system')} />
                      <span className="settings-theme-preview">{t('themeSystem')}</span>
                    </label>
                  </div>
                </div>

                <div className="settings-field">
                  <label className="settings-checkbox">
                    <input
                      type="checkbox"
                      checked={playerPortraits}
                      onChange={(e) => setPlayerPortraits(e.target.checked)}
                    />
                    {t('settingsPlayerPortraits')}
                  </label>
                  <div className="settings-help">{t('settingsPlayerPortraitsHelp')}</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label" htmlFor="player-scale">{t('settingsPlayerScale', { n: playerScale })}</label>
                  <input id="player-scale" type="range" min={100} max={250} step={10} value={playerScale}
                    onChange={(e) => setPlayerScale(Number(e.target.value))} />
                  <label className="settings-checkbox">
                    <input type="checkbox" checked={playerContrast} onChange={(e) => setPlayerContrast(e.target.checked)} />
                    {t('settingsPlayerContrast')}
                  </label>
                  <div className="settings-help">{t('settingsPlayerScaleHelp')}</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label">{t('settingsPaletteLabel')}</label>
                  <div className="settings-palette-grid">
                    {PALETTES.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        data-palette={p.id}
                        data-theme={aktiveHelligkeit}
                        className={`settings-palette ${palette === p.id ? 'is-active' : ''}`}
                        onClick={() => handlePaletteChange(p.id)}
                      >
                        <span className="settings-palette-swatches" aria-hidden="true">
                          <span className="settings-palette-swatch settings-palette-swatch--bg" />
                          <span className="settings-palette-swatch settings-palette-swatch--surface" />
                          <span className="settings-palette-swatch settings-palette-swatch--accent" />
                        </span>
                        <span className="settings-palette-name">{p.label}</span>
                      </button>
                    ))}
                  </div>
                  <div className="settings-help">{t('settingsPaletteHelp')}</div>
                </div>

                <div className="settings-field">
                  <label className="settings-label">{t('language')}</label>
                  <LanguageSwitcher />
                </div>

                <HotkeySettings hotkeys={hotkeys} onChange={setHotkeys} />

                <div className="settings-field">
                  <div className="settings-row settings-row--between">
                    <label className="settings-label" htmlFor="backup-interval">{t('backupInterval')}</label>
                    <span className="settings-value">{backupInterval} Min</span>
                  </div>
                  <input
                    id="backup-interval"
                    className="settings-slider"
                    type="range"
                    min="0"
                    max="120"
                    step="5"
                    value={backupInterval}
                    onChange={e => setBackupInterval(Number(e.target.value))}
                  />
                </div>

                <div className="settings-field">
                  <div className="settings-row settings-row--between">
                    <label className="settings-label" htmlFor="font-size">{t('fontSize')}</label>
                    <span className="settings-value">{fontSize}px</span>
                  </div>
                  <input
                    id="font-size"
                    className="settings-slider"
                    type="range"
                    min="11"
                    max="18"
                    step="1"
                    value={fontSize}
                    onChange={e => setFontSize(Number(e.target.value))}
                  />
                  <div className="settings-help">11px – 18px</div>
                </div>

                <div className="settings-actions">
                  <button
                    type="button"
                    className="settings-button settings-button--primary"
                    onClick={handleSave}
                    disabled={saving}
                  >
                    {saving ? t('saving') : t('save')}
                  </button>
                  <button
                    type="button"
                    className="settings-button settings-button--secondary"
                    onClick={handleReset}
                    title={t('settingsResetHint')}
                  >
                    ↺ {t('reset')}
                  </button>
                </div>
                {status && <div className="settings-status">{status}</div>}
              </div>
            )}
          </section>
        </div>

        <footer className="settings-footer">
          <button type="button" className="settings-button" onClick={onClose}>
            {t('close')}
          </button>
        </footer>
      </div>
    </div>
  );
}

function LanguageSwitcher() {
  const { locale, setLocale, supported, t } = useLocale();
  // Locale-Labels sind selbst übersetzbar: "Deutsch" auf Deutsch,
  // "German" auf Englisch etc. Wir nutzen einen einfachen Mapping-
  // Ansatz, der später durch eine vollständige UI-Strings-Erweiterung
  // ersetzt werden kann.
  const labels = { de: { de: 'Deutsch', en: 'German' }, en: { de: 'Englisch', en: 'English' } };
  return (
    <div className="settings-theme-row" role="radiogroup" aria-label={t('language')}>
      {supported.map((code) => (
        <label key={code} className="settings-theme-option">
          <input
            type="radio"
            name="locale"
            value={code}
            checked={locale === code}
            onChange={() => setLocale(code)}
          />
          <span className="settings-theme-preview">{labels[code]?.[locale] || code}</span>
        </label>
      ))}
    </div>
  );
}
