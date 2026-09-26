import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';

const tmpRoot = path.join(os.tmpdir(), `schirmwerk-settings-${process.pid}-${Date.now()}`);

vi.mock('electron', () => ({
  app: { getPath: () => tmpRoot },
  // Kein OS-Keyring im Test → der lokale AES-Pfad wird genutzt.
  safeStorage: { isEncryptionAvailable: () => false },
}));

const { loadSettings, saveSettings, resetSettings, getSettings, getPublicSettings,
  setLastCampaign, getLastCampaign } = await import('./settings.js');

// tmpRoot enthaelt PID und Zeitstempel: ohne dieses Aufraeumen blieb nach
// jedem Testlauf ein weiteres Verzeichnis in /tmp zurueck.
afterAll(async () => {
  await fs.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
});

describe('settings – API-Key-Lebenszyklus', () => {
  beforeEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
    await loadSettings();
  });

  it('verschlüsselt den Key lokal, wenn safeStorage fehlt', async () => {
    await saveSettings({ api: { apiKey: 'sk-or-testschluessel123456' } });
    expect(getSettings().api.apiKey).toBe('sk-or-testschluessel123456');

    const raw = JSON.parse(await fs.readFile(path.join(tmpRoot, 'config.json'), 'utf8'));
    expect(raw.api.apiKeys.openrouter.encryption).toBe('local-aes-256-gcm');
    expect(JSON.stringify(raw)).not.toContain('sk-or-testschluessel123456');
  });

  it('behält den Key, wenn andere Einstellungen gespeichert werden', async () => {
    await saveSettings({ api: { apiKey: 'sk-or-testschluessel123456' } });
    await saveSettings({ api: { apiKey: '', model: 'anthropic/claude-sonnet-4-6' } });
    expect(getSettings().api.apiKey).toBe('sk-or-testschluessel123456');
    expect(getSettings().api.model).toBe('anthropic/claude-sonnet-4-6');
  });

  it('behält den Key über resetSettings hinweg im Speicher', async () => {
    await saveSettings({ api: { apiKey: 'sk-or-testschluessel123456' } });
    await resetSettings();
    expect(getSettings().api.apiKey).toBe('sk-or-testschluessel123456');
    expect(getPublicSettings().api.apiKeyPresent).toBe(true);
  });

  it('schreibt den Klartext-Key auch beim Reset nicht auf die Platte', async () => {
    await saveSettings({ api: { apiKey: 'sk-or-testschluessel123456' } });
    await resetSettings();
    const text = await fs.readFile(path.join(tmpRoot, 'config.json'), 'utf8');
    expect(text).not.toContain('sk-or-testschluessel123456');
  });
});

describe('settings – ein Key je Anbieter', () => {
  beforeEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
    await loadSettings();
  });

  it('hält die Keys der Anbieter getrennt, auch über einen Neustart', async () => {
    await saveSettings({ api: { apiBackend: 'openrouter', apiKey: 'sk-or-testschluessel123456' } });
    await saveSettings({ api: { apiBackend: 'opencode', apiKey: 'sk-zen-testschluessel12345' } });
    await loadSettings();

    const { api } = getSettings();
    expect(api.apiBackend).toBe('opencode');
    expect(api.apiKey).toBe('sk-zen-testschluessel12345');
    expect(api.apiKeys.openrouter).toBe('sk-or-testschluessel123456');
    expect(getPublicSettings().api.apiKeysPresent).toEqual({ openrouter: true, opencode: true, commandcode: false });
  });

  it('gibt einem Anbieter ohne Key nicht den eines anderen', async () => {
    await saveSettings({ api: { apiBackend: 'openrouter', apiKey: 'sk-or-testschluessel123456' } });
    await saveSettings({ api: { apiBackend: 'commandcode' } });
    expect(getSettings().api.apiKey).toBe('');
    expect(getPublicSettings().api.apiKeyPresent).toBe(false);
  });

  it('übernimmt den einzelnen Key älterer Konfigurationen für OpenRouter', async () => {
    await saveSettings({ api: { apiKey: 'sk-or-testschluessel123456' } });
    const configPath = path.join(tmpRoot, 'config.json');
    const raw = JSON.parse(await fs.readFile(configPath, 'utf8'));
    const { encrypted, encryption } = raw.api.apiKeys.openrouter;
    raw.api = { ...raw.api, apiKeys: undefined, apiKeyEncrypted: encrypted, apiKeyEncryption: encryption };
    await fs.writeFile(configPath, JSON.stringify(raw), 'utf8');

    await loadSettings();
    expect(getSettings().api.apiKeys.openrouter).toBe('sk-or-testschluessel123456');
  });
});

describe('settings – normalizeSettings behält UI-Felder', () => {
  beforeEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
  });

  it('überlebt Hotkeys und Backup-Intervall einen Neustart', async () => {
    await fs.writeFile(
      path.join(tmpRoot, 'config.json'),
      JSON.stringify({
        version: 1,
        api: {},
        ui: { theme: 'light', fontSize: 15, backupIntervalMinutes: 5, hotkeys: { search: 'KeyG' } },
      }),
      'utf8',
    );
    await loadSettings();
    const ui = getPublicSettings().ui;
    expect(ui.backupIntervalMinutes).toBe(5);
    expect(ui.hotkeys.search).toBe('KeyG');
    // Nicht gesetzte Hotkeys fallen auf die Defaults zurück
    expect(ui.hotkeys.undo).toBe('KeyZ');
    expect(ui.theme).toBe('light');
  });
});

describe('settings – zuletzt geöffnete Kampagne', () => {
  beforeEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
    await loadSettings();
  });

  it('überlebt einen Neustart', async () => {
    // Vorher lebte die aktive Kampagne nur in einer Modul-Variablen und
    // der Start öffnete immer 'default' — der Wechsel zu einem anderen
    // Abenteuer hielt nie über das Beenden hinaus.
    await setLastCampaign('Nachtwache');
    await loadSettings();
    expect(getLastCampaign()).toBe('Nachtwache');
  });

  it('geht beim Speichern anderer Einstellungen nicht verloren', async () => {
    await setLastCampaign('Nachtwache');
    await saveSettings({ api: { model: 'anthropic/claude-sonnet-4-6' } });
    expect(getLastCampaign()).toBe('Nachtwache');
    await loadSettings();
    expect(getLastCampaign()).toBe('Nachtwache');
  });

  it('bleibt bei einem Einstellungs-Reset bestehen', async () => {
    // Die offene Kampagne ist Sitzungszustand, keine Einstellung: ein
    // Reset darf die laufende Datenbank nicht heimlich umbiegen.
    await setLastCampaign('Nachtwache');
    await resetSettings();
    expect(getLastCampaign()).toBe('Nachtwache');
  });

  it('fällt bei leerem Namen auf default zurück', async () => {
    await setLastCampaign('');
    expect(getLastCampaign()).toBe('default');
    expect(getPublicSettings().lastCampaign).toBe('default');
  });
});

describe('settings – ui wird zusammengeführt, nicht ersetzt', () => {
  beforeEach(async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
    await loadSettings();
  });

  it('behält nicht mitgeschickte UI-Felder', async () => {
    // Ein Aufruf mit nur einem Teilfeld übernahm vorher das ganze
    // Objekt und löschte damit alles andere. Beim Testen einer neuen
    // Funktion hat mir das eine echte Konfiguration zerlegt.
    await saveSettings({
      ui: { theme: 'light', palette: 'gruvbox', fontSize: 15,
        backupIntervalMinutes: 5, playerPortraits: true,
        hotkeys: { search: 'KeyG', combat: 'KeyJ' } },
    });

    await saveSettings({ ui: { theme: 'dark' } });

    const { ui } = getPublicSettings();
    expect(ui.theme).toBe('dark');
    expect(ui.palette).toBe('gruvbox');
    expect(ui.fontSize).toBe(15);
    expect(ui.backupIntervalMinutes).toBe(5);
    expect(ui.playerPortraits).toBe(true);
    expect(ui.hotkeys.search).toBe('KeyG');
  });

  it('führt auch die Hotkeys einzeln zusammen', async () => {
    await saveSettings({ ui: { hotkeys: { search: 'KeyG', combat: 'KeyJ' } } });
    await saveSettings({ ui: { hotkeys: { search: 'KeyH' } } });

    const { hotkeys } = getPublicSettings().ui;
    expect(hotkeys.search).toBe('KeyH');
    expect(hotkeys.combat).toBe('KeyJ');
    // Nie gesetzte bleiben auf dem Standard.
    expect(hotkeys.undo).toBe('KeyZ');
  });

  it('lässt ui unangetastet, wenn gar keines mitkommt', async () => {
    await saveSettings({ ui: { palette: 'nord', playerPortraits: true } });
    await saveSettings({ api: { model: 'anthropic/claude-sonnet-4-6' } });

    expect(getPublicSettings().ui.palette).toBe('nord');
    expect(getPublicSettings().ui.playerPortraits).toBe(true);
  });

  it('überlebt einen Neustart', async () => {
    await saveSettings({ ui: { palette: 'dracula', playerPortraits: true } });
    await loadSettings();
    expect(getPublicSettings().ui.palette).toBe('dracula');
    expect(getPublicSettings().ui.playerPortraits).toBe(true);
  });
});

describe('config.json schreiben', () => {
  it('ersetzt die Datei atomar und lässt keine Zwischendatei liegen', async () => {
    await fs.rm(tmpRoot, { recursive: true, force: true });
    await fs.mkdir(tmpRoot, { recursive: true });
    await loadSettings();
    await saveSettings({ ui: { theme: 'dark' } });
    const dateien = await fs.readdir(tmpRoot);
    expect(dateien).toContain('config.json');
    expect(dateien.some((d) => d.endsWith('.tmp'))).toBe(false);
    expect(JSON.parse(await fs.readFile(path.join(tmpRoot, 'config.json'), 'utf8')).ui.theme).toBe('dark');
  });

  it('verkraftet zwei gleichzeitige Schreibvorgänge', async () => {
    await loadSettings();
    await Promise.all([saveSettings({ ui: { theme: 'light' } }), setLastCampaign('Parallel')]);
    const gespeichert = JSON.parse(await fs.readFile(path.join(tmpRoot, 'config.json'), 'utf8'));
    expect(gespeichert).toMatchObject({ lastCampaign: 'Parallel', ui: { theme: 'light' } });
  });
});
