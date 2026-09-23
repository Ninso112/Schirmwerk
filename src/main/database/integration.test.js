// Gegen echtes SQLite: die Pfade, die über mehrere Module laufen
// (Schreiben + Changelog, Suche über FTS, Sicherung einer offenen WAL-DB).
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import Database from 'better-sqlite3';

const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-integration-'));
vi.mock('electron', () => ({ app: { getPath: () => verzeichnis } }));

const db = await import('./index.js');
const { createBackup } = await import('../filemanager.js');

beforeAll(() => { db.initDatabase('integration'); });
afterAll(() => {
  db.closeDatabase();
  fs.rmSync(verzeichnis, { recursive: true, force: true });
});

describe('Datenbank-Integration', () => {
  it('findet einen neuen NSC über die Volltextsuche', () => {
    db.createNpc({ name: 'Grimwald', description: 'Ein verschrobener Alchemist' });
    const treffer = db.globalSearch('Alchemist');
    expect(treffer.map((t) => t.title)).toContain('Grimwald');
  });

  it('macht das Auflösen eines Plot-Hooks rückgängig', () => {
    const id = Number(db.createPlotHook({ description: 'Der verschwundene Brief' }));
    db.resolvePlotHook(id);
    const eintrag = db.listChangelog(1)[0];
    expect(eintrag.entity_type).toBe('plot_hook');
    expect(db.undoChangelogEntry(eintrag.id)).toEqual({ ok: true });
    expect(db.getAllPlotHooks().find((h) => h.id === id).resolved).toBe(0);
  });

  it('schreibt nichts, wenn der Changelog-Eintrag scheitert', () => {
    const vorher = db.getAllQuests().length;
    db.getDb().exec('ALTER TABLE changelog RENAME TO changelog_weg');
    try {
      expect(() => db.createQuest({ title: 'Halbe Sache' })).toThrow();
    } finally {
      db.getDb().exec('ALTER TABLE changelog_weg RENAME TO changelog');
    }
    expect(db.getAllQuests().length).toBe(vorher);
  });

  it('sichert auch, was noch im WAL steht', async () => {
    db.createNote({ title: 'Nur im WAL' });
    const ziel = await createBackup('integration', db.getDb());
    const kopie = new Database(ziel, { readonly: true });
    const titel = kopie.prepare('SELECT title FROM notes').all().map((n) => n.title);
    kopie.close();
    expect(titel).toContain('Nur im WAL');
  });
});
