// @ts-check
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync, readdirSync, existsSync, writeFileSync } from 'node:fs';

// Gegen eine echte SQLite-Datei, die wie eine alte Kampagne aussieht:
// beide Spalten vorhanden, mit Daten drin, FTS-Trigger aktiv. Nur so
// zeigt sich, ob DROP COLUMN an den Triggern haengenbleibt.

let datenDir;

vi.mock('electron', () => ({
  app: { getPath: () => datenDir },
}));

const { entferneAltlastSpalten } = await import('./_core.js');

/** Baut eine Datei im Zustand VOR der Migration. */
function alteKampagne(datei) {
  const db = new Database(datei);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE npcs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, role TEXT DEFAULT '',
      description TEXT DEFAULT '', motivation TEXT DEFAULT '', faction TEXT DEFAULT '',
      specials TEXT DEFAULT '', notes TEXT DEFAULT '', portrait_path TEXT DEFAULT ''
    );
    CREATE TABLE locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT DEFAULT '',
      atmosphere TEXT DEFAULT '', secrets TEXT DEFAULT '', type TEXT DEFAULT 'Ort',
      parent_location_id INTEGER
    );
    CREATE VIRTUAL TABLE npcs_fts USING fts5(
      name, role, description, motivation, faction, specials, notes,
      content='npcs', content_rowid='id'
    );
    CREATE TRIGGER npcs_ai AFTER INSERT ON npcs BEGIN
      INSERT INTO npcs_fts(rowid, name, role, description, motivation, faction, specials, notes)
      VALUES (new.id, new.name, new.role, new.description, new.motivation, new.faction, new.specials, new.notes);
    END;
  `);
  db.prepare('INSERT INTO npcs (name, role, portrait_path) VALUES (?, ?, ?)')
    .run('Hafenmeister', 'Zeuge', '/tmp/hafenmeister.png');
  db.prepare('INSERT INTO locations (name, type, parent_location_id) VALUES (?, ?, ?)')
    .run('Kaimauer', 'Ort', 7);
  return db;
}

const spalten = (db, tabelle) =>
  db.prepare(`PRAGMA table_info(${tabelle})`).all().map((s) => s.name);

const sicherungen = () => (existsSync(path.join(datenDir, 'backups'))
  ? readdirSync(path.join(datenDir, 'backups')) : []);

beforeEach(() => { datenDir = mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-migration-')); });
afterEach(() => { rmSync(datenDir, { recursive: true, force: true }); });

describe('Migration: tote Spalten entfernen', () => {
  it('entfernt beide Spalten aus einer alten Datei', () => {
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    expect(spalten(db, 'npcs')).toContain('portrait_path');
    expect(spalten(db, 'locations')).toContain('parent_location_id');

    const ergebnis = entferneAltlastSpalten(db, 'Ravenna');

    expect(ergebnis.entfernt).toEqual(['npcs.portrait_path', 'locations.parent_location_id']);
    expect(spalten(db, 'npcs')).not.toContain('portrait_path');
    expect(spalten(db, 'locations')).not.toContain('parent_location_id');
    db.close();
  });

  it('schreibt vorher eine Sicherung, die den alten Stand enthält', () => {
    // Der Kern der Zusage: was geloescht wird, liegt vorher woanders.
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    const { sicherung } = entferneAltlastSpalten(db, 'Ravenna');
    db.close();

    expect(existsSync(sicherung)).toBe(true);
    expect(path.basename(sicherung)).toMatch(/^Ravenna-vor-migration-/);

    const kopie = new Database(sicherung, { readonly: true });
    expect(spalten(kopie, 'npcs')).toContain('portrait_path');
    expect(kopie.prepare('SELECT portrait_path FROM npcs WHERE name = ?').get('Hafenmeister'))
      .toEqual({ portrait_path: '/tmp/hafenmeister.png' });
    expect(kopie.prepare('SELECT parent_location_id FROM locations WHERE name = ?').get('Kaimauer'))
      .toEqual({ parent_location_id: 7 });
    kopie.close();
  });

  it('lässt die übrigen Daten unangetastet', () => {
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    entferneAltlastSpalten(db, 'Ravenna');
    expect(db.prepare('SELECT name, role FROM npcs').get())
      .toEqual({ name: 'Hafenmeister', role: 'Zeuge' });
    expect(db.prepare('SELECT name, type FROM locations').get())
      .toEqual({ name: 'Kaimauer', type: 'Ort' });
    db.close();
  });

  it('lässt die Volltextsuche heil', () => {
    // DROP COLUMN an einer Tabelle mit FTS-Trigger ist der Fall, an dem
    // so eine Migration typischerweise scheitert.
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    entferneAltlastSpalten(db, 'Ravenna');
    expect(db.prepare("SELECT name FROM npcs_fts WHERE npcs_fts MATCH 'Hafen*'").get())
      .toEqual({ name: 'Hafenmeister' });
    // Und der Trigger greift weiterhin.
    db.prepare('INSERT INTO npcs (name, role) VALUES (?, ?)').run('Schmuggler', 'Bote');
    expect(db.prepare("SELECT name FROM npcs_fts WHERE npcs_fts MATCH 'Schmuggl*'").get())
      .toEqual({ name: 'Schmuggler' });
    db.close();
  });

  it('läuft beim zweiten Mal ins Leere und sichert nicht erneut', () => {
    // initDatabase() ruft die Migration bei JEDEM Start auf. Ohne diese
    // Eigenschaft entstuende bei jedem Start eine neue Sicherung.
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    entferneAltlastSpalten(db, 'Ravenna');
    const nachErstem = sicherungen().length;
    expect(nachErstem).toBe(1);

    expect(entferneAltlastSpalten(db, 'Ravenna')).toBeNull();
    expect(sicherungen()).toHaveLength(nachErstem);
    db.close();
  });

  it('lässt die Spalten stehen, wenn die Sicherung scheitert', () => {
    // Die eigentliche Zusage. Ohne sie waere die Migration ein Loeschen
    // ohne Netz — und der Fehlerfall ist genau der, in dem man das Netz
    // braucht. Hier wird das Backup-Verzeichnis unmoeglich gemacht:
    // datenDir/backups ist eine DATEI, mkdirSync scheitert daran.
    const db = alteKampagne(path.join(datenDir, 'alt.db'));
    writeFileSync(path.join(datenDir, 'backups'), 'kein Verzeichnis');

    expect(entferneAltlastSpalten(db, 'Ravenna')).toBeNull();
    expect(spalten(db, 'npcs')).toContain('portrait_path');
    expect(spalten(db, 'locations')).toContain('parent_location_id');
    expect(db.prepare('SELECT portrait_path FROM npcs').get())
      .toEqual({ portrait_path: '/tmp/hafenmeister.png' });
    db.close();
  });

  it('rührt eine bereits saubere Datei nicht an', () => {
    const datei = path.join(datenDir, 'neu.db');
    const db = new Database(datei);
    db.exec('CREATE TABLE npcs (id INTEGER PRIMARY KEY, name TEXT); CREATE TABLE locations (id INTEGER PRIMARY KEY, name TEXT);');
    expect(entferneAltlastSpalten(db, 'Frisch')).toBeNull();
    expect(sicherungen()).toEqual([]);
    db.close();
  });
});
