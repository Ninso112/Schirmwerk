// @ts-check
import { describe, it, expect, vi, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs/promises';
import { rmSync } from 'node:fs';
import Database from 'better-sqlite3';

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
  createBackup, listBackups, pruneBackups, restoreBackup, restoreBestiaryBackup, importCampaign } = await import('./filemanager.js');

// TEST_ROOT traegt Date.now() im Namen, es entstand also bei JEDEM Lauf
// ein neues Verzeichnis. Das afterAll weiter unten raeumte nur die eine
// Testkampagne weg, nicht die Wurzel und nicht den backups-Ordner.
afterAll(async () => {
  await fs.rm(TEST_ROOT, { recursive: true, force: true }).catch(() => {});
});

/** Kleinste Datei, die wie eine Schirmwerk-Kampagne aussieht; `stand` markiert den Inhalt. */
function kampagnenDatei(datei, stand = '') {
  rmSync(datei, { force: true });
  const db = new Database(datei);
  db.exec('CREATE TABLE characters (id INTEGER PRIMARY KEY, name TEXT); CREATE TABLE npcs (id INTEGER PRIMARY KEY, name TEXT);');
  db.prepare('INSERT INTO characters (name) VALUES (?)').run(stand);
  db.close();
}

/** Liest die Markierung aus kampagnenDatei zurück. */
function standVon(datei) {
  const db = new Database(datei, { readonly: true });
  try { return db.prepare('SELECT name FROM characters').get()?.name; } finally { db.close(); }
}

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
    kampagnenDatei(dbPfad(), 'STAND-ALT');

    const sicherung = await createBackup(kampagne);
    expect(sicherung).toBeTruthy();

    // Zwischendurch weiterspielen …
    kampagnenDatei(dbPfad(), 'STAND-NEU');

    const res = await restoreBackup(kampagne, sicherung);
    expect(res.ok).toBe(true);
    expect(standVon(dbPfad())).toBe('STAND-ALT');

    // … und der überschriebene Stand muss als Sicherheitskopie existieren.
    expect(res.safety).toBeTruthy();
    expect(standVon(res.safety)).toBe('STAND-NEU');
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

  it('spielt keine beschädigte Sicherung über die Kampagne', async () => {
    // Sonst öffnete auch der Rettungsversuch danach dieselbe kaputte Datei.
    const kaputt = path.join(path.dirname((await listBackups(kampagne))[0].path), `${kampagne}-kaputt.db`);
    await fs.writeFile(kaputt, 'Das ist keine Datenbank.');
    const vorher = standVon(dbPfad());

    await expect(restoreBackup(kampagne, kaputt)).rejects.toThrow(/keine Schirmwerk-Kampagne/);
    expect(standVon(dbPfad())).toBe(vorher);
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
    kampagnenDatei(quelle);
    const bestehend = path.join(TEST_ROOT, 'kampagnen', 'Hafen', 'kampagne.db');
    await fs.mkdir(path.dirname(bestehend), { recursive: true });
    await fs.writeFile(bestehend, 'ALT');

    const name = await importCampaign(quelle, 'Hafen');
    expect(name).toBe('Hafen 2');
    expect(await fs.readFile(bestehend, 'utf8')).toBe('ALT');
    expect(await importCampaign(quelle, 'Hafen')).toBe('Hafen 3');
  });

  it('weist Dateien ab, die keine Kampagne sind, und legt nichts an', async () => {
    // Der Dialog erlaubt "Alle Dateien". Vorher wurde alles kopiert und
    // geöffnet — die App stand danach ohne brauchbare Datenbank da.
    const text = path.join(TEST_ROOT, 'notizen.db');
    await fs.writeFile(text, 'Das ist keine Datenbank.');
    await expect(importCampaign(text, 'Notizen')).rejects.toThrow(/keine Schirmwerk-Kampagne/);

    const rezepte = path.join(TEST_ROOT, 'rezepte.db');
    const db = new Database(rezepte);
    db.exec('CREATE TABLE rezepte (id INTEGER PRIMARY KEY)');
    db.close();
    await expect(importCampaign(rezepte, 'Fremd')).rejects.toThrow(/keine Schirmwerk-Kampagne/);

    const ordner = await fs.readdir(path.join(TEST_ROOT, 'kampagnen'));
    expect(ordner).not.toContain('Notizen');
    expect(ordner).not.toContain('Fremd');
  });
});

describe('Neue Kampagne', () => {
  it('lehnt einen schon vergebenen Namen ab, statt die alte zu öffnen', async () => {
    const pfad = path.join(TEST_ROOT, 'kampagnen', 'Doppelt', 'kampagne.db');
    await fs.mkdir(path.dirname(pfad), { recursive: true });
    kampagnenDatei(pfad);
    await expect(createCampaign('Doppelt')).rejects.toThrow(/existiert bereits/);
    // Auch, wenn erst die Bereinigung den Namen gleich macht.
    await expect(createCampaign('Doppelt!')).rejects.toThrow(/existiert bereits/);
  });
});

describe('Sicherungen je Kampagne', () => {
  it('zählt die Sicherungen von "Hafen-2" nicht zu "Hafen"', async () => {
    const ordner = path.join(TEST_ROOT, 'backups');
    await fs.mkdir(ordner, { recursive: true });
    const fremd = path.join(ordner, 'Hafen-2-2026-01-01T10-00-00.db');
    await fs.writeFile(fremd, 'x');
    await fs.writeFile(path.join(ordner, 'Hafen-2026-01-01T10-00-00.db'), 'x');
    await fs.writeFile(path.join(ordner, 'Hafen-vor-migration-2026-01-01T10-00-00-1.db'), 'x');
    expect((await listBackups('Hafen')).map((b) => b.name).sort())
      .toEqual(['Hafen-2026-01-01T10-00-00.db', 'Hafen-vor-migration-2026-01-01T10-00-00-1.db']);
    await pruneBackups('Hafen', 0);
    await expect(fs.access(fremd)).resolves.toBeUndefined();
  });
});

describe('Bestiarium zurückspielen', () => {
  it('spielt keine Kampagnen-Sicherung oder kaputte Datei über das Bestiarium', async () => {
    const ordner = path.join(TEST_ROOT, 'backups');
    await fs.mkdir(ordner, { recursive: true });
    const ziel = path.join(TEST_ROOT, 'bestiarium.db');
    await fs.writeFile(ziel, 'BESTIARIUM');
    const kampagne = path.join(ordner, 'bestiarium.global-2026-01-01T10-00-00.db');
    kampagnenDatei(kampagne);
    await expect(restoreBestiaryBackup(ziel, kampagne)).rejects.toThrow(/keine Bestiarium-Sicherung/);
    expect(await fs.readFile(ziel, 'utf8')).toBe('BESTIARIUM');
  });
});
