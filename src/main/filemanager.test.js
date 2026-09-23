// @ts-check
import { describe, it, expect, vi, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';

const TEST_ROOT = path.join(os.tmpdir(), 'schirmwerk-filemanager-test-' + Date.now());

vi.mock('electron', () => ({
  app: {
    getPath: (key) => {
      if (key === 'userData') return TEST_ROOT;
      return os.tmpdir();
    },
    getAppPath: () => TEST_ROOT,
  },
}));

const { sanitizeName, ensureWithin, createCampaign,
  createBackup, listBackups, restoreBackup, importCampaign } = await import('./filemanager.js');

// TEST_ROOT traegt Date.now() im Namen, es entstand also bei JEDEM Lauf
// ein neues Verzeichnis. Das afterAll weiter unten raeumte nur die eine
// Testkampagne weg, nicht die Wurzel und nicht den backups-Ordner.
afterAll(async () => {
  await fs.rm(TEST_ROOT, { recursive: true, force: true }).catch(() => {});
});

describe('Kampagnen anlegen', () => {
  const campaignName = 'TestKampagne';

  afterAll(async () => {
    const dir = path.join(TEST_ROOT, 'kampagnen', campaignName);
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  });

  it('erstellt eine Kampagne und legt ein Verzeichnis an', async () => {
    const name = await createCampaign(campaignName);
    expect(name).toBe(campaignName);
    const dir = path.join(TEST_ROOT, 'kampagnen', campaignName);
    await expect(fs.access(dir)).resolves.toBeUndefined();
  });

  it('bereinigt den Namen dabei', async () => {
    const name = await createCampaign('  Der   Graue//Hafen  ');
    expect(name).toBe('Der Graue Hafen');
    await fs.rm(path.join(TEST_ROOT, 'kampagnen', name), { recursive: true, force: true }).catch(() => {});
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

describe('restoreBackup', () => {
  const kampagne = 'Wiederherstellung';
  const dbPfad = () => path.join(TEST_ROOT, 'kampagnen', kampagne, 'kampagne.db');

  it('spielt einen alten Stand zurück und sichert den aktuellen vorher', async () => {
    await createCampaign(kampagne);
    await fs.mkdir(path.dirname(dbPfad()), { recursive: true });
    await fs.writeFile(dbPfad(), 'STAND-ALT');

    const sicherung = await createBackup(kampagne);
    expect(sicherung).toBeTruthy();

    // Zwischendurch weiterspielen …
    await fs.writeFile(dbPfad(), 'STAND-NEU');

    const res = await restoreBackup(kampagne, sicherung);
    expect(res.ok).toBe(true);
    expect(await fs.readFile(dbPfad(), 'utf8')).toBe('STAND-ALT');

    // … und der überschriebene Stand muss als Sicherheitskopie existieren.
    expect(res.safety).toBeTruthy();
    expect(await fs.readFile(res.safety, 'utf8')).toBe('STAND-NEU');
  });

  it('räumt WAL-Reste der überschriebenen Datenbank weg', async () => {
    // Bleiben -wal/-shm liegen, schreibt der nächste Checkpoint die
    // gerade ersetzten Daten wieder zurück.
    await fs.writeFile(`${dbPfad()}-wal`, 'muell');
    await fs.writeFile(`${dbPfad()}-shm`, 'muell');
    const sicherung = (await listBackups(kampagne))[0];

    await restoreBackup(kampagne, sicherung.path);

    await expect(fs.access(`${dbPfad()}-wal`)).rejects.toThrow();
    await expect(fs.access(`${dbPfad()}-shm`)).rejects.toThrow();
  });

  it('weist Pfade ausserhalb des Backup-Ordners ab', async () => {
    // Der Pfad kommt aus dem Renderer: ohne Prüfung liesse sich jede
    // beliebige Datei zur Kampagnen-Datenbank machen.
    const fremd = path.join(TEST_ROOT, 'fremd.db');
    await fs.writeFile(fremd, 'FREMD');
    const vorher = await fs.readFile(dbPfad(), 'utf8');

    await expect(restoreBackup(kampagne, fremd)).rejects.toThrow(/ausserhalb/);
    await expect(restoreBackup(kampagne, '../../etc/passwd')).rejects.toThrow(/ausserhalb/);

    // Die Datenbank darf dabei unangetastet bleiben.
    expect(await fs.readFile(dbPfad(), 'utf8')).toBe(vorher);
  });

  it('lehnt einen unbrauchbaren Kampagnennamen ab', async () => {
    const sicherung = (await listBackups(kampagne))[0];
    await expect(restoreBackup('', sicherung.path)).rejects.toThrow(/Kampagnenname/);
    await expect(restoreBackup('///', sicherung.path)).rejects.toThrow(/Kampagnenname/);
  });
});

describe('Kampagne importieren', () => {
  it('überschreibt keine bestehende Kampagne gleichen Namens', async () => {
    // Vorher wurde die Datei einfach darüberkopiert — auch über die
    // gerade offene Kampagne.
    const quelle = path.join(TEST_ROOT, 'import.db');
    await fs.writeFile(quelle, 'NEU');
    const bestehend = path.join(TEST_ROOT, 'kampagnen', 'Hafen', 'kampagne.db');
    await fs.mkdir(path.dirname(bestehend), { recursive: true });
    await fs.writeFile(bestehend, 'ALT');

    const name = await importCampaign(quelle, 'Hafen');
    expect(name).toBe('Hafen 2');
    expect(await fs.readFile(bestehend, 'utf8')).toBe('ALT');
    expect(await importCampaign(quelle, 'Hafen')).toBe('Hafen 3');
  });
});
