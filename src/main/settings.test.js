import { describe, it, expect, vi, beforeEach } from 'vitest';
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
    expect(raw.api.apiKeyEncryption).toBe('local-aes-256-gcm');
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
