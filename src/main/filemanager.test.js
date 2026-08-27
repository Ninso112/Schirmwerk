// @ts-check
import { describe, it, expect, vi, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';

const TEST_ROOT = path.join(os.tmpdir(), 'schirmwerk-sync-test-' + Date.now());

vi.mock('electron', () => ({
  app: {
    getPath: (key) => {
      if (key === 'userData') return TEST_ROOT;
      return os.tmpdir();
    },
    getAppPath: () => TEST_ROOT,
  },
}));

const { sanitizeName, ensureWithin, exportSyncPackage, importSyncPackage, createCampaign } = await import('./filemanager.js');

describe('sync package roundtrip', () => {
  const campaignName = 'TestSync';
  let exportedPath = null;

  afterAll(async () => {
    if (exportedPath) {
      await fs.unlink(exportedPath).catch(() => {});
    }
    const dir = path.join(TEST_ROOT, 'kampagnen', campaignName);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    const syncDir = path.join(TEST_ROOT, 'sync');
    await fs.rm(syncDir, { recursive: true, force: true }).catch(() => {});
  });

  it('erstellt eine Kampagne und legt eine DB-Datei an', async () => {
    const name = await createCampaign(campaignName);
    expect(name).toBe(campaignName);
    // Dummy-DB-Datei anlegen, da createCampaign nur das Verzeichnis erstellt
    const dbPath = path.join(TEST_ROOT, 'kampagnen', campaignName, 'kampagne.db');
    await fs.writeFile(dbPath, Buffer.from('SQLite-format-3 dummy'));
  });

  it('exportiert ein Sync-Paket', async () => {
    const res = await exportSyncPackage(campaignName);
    expect(res).toBeTruthy();
    expect(res.path).toMatch(/\.schirm\.json$/);
    expect(res.campaign).toBe(campaignName);
    expect(res.size).toBeGreaterThan(0);
    exportedPath = res.path;
  });

  it('Sync-Paket enthaelt eine gueltige JSON-Manifest', async () => {
    const raw = await fs.readFile(exportedPath, 'utf8');
    const manifest = JSON.parse(raw);
    expect(manifest.format).toBe('schirmwerk-sync-v1');
    expect(manifest.campaign).toBe(campaignName);
    expect(manifest.exportedAt).toBeTruthy();
    expect(typeof manifest.dbBase64).toBe('string');
    expect(manifest.dbBase64.length).toBeGreaterThan(0);
  });

  it('importiert ein Sync-Paket', async () => {
    const name = await importSyncPackage(exportedPath, 'TestSyncImported');
    expect(name).toBe('TestSyncImported');
    // Aufraeumen
    const dir = path.join(TEST_ROOT, 'kampagnen', 'TestSyncImported');
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });
});

describe('sanitizeName', () => {
  it('akzeptiert gueltige Namen', () => {
    expect(sanitizeName('Meine Kampagne')).toBe('Meine Kampagne');
    expect(sanitizeName('Hôtel España')).toBe('Hôtel España');
  });

  it('lehnt leere Namen ab', () => {
    expect(() => sanitizeName('', 'Test')).toThrow();
  });

  it('lehnt Namen mit ungueltigen Zeichen ab', () => {
    // sanitizeName filtert gefaehrliche Zeichen heraus und ersetzt Slashes
    // mit Spaces. '..' und ';' werden komplett entfernt.
    expect(sanitizeName('foo;DROP', 'Test')).toBe('fooDROP');
    expect(sanitizeName('foo/bar', 'Test')).toBe('foo bar');
    expect(sanitizeName('../etc/passwd', 'Test')).toBe('etc passwd');
  });
});

describe('ensureWithin', () => {
  it('akzeptiert Pfade innerhalb des Basises', () => {
    const base = path.resolve('/safe/base');
    expect(() => ensureWithin(base, path.join(base, 'sub'))).not.toThrow();
  });

  it('lehnt Pfade ausserhalb ab', () => {
    expect(() => ensureWithin('/safe/base', '/etc/passwd')).toThrow();
  });
});
