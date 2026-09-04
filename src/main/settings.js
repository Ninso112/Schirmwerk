import { app, safeStorage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CUSTOM_PROMPT_TEMPLATE } from '../shared/promptTemplate.js';

const SETTINGS_VERSION = 1;
const CONFIG_FILENAME = 'config.json';
const LOCAL_SECRET_FILENAME = 'local_secret.bin';

const DEFAULT_SETTINGS = {
  version: SETTINGS_VERSION,
  api: {
    model: 'openai/gpt-4o-mini',
    temperature: 0.7,
    maxTokens: 4096,
    apiKeyEncrypted: '',
    apiKeyEncryption: '',
    apiBackend: 'openrouter',
    ollamaEndpoint: 'http://localhost:11434',
  },
  // Vorbelegt, damit das Feld in den Einstellungen nicht leer ist. Wirksam
  // wird es erst, wenn useCustomPrompt eingeschaltet wird.
  systemPrompt: CUSTOM_PROMPT_TEMPLATE,
  useCustomPrompt: false,
  // Zuletzt geöffnete Kampagne. Ohne diesen Wert startet die App immer
  // wieder in 'default' — der Wechsel zu einem anderen Abenteuer hielt
  // nur bis zum Beenden.
  lastCampaign: 'default',
  ui: {
    theme: 'system',
    palette: 'standard',
    fontSize: 13,
    backupIntervalMinutes: 30,  // 0 = Auto-Backup deaktiviert
    // Porträts im Spieler-Fenster. Bewusst standardmässig aus: was die
    // Gruppe zu sehen bekommt, soll eine bewusste Entscheidung sein und
    // nicht daraus folgen, dass jemand ein Bild hinterlegt hat.
    playerPortraits: false,
    hotkeys: {
      tabPrefix: 'Digit',  // Ctrl+1..N für Tab-Wechsel
      search: 'KeyF',     // Ctrl+F für Volltextsuche
      combat: 'KeyK',     // Ctrl+K für Kampf-Tracker
      undo: 'KeyZ',       // Ctrl+Z für Undo
    },
  },
};

let cachedSettings = structuredClone(DEFAULT_SETTINGS);
let cachedApiKey = '';

function getConfigPath() {
  return path.join(app.getPath('userData'), CONFIG_FILENAME);
}

function getLocalSecretPath() {
  return path.join(app.getPath('userData'), LOCAL_SECRET_FILENAME);
}

function normalizeNumber(value, fallback, { min = -Infinity, max = Infinity } = {}) {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function normalizeSettings(raw) {
  const next = structuredClone(DEFAULT_SETTINGS);
  if (!raw || typeof raw !== 'object') return next;

  const api = raw.api && typeof raw.api === 'object' ? raw.api : {};

  next.api.model = typeof api.model === 'string' && api.model.trim() ? api.model.trim() : next.api.model;
  next.api.temperature = normalizeNumber(api.temperature, next.api.temperature, { min: 0, max: 1 });
  next.api.maxTokens = Math.round(normalizeNumber(api.maxTokens, next.api.maxTokens, { min: 1, max: 200000 }));
  next.api.apiBackend = api.apiBackend === 'ollama' ? 'ollama' : 'openrouter';
  next.api.ollamaEndpoint = typeof api.ollamaEndpoint === 'string' && api.ollamaEndpoint.trim() ? api.ollamaEndpoint.trim() : next.api.ollamaEndpoint;

  next.api.apiKeyEncrypted =
    typeof api.apiKeyEncrypted === 'string' ? api.apiKeyEncrypted : typeof api.apiKey === 'string' ? api.apiKey : '';
  next.api.apiKeyEncryption =
    typeof api.apiKeyEncryption === 'string' ? api.apiKeyEncryption : typeof api.apiKeyEnc === 'string' ? api.apiKeyEnc : '';

  next.systemPrompt = typeof raw.systemPrompt === 'string' ? raw.systemPrompt : next.systemPrompt;
  next.useCustomPrompt = Boolean(raw.useCustomPrompt);
  next.lastCampaign =
    typeof raw.lastCampaign === 'string' && raw.lastCampaign.trim()
      ? raw.lastCampaign.trim()
      : next.lastCampaign;

  const ui = raw.ui && typeof raw.ui === 'object' ? raw.ui : {};
  // Wichtig: hotkeys und backupIntervalMinutes müssen hier mitgenommen
  // werden. Ohne sie fällt jeder Neustart auf die Defaults zurück, weil
  // normalizeSettings() bei jedem loadSettings() über die Datei läuft.
  const rawHotkeys = ui.hotkeys && typeof ui.hotkeys === 'object' ? ui.hotkeys : {};
  next.ui = {
    theme: typeof ui.theme === 'string' ? ui.theme : next.ui.theme,
    palette: typeof ui.palette === 'string' ? ui.palette : next.ui.palette,
    fontSize: normalizeNumber(ui.fontSize, next.ui.fontSize, { min: 11, max: 18 }),
    backupIntervalMinutes: normalizeNumber(ui.backupIntervalMinutes, next.ui.backupIntervalMinutes, { min: 0, max: 1440 }),
    playerPortraits: typeof ui.playerPortraits === 'boolean' ? ui.playerPortraits : next.ui.playerPortraits,
    hotkeys: { ...next.ui.hotkeys, ...rawHotkeys },
  };

  next.version = SETTINGS_VERSION;
  return next;
}

async function ensureLocalSecret() {
  const secretPath = getLocalSecretPath();

  try {
    const existing = await fs.readFile(secretPath);
    if (existing?.length === 32) return existing;
  } catch {
    // ignore
  }

  const secret = crypto.randomBytes(32);
  await fs.writeFile(secretPath, secret, { mode: 0o600 });
  return secret;
}

function encryptWithLocalSecret(secret, plaintext) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', secret, iv);
  const ciphertext = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    enc: 'local-aes-256-gcm',
    payload: Buffer.concat([iv, tag, ciphertext]).toString('base64'),
  };
}

function decryptWithLocalSecret(secret, payloadB64) {
  const buf = Buffer.from(String(payloadB64), 'base64');
  if (buf.length < 12 + 16 + 1) return '';
  const iv = buf.subarray(0, 12);
  const tag = buf.subarray(12, 28);
  const ciphertext = buf.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', secret, iv);
  decipher.setAuthTag(tag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return plaintext.toString('utf8');
}

function encryptApiKey(apiKeyPlaintext) {
  const key = String(apiKeyPlaintext ?? '').trim();
  if (!key) return { apiKeyEncrypted: '', apiKeyEncryption: '' };

  if (safeStorage?.isEncryptionAvailable?.()) {
    const buf = safeStorage.encryptString(key);
    return { apiKeyEncrypted: buf.toString('base64'), apiKeyEncryption: 'safeStorage' };
  }

  return { apiKeyEncrypted: '', apiKeyEncryption: 'pending-local' };
}

async function decryptApiKey({ apiKeyEncrypted, apiKeyEncryption }) {
  if (!apiKeyEncrypted || typeof apiKeyEncrypted !== 'string') return '';
  const enc = typeof apiKeyEncryption === 'string' ? apiKeyEncryption : '';

  if (enc === 'safeStorage') {
    try {
      const buf = Buffer.from(apiKeyEncrypted, 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return '';
    }
  }

  if (enc === 'local-aes-256-gcm') {
    try {
      const secret = await ensureLocalSecret();
      return decryptWithLocalSecret(secret, apiKeyEncrypted);
    } catch {
      return '';
    }
  }

  return '';
}

export async function loadSettings() {
  const configPath = getConfigPath();
  let raw = null;

  try {
    const text = await fs.readFile(configPath, 'utf8');
    raw = JSON.parse(text);
  } catch {
    raw = null;
  }

  const normalized = normalizeSettings(raw);

  // Falls keine safeStorage-Verschlüsselung verfügbar ist, aber ein Key gesetzt wird,
  // weichen wir auf lokales AES-GCM aus und persistieren den Key verschlüsselt.
  if (normalized.api.apiKeyEncrypted && normalized.api.apiKeyEncryption !== 'safeStorage') {
    if (normalized.api.apiKeyEncryption === 'local-aes-256-gcm') {
      cachedApiKey = await decryptApiKey(normalized.api);
    } else if (normalized.api.apiKeyEncryption === 'pending-local') {
      cachedApiKey = '';
    } else {
      cachedApiKey = await decryptApiKey(normalized.api);
    }
  } else {
    cachedApiKey = await decryptApiKey(normalized.api);
  }

  cachedSettings = normalized;
  return getPublicSettings();
}

export function getSettings() {
  return {
    api: {
      apiKey: cachedApiKey,
      model: cachedSettings.api.model,
      temperature: cachedSettings.api.temperature,
      maxTokens: cachedSettings.api.maxTokens,
      apiBackend: cachedSettings.api.apiBackend || 'openrouter',
      ollamaEndpoint: cachedSettings.api.ollamaEndpoint || 'http://localhost:11434',
    },
  };
}

export function getPublicSettings() {
  return {
    api: {
      apiKeyPresent: Boolean(cachedApiKey && cachedApiKey.trim().length > 0),
      model: cachedSettings.api.model,
      temperature: cachedSettings.api.temperature,
      maxTokens: cachedSettings.api.maxTokens,
      encryption: cachedSettings.api.apiKeyEncryption || (safeStorage?.isEncryptionAvailable?.() ? 'safeStorage' : 'local'),
      apiBackend: cachedSettings.api.apiBackend || 'openrouter',
      ollamaEndpoint: cachedSettings.api.ollamaEndpoint || 'http://localhost:11434',
    },
    systemPrompt: cachedSettings.systemPrompt || '',
    useCustomPrompt: cachedSettings.useCustomPrompt || false,
    lastCampaign: cachedSettings.lastCampaign || 'default',
    ui: cachedSettings.ui || { theme: 'system', fontSize: 13 },
  };
}

/**
 * Merkt sich die zuletzt geöffnete Kampagne. Wird bei jedem Wechsel
 * gerufen, damit der nächste Start dort weitermacht.
 */
export async function setLastCampaign(name) {
  const value = typeof name === 'string' && name.trim() ? name.trim() : 'default';
  if (cachedSettings.lastCampaign === value) return value;
  cachedSettings.lastCampaign = value;
  const configPath = getConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(cachedSettings, null, 2), 'utf8');
  return value;
}

export function getLastCampaign() {
  return cachedSettings.lastCampaign || 'default';
}

export async function saveSettings(next) {
  const current = getSettings();
  const input = next && typeof next === 'object' ? next : {};
  const api = input.api && typeof input.api === 'object' ? input.api : input;

  const model = typeof api.model === 'string' && api.model.trim() ? api.model.trim() : current.api.model;
  const temperature = normalizeNumber(api.temperature, current.api.temperature, { min: 0, max: 1 });
  const maxTokens = Math.round(normalizeNumber(api.maxTokens, current.api.maxTokens, { min: 1, max: 200000 }));
  const apiBackend = api.apiBackend === 'ollama' ? 'ollama' : (api.apiBackend === 'openrouter' ? 'openrouter' : current.api.apiBackend);
  const ollamaEndpoint = typeof api.ollamaEndpoint === 'string' && api.ollamaEndpoint.trim() ? api.ollamaEndpoint.trim() : current.api.ollamaEndpoint;

  const apiKeyCandidate = typeof api.apiKey === 'string' ? api.apiKey : typeof api.apiKeyPlaintext === 'string' ? api.apiKeyPlaintext : null;
  const apiKey =
    apiKeyCandidate === null
      ? current.api.apiKey
      : String(apiKeyCandidate).trim().length === 0
        ? current.api.apiKey
        : String(apiKeyCandidate).trim();

  let apiKeyEncrypted = '';
  let apiKeyEncryption = '';

  if (apiKey && apiKey.trim()) {
    const enc = encryptApiKey(apiKey);
    apiKeyEncrypted = enc.apiKeyEncrypted;
    apiKeyEncryption = enc.apiKeyEncryption;

    if (apiKeyEncryption === 'pending-local') {
      const secret = await ensureLocalSecret();
      const localEnc = encryptWithLocalSecret(secret, apiKey);
      apiKeyEncrypted = localEnc.payload;
      apiKeyEncryption = localEnc.enc;
    }
  }

  // Alles außerhalb von api.* unverändert übernehmen
  const systemPrompt = typeof input.systemPrompt === 'string' ? input.systemPrompt : (cachedSettings.systemPrompt || '');
  const useCustomPrompt = input.useCustomPrompt !== undefined ? Boolean(input.useCustomPrompt) : (cachedSettings.useCustomPrompt || false);
  // ui wird ZUSAMMENGEFÜHRT, nicht ersetzt. Vorher übernahm ein Aufruf
  // mit nur einem Teilfeld das ganze Objekt: wer { ui: { theme } } sendete,
  // löschte damit hotkeys, backupIntervalMinutes und playerPortraits.
  // Der Einstellungs-Dialog schickt zwar immer alles, aber darauf darf
  // sich die Funktion nicht verlassen — genau daran ist mir beim Testen
  // eine echte Konfiguration kaputtgegangen.
  const bisherigesUi = cachedSettings.ui || {};
  const eingehendesUi = input.ui && typeof input.ui === 'object' ? input.ui : {};
  const ui = {
    ...bisherigesUi,
    ...eingehendesUi,
    hotkeys: { ...(bisherigesUi.hotkeys || {}), ...(eingehendesUi.hotkeys || {}) },
  };

  cachedApiKey = apiKey;
  cachedSettings = {
    version: SETTINGS_VERSION,
    api: {
      model,
      temperature,
      maxTokens,
      apiKeyEncrypted,
      apiKeyEncryption,
      apiBackend,
      ollamaEndpoint,
    },
    systemPrompt,
    useCustomPrompt,
    // Nicht Teil des Einstellungs-Dialogs: würde sonst bei jedem Speichern
    // auf 'default' zurückfallen und die offene Kampagne vergessen.
    lastCampaign: cachedSettings.lastCampaign || 'default',
    ui,
  };

  const configPath = getConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(cachedSettings, null, 2), 'utf8');

  return getPublicSettings();
}

/**
 * Setzt alle Einstellungen auf die Standardwerte zurück. API-Key bleibt
 * erhalten, da er separat verschlüsselt gespeichert wird.
 */
export async function resetSettings() {
  // Der Klartext-Key liegt in cachedApiKey, NICHT in cachedSettings.api.apiKey
  // — dieses Feld existiert dort gar nicht. Vorher wurde hier undefined
  // gelesen und cachedApiKey damit überschrieben: nach einem Reset war der
  // Key bis zum nächsten App-Start scheinbar weg und der Chat kaputt.
  const currentApiKey = cachedApiKey;
  const currentApiKeyEncrypted = cachedSettings.api.apiKeyEncrypted;
  const currentApiKeyEncryption = cachedSettings.api.apiKeyEncryption;
  // Die geöffnete Kampagne ist keine Einstellung, sondern Sitzungszustand.
  // Ein Reset darf die laufende DB nicht heimlich auf 'default' umbiegen.
  const currentCampaign = cachedSettings.lastCampaign || 'default';

  // Defaults laden
  const defaults = structuredClone(DEFAULT_SETTINGS);
  defaults.lastCampaign = currentCampaign;

  // Nur die verschlüsselte Form übernehmen. Der Klartext darf hier nicht
  // hinein: cachedSettings wird unten unverändert nach config.json
  // geschrieben, der Key läge sonst im Klartext auf der Platte.
  defaults.api.apiKeyEncrypted = currentApiKeyEncrypted;
  defaults.api.apiKeyEncryption = currentApiKeyEncryption;

  cachedSettings = defaults;
  cachedApiKey = currentApiKey;

  // Speichern
  const configPath = getConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  await fs.writeFile(configPath, JSON.stringify(cachedSettings, null, 2), 'utf8');

  return getPublicSettings();
}

