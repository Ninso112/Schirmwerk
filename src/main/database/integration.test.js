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
  db.closeBestiary();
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

  it('speichert Zufallstabellen als Liste und macht das Löschen rückgängig', () => {
    const id = Number(db.createRandomTable({ name: 'Wetter', entries: ['Regen', 'Nebel'] }));
    expect(db.getAllRandomTables().find((r) => r.id === id).entries).toEqual(['Regen', 'Nebel']);
    db.deleteRandomTable(id);
    const eintrag = db.listChangelog(1)[0];
    expect(eintrag.entity_type).toBe('random_table');
    expect(db.undoChangelogEntry(eintrag.id)).toEqual({ ok: true });
    expect(db.getAllRandomTables().find((r) => r.id === id)?.entries).toEqual(['Regen', 'Nebel']);
  });

  it('übernimmt die frühere Einzelkarte samt Nebel und Markern genau einmal', async () => {
    const { uebernehmeEinzelkarte } = await import('./_core.js');
    const roh = db.getDb();
    roh.exec("DELETE FROM maps; UPDATE locations SET map_id = NULL, marker_x = NULL, marker_y = NULL");
    const ort = Number(db.createLocation({ name: 'Altstadt', marker_x: 0.2, marker_y: 0.3 }));
    roh.prepare("INSERT OR REPLACE INTO campaign_meta (key, value) VALUES ('mapImagePath', '/karten/alt.png'), ('mapFog', '{\"enabled\":true,\"ops\":[]}')").run();

    const id = uebernehmeEinzelkarte(roh);
    const [karte] = db.listMaps();
    expect(karte).toMatchObject({ id, name: 'Karte', image_path: '/karten/alt.png', fog: '{"enabled":true,"ops":[]}' });
    expect(db.getAllLocations().find((l) => l.id === ort).map_id).toBe(id);
    expect(db.getMeta('activeMapId')).toBe(String(id));

    // Die alten Schlüssel sind weg: ein zweiter Start legt nichts neu an,
    // auch nicht, nachdem alle Karten gelöscht wurden.
    db.deleteMap(id);
    expect(uebernehmeEinzelkarte(roh)).toBeNull();
    expect(db.listMaps()).toEqual([]);
  });

  it('lässt die erste neue Karte verwaiste Marker übernehmen und räumt beim Löschen auf', () => {
    db.getDb().exec('DELETE FROM maps');
    const ort = Number(db.createLocation({ name: 'Mühle', marker_x: 0.5, marker_y: 0.5 }));
    const erste = db.createMap({ name: ' Stadt ', image_path: '/karten/stadt.png' });
    const zweite = db.createMap({ name: 'Dungeon' });
    expect(db.listMaps().map((m) => m.name)).toEqual(['Stadt', 'Dungeon']);
    expect(db.getAllLocations().find((l) => l.id === ort).map_id).toBe(erste);
    expect(db.getMeta('activeMapId')).toBe(String(erste));

    db.deleteMap(erste);
    const muehle = db.getAllLocations().find((l) => l.id === ort);
    expect(muehle).toMatchObject({ marker_x: null, marker_y: null, map_id: null });
    expect(db.getMeta('activeMapId')).toBe(String(zweite));
    expect(() => db.updateMap(zweite, { name: '  ' })).toThrow();
  });

  it('sortiert die Chronik nach Spielwelt-Zeit, Zeitloses hinten, und kennt Undo', () => {
    db.createChronicleEntry({ text: 'Ohne Zeit' });
    db.createChronicleEntry({ text: 'Tag 2', world_minutes: 2000 });
    db.createChronicleEntry({ text: 'Tag 1', world_minutes: 600 });
    expect(db.getAllChronicle().map((e) => e.text)).toEqual(['Tag 1', 'Tag 2', 'Ohne Zeit']);
    expect(() => db.createChronicleEntry({ text: '  ' })).toThrow();

    const eintrag = db.listChangelog(1)[0];
    expect(eintrag.entity_type).toBe('chronicle_entry');
    expect(db.undoChangelogEntry(eintrag.id)).toEqual({ ok: true });
    expect(db.getAllChronicle().map((e) => e.text)).toEqual(['Tag 2', 'Ohne Zeit']);
  });

  it('nimmt alle Änderungen einer KI-Antwort gemeinsam zurück, aber nur einmal', () => {
    const manuell = Number(db.createNpc({ name: 'Von Hand' }));
    const [npc, ort] = db.mitQuelle('ki:anfrage-1', () => [
      Number(db.createNpc({ name: 'Von der KI' })),
      Number(db.createLocation({ name: 'KI-Ort' })),
    ]);
    db.mitQuelle('ki:anfrage-1', () => db.updateNpc(manuell, { role: 'geändert von der KI' }));
    expect(db.zaehleQuelle('ki:anfrage-1')).toBe(3);

    expect(db.undoQuelle('ki:anfrage-1')).toEqual({ ok: true, anzahl: 3, fehler: [] });
    expect(db.getAllNpcs().some((n) => n.id === npc)).toBe(false);
    expect(db.getAllLocations().some((l) => l.id === ort)).toBe(false);
    expect(db.getAllNpcs().find((n) => n.id === manuell).role).toBe('');

    expect(db.zaehleQuelle('ki:anfrage-1')).toBe(0);
    expect(db.undoQuelle('ki:anfrage-1').anzahl).toBe(0);
    // Ohne Quelle geschriebenes bleibt "manual".
    expect(db.listChangelog(50).find((e) => e.entity_id === manuell && e.action === 'create').source).toBe('manual');
    expect(db.undoQuelle('manual').ok).toBe(false);
  });

  it('verwaltet Handouts mit Undo und lässt fremde Felder draussen', () => {
    const id = Number(db.createHandout({ title: 'Brief des Grafen', text: 'Kommt allein.', id: 999, unfug: 1 }));
    expect(db.getAllHandouts().find((h) => h.id === id)).toMatchObject({ title: 'Brief des Grafen', text: 'Kommt allein.', image_path: '' });
    expect(() => db.createHandout({ title: ' ' })).toThrow();
    db.updateHandout(id, { image_path: '/bilder/siegel.png' });
    const eintrag = db.listChangelog(1)[0];
    expect(eintrag.entity_type).toBe('handout');
    db.undoChangelogEntry(eintrag.id);
    expect(db.getAllHandouts().find((h) => h.id === id).image_path).toBe('');
  });

  it('bettet Bilder ein und findet noch nicht eingebettete Dateipfade', () => {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    expect(() => db.speichereBild('data:text/html;base64,PHNjcmlwdD4=')).toThrow();
    const karte = db.createMap({ name: 'Alt', image_path: '/karten/alt.png' });
    const handout = Number(db.createHandout({ title: 'Brief', image_path: '/bilder/brief.jpg' }));
    db.createHandout({ title: 'Ohne Bild' });

    const offen = db.bilderMitDateipfad();
    expect(offen).toEqual(expect.arrayContaining([
      { tabelle: 'maps', id: karte, image_path: '/karten/alt.png' },
      { tabelle: 'handouts', id: handout, image_path: '/bilder/brief.jpg' },
    ]));

    const bild = db.speichereBild(PNG);
    db.bettePfadEin('maps', karte, bild);
    expect(db.listMaps().find((m) => m.id === karte).image_path).toBe(`bild:${bild}`);
    expect(db.holeBild(bild)).toBe(PNG);
    expect(db.holeBild(99999)).toBeNull();
    expect(db.bilderMitDateipfad().some((e) => e.tabelle === 'maps' && e.id === karte)).toBe(false);
  });

  it('führt Hinweise mit Enthüllungsdatum, das beim Speichern stehen bleibt', () => {
    const id = Number(db.createClue({ title: 'Blutiger Handschuh', text: 'Im Hafenbecken', linked_location_id: 'x' }));
    let hinweis = db.getAllClues().find((c) => c.id === id);
    expect(hinweis).toMatchObject({ revealed: 0, revealed_at: null, linked_location_id: null });

    db.updateClue(id, { revealed: true });
    hinweis = db.getAllClues().find((c) => c.id === id);
    expect(hinweis.revealed).toBe(1);
    const datum = hinweis.revealed_at;
    expect(datum).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    // Auto-Save mit allen Feldern: das Datum bleibt.
    db.getDb().prepare('UPDATE clues SET revealed_at = ? WHERE id = ?').run('2026-01-01', id);
    db.updateClue(id, { ...hinweis, text: 'geändert' });
    expect(db.getAllClues().find((c) => c.id === id).revealed_at).toBe('2026-01-01');

    db.updateClue(id, { revealed: false });
    expect(db.getAllClues().find((c) => c.id === id).revealed_at).toBeNull();
    expect(datum).toBeTruthy();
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

  it('speichert eine per Drag-and-Drop gesetzte Reihenfolge', () => {
    const a = Number(db.createQuest({ title: 'A', priority: 'Kritisch' }));
    const b = Number(db.createQuest({ title: 'B', priority: 'Niedrig' }));
    const reihenfolge = () => db.getAllQuests().map((q) => q.title).filter((t) => t === 'A' || t === 'B');
    expect(reihenfolge()).toEqual(['A', 'B']);
    db.reorderQuests([b, a]);
    expect(reihenfolge()).toEqual(['B', 'A']);
    // Neue Einträge landen hinten, wie in der Oberfläche angezeigt.
    db.createQuest({ title: 'C', priority: 'Kritisch' });
    expect(db.getAllQuests().at(-1).title).toBe('C');
  });

  it('liefert Szenen innerhalb eines Kapitels in der gespeicherten Reihenfolge', () => {
    const erste = Number(db.createScene({ title: 'Ankunft', act: 9, chapter: 1, sort_order: 0 }));
    const zweite = Number(db.createScene({ title: 'Verrat', act: 9, chapter: 1, sort_order: 0 }));
    const titel = () => db.getAllStoryScenes().filter((s) => s.act === 9).map((s) => s.title);
    expect(titel()).toEqual(['Ankunft', 'Verrat']);
    db.reorderScenes([zweite, erste]);
    expect(titel()).toEqual(['Verrat', 'Ankunft']);
  });

  it('nimmt mehrere Schritte zurück und stellt sie wieder her', () => {
    const id = Number(db.createNote({ title: 'v1' }));
    db.updateNote(id, { title: 'v2' });
    db.updateNote(id, { title: 'v3' });
    const titel = () => db.getAllNotes().find((n) => n.id === id)?.title;
    const [neu3, neu2, anlage] = db.listChangelog(3);

    db.undoChangelogEntry(neu3.id);
    db.undoChangelogEntry(neu2.id);
    expect(titel()).toBe('v1');
    db.undoChangelogEntry(anlage.id);
    expect(titel()).toBeUndefined();

    expect(db.redoChangelogEntry(anlage.id)).toEqual({ ok: true });
    expect(titel()).toBe('v1');
    db.redoChangelogEntry(neu2.id);
    expect(titel()).toBe('v2');
    db.redoChangelogEntry(neu3.id);
    expect(titel()).toBe('v3');
  });

  it('stellt ein rückgängig gemachtes Löschen wieder her', () => {
    const id = Number(db.createNote({ title: 'weg' }));
    db.deleteNote(id);
    const [loeschung] = db.listChangelog(1);
    db.undoChangelogEntry(loeschung.id);
    expect(db.getAllNotes().some((n) => n.id === id)).toBe(true);
    db.redoChangelogEntry(loeschung.id);
    expect(db.getAllNotes().some((n) => n.id === id)).toBe(false);
  });

  it('löscht mit einer Bestiarium-Vorlage auch ihr Porträt', () => {
    const bild = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const id = Number(db.createTemplate({ name: 'Ghul' }));
    db.setPortrait('template', id, bild);
    db.deleteTemplate(id);
    const rest = db.getBestiaryDb().prepare("SELECT COUNT(*) AS n FROM portraits WHERE entity_type = 'template' AND entity_id = ?").get(id);
    expect(rest.n).toBe(0);
  });

  it('rüstet sort_order in einer alten Datei nach', () => {
    db.closeDatabase();
    const datei = path.join(verzeichnis, 'kampagnen', 'alt', 'kampagne.db');
    fs.mkdirSync(path.dirname(datei), { recursive: true });
    const alt = new Database(datei);
    alt.exec(`CREATE TABLE factions (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      description TEXT DEFAULT '', alignment TEXT DEFAULT 'Unbekannt', goals TEXT DEFAULT '',
      secrets TEXT DEFAULT '', related_npc_ids TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now')));
      INSERT INTO factions (name) VALUES ('Zunft'), ('Bund');`);
    alt.close();
    try {
      db.initDatabase('alt');
      expect(db.getAllFactions().map((f) => f.name)).toEqual(['Bund', 'Zunft']);
      const [bund, zunft] = db.getAllFactions();
      db.reorderFactions([zunft.id, bund.id]);
      expect(db.getAllFactions().map((f) => f.name)).toEqual(['Zunft', 'Bund']);
    } finally {
      db.closeDatabase();
      db.initDatabase('integration');
    }
  });
});
