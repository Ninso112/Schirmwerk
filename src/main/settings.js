import { app, safeStorage } from 'electron';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { CUSTOM_PROMPT_TEMPLATE } from '../shared/promptTemplate.js';
import { PROVIDERS, normalizeBackend } from '../shared/providers.js';
import { HOTKEY_DEFAULTS } from '../shared/constants.js';

const SETTINGS_VERSION = 1;
const CONFIG_FILENAME = 'config.json';
const LOCAL_SECRET_FILENAME = 'local_secret.bin';

const DEFAULT_SETTINGS = {
  version: SETTINGS_VERSION,
  api: {
    model: 'openai/gpt-4o-mini',
    temperature: 0.7,
    maxTokens: 4096,
    // Ein Key je Anbieter: { openrouter: { encrypted, encryption }, … }.
    // Ein gemeinsamer Key ginge beim Wechsel an den falschen Anbieter.
    apiKeys: {},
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
    // Spielerfenster (Beamer): Vergrösserung in Prozent und Kontrastmodus.
    playerScale: 100,
    playerContrast: false,
    hotkeys: { ...HOTKEY_DEFAULTS },
  },
};

let cachedSettings = structuredClone(DEFAULT_SETTINGS);
// Klartext-Keys je Anbieter, nur im Speicher.
let cachedApiKeys = {};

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
  next.api.apiBackend = normalizeBackend(api.apiBackend);
  next.api.ollamaEndpoint = typeof api.ollamaEndpoint === 'string' && api.ollamaEndpoint.trim() ? api.ollamaEndpoint.trim() : next.api.ollamaEndpoint;

  const rawKeys = api.apiKeys && typeof api.apiKeys === 'object' ? api.apiKeys : {};
  for (const id of Object.keys(PROVIDERS)) {
    const entry = rawKeys[id];
    if (entry && typeof entry.encrypted === 'string' && entry.encrypted && typeof entry.encryption === 'string') {
      next.api.apiKeys[id] = { encrypted: entry.encrypted, encryption: entry.encryption };
    }
  }
  // Ältere Konfigurationen kannten nur einen Key, und der war für OpenRouter.
  if (!next.api.apiKeys.openrouter && typeof api.apiKeyEncrypted === 'string' && api.apiKeyEncrypted) {
    next.api.apiKeys.openrouter = {
      encrypted: api.apiKeyEncrypted,
      encryption: typeof api.apiKeyEncryption === 'string' ? api.apiKeyEncryption : '',
    };
  }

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
    playerScale: normalizeNumber(ui.playerScale, next.ui.playerScale, { min: 100, max: 250 }),
    playerContrast: typeof ui.playerContrast === 'boolean' ? ui.playerContrast : next.ui.playerContrast,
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

/** safeStorage, sonst AES-GCM mit einem lokal abgelegten Schlüssel. */
async function encryptApiKey(apiKeyPlaintext) {
  const key = String(apiKeyPlaintext ?? '').trim();

  if (safeStorage?.isEncryptionAvailable?.()) {
    const buf = safeStorage.encryptString(key);
    return { encrypted: buf.toString('base64'), encryption: 'safeStorage' };
  }

  const { payload, enc } = encryptWithLocalSecret(await ensureLocalSecret(), key);
  return { encrypted: payload, encryption: enc };
}

// Schreibvorgänge nacheinander: zwei gleichzeitige (Kampagnenwechsel
// während "Speichern") teilten sich sonst die .tmp-Datei — der eine schrieb
// in die des anderen, dessen rename scheiterte dann mit ENOENT.
let schreibKette = Promise.resolve();

function schreibeConfig() {
  schreibKette = schreibKette.then(schreibeConfigJetzt, schreibeConfigJetzt);
  return schreibKette;
}

async function schreibeConfigJetzt() {
  const configPath = getConfigPath();
  await fs.mkdir(path.dirname(configPath), { recursive: true });
  // Erst daneben schreiben, dann umbenennen (atomar): ein Absturz mitten im
  // Schreiben hinterliess sonst eine halbe config.json — beim nächsten Start
  // fiel alles auf Standard zurück, samt aller API-Keys.
  const tmp = `${configPath}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(cachedSettings, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, configPath);
}

async function decryptApiKey({ encrypted, encryption }) {
  if (!encrypted || typeof encrypted !== 'string') return '';
  const enc = typeof encryption === 'string' ? encryption : '';

  if (enc === 'safeStorage') {
    try {
      const buf = Buffer.from(encrypted, 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return '';
    }
  }

  if (enc === 'local-aes-256-gcm') {
    try {
      const secret = await ensureLocalSecret();
      return decryptWithLocalSecret(secret, encrypted);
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
  const keys = {};
  for (const [id, entry] of Object.entries(normalized.api.apiKeys)) {
    const key = await decryptApiKey(entry);
    if (key) keys[id] = key;
  }
  cachedApiKeys = keys;
  cachedSettings = normalized;
  return getPublicSettings();
}

export function getSettings() {
  const apiBackend = cachedSettings.api.apiBackend || 'openrouter';
  return {
    api: {
      // Key des aktiven Anbieters; apiKeys für Anfragen an einen anderen.
      apiKey: cachedApiKeys[apiBackend] || '',
      apiKeys: { ...cachedApiKeys },
      model: cachedSettings.api.model,
      temperature: cachedSettings.api.temperature,
      maxTokens: cachedSettings.api.maxTokens,
      apiBackend,
      ollamaEndpoint: cachedSettings.api.ollamaEndpoint || 'http://localhost:11434',
    },
  };
}

export function getPublicSettings() {
  const apiBackend = cachedSettings.api.apiBackend || 'openrouter';
  const apiKeysPresent = Object.fromEntries(
    Object.keys(PROVIDERS).map((id) => [id, Boolean(cachedApiKeys[id])]),
  );
  return {
    api: {
      apiKeyPresent: Boolean(apiKeysPresent[apiBackend]),
      apiKeysPresent,
      model: cachedSettings.api.model,
      temperature: cachedSettings.api.temperature,
      maxTokens: cachedSettings.api.maxTokens,
      encryption: safeStorage?.isEncryptionAvailable?.() ? 'safeStorage' : 'local',
      apiBackend,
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
  await schreibeConfig();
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
  const apiBackend = normalizeBackend(api.apiBackend, current.api.apiBackend);
  const ollamaEndpoint = typeof api.ollamaEndpoint === 'string' && api.ollamaEndpoint.trim() ? api.ollamaEndpoint.trim() : current.api.ollamaEndpoint;

  const apiKeyCandidate = typeof api.apiKey === 'string' ? api.apiKey : typeof api.apiKeyPlaintext === 'string' ? api.apiKeyPlaintext : null;
  // Ein neuer Key gehört zum gewählten Anbieter; leer heisst "behalten".
  const newKey = apiKeyCandidate === null ? '' : String(apiKeyCandidate).trim();
  const apiKeys = { ...cachedSettings.api.apiKeys };
  const nextApiKeys = { ...cachedApiKeys };
  if (newKey && PROVIDERS[apiBackend]) {
    apiKeys[apiBackend] = await encryptApiKey(newKey);
    nextApiKeys[apiBackend] = newKey;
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

  cachedApiKeys = nextApiKeys;
  cachedSettings = {
    version: SETTINGS_VERSION,
    api: {
      model,
      temperature,
      maxTokens,
      apiKeys,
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

  await schreibeConfig();

  return getPublicSettings();
}

/**
 * Setzt alle Einstellungen auf die Standardwerte zurück. Die API-Keys
 * bleiben erhalten, da sie separat verschlüsselt gespeichert werden.
 */
export async function resetSettings() {
  // Die geöffnete Kampagne ist keine Einstellung, sondern Sitzungszustand.
  // Ein Reset darf die laufende DB nicht heimlich auf 'default' umbiegen.
  const currentCampaign = cachedSettings.lastCampaign || 'default';

  // Defaults laden
  const defaults = structuredClone(DEFAULT_SETTINGS);
  defaults.lastCampaign = currentCampaign;

  // Nur die verschlüsselte Form übernehmen. Der Klartext darf hier nicht
  // hinein: cachedSettings wird unten unverändert nach config.json
  // geschrieben, der Key läge sonst im Klartext auf der Platte.
  // cachedApiKeys bleibt unangetastet.
  defaults.api.apiKeys = { ...cachedSettings.api.apiKeys };

  cachedSettings = defaults;

  await schreibeConfig();

  return getPublicSettings();
}

