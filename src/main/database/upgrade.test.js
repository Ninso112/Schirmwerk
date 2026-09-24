// @ts-check
// Eine Kampagne im Stand vor den Erweiterungen (Karten, KI-Verläufe,
// Fristen, Chronik, Handouts …) wird mit dem echten initDatabase
// geöffnet. Die übrigen Tests arbeiten nur mit frischen Dateien — deine
// vorhandenen Kampagnen gehen aber genau diesen Weg.
import { describe, it, expect, vi, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import Database from 'better-sqlite3';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';

const datenDir = mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-upgrade-'));
vi.mock('electron', () => ({ app: { getPath: () => datenDir } }));

const db = await import('./index.js');

afterAll(() => {
  db.closeDatabase();
  db.closeBestiary();
  rmSync(datenDir, { recursive: true, force: true });
});

/** Tabellen so, wie sie vorher aussahen — ohne die später ergänzten Spalten. */
function alteKampagne() {
  const ordner = path.join(datenDir, 'kampagnen', 'Alt');
  mkdirSync(ordner, { recursive: true });
  const alt = new Database(path.join(ordner, 'kampagne.db'));
  alt.exec(`
    CREATE TABLE locations (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, description TEXT DEFAULT '',
      atmosphere TEXT DEFAULT '', type TEXT DEFAULT 'Ort', map_image_path TEXT DEFAULT '',
      marker_x REAL, marker_y REAL, secrets TEXT DEFAULT '', linked_npc_ids TEXT DEFAULT '[]',
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE quests (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT DEFAULT '',
      status TEXT DEFAULT 'Aktiv', reward TEXT DEFAULT '', priority TEXT DEFAULT 'Normal',
      sort_order INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now')), updated_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, content TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now'))
    );
    CREATE TABLE campaign_meta (key TEXT PRIMARY KEY, value TEXT DEFAULT '', updated_at TEXT DEFAULT (datetime('now')));
    CREATE TABLE changelog (
      id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp TEXT DEFAULT (datetime('now')), entity_type TEXT,
      entity_id INTEGER, action TEXT, old_value TEXT, new_value TEXT, source TEXT DEFAULT 'manual'
    );
  `);
  alt.prepare("INSERT INTO locations (name, marker_x, marker_y) VALUES ('Kaimauer', 0.2, 0.3), ('Ohne Marker', NULL, NULL)").run();
  alt.prepare("INSERT INTO quests (title) VALUES ('Den Brief entschlüsseln')").run();
  alt.prepare("INSERT INTO chat_messages (role, content) VALUES ('user', 'Alte Frage'), ('assistant', 'Alte Antwort')").run();
  alt.prepare("INSERT INTO campaign_meta (key, value) VALUES ('mapImagePath', '/karten/hafen.png'), ('mapFog', '{\"enabled\":true,\"ops\":[[0.5,0.5,0.1,1]]}')").run();
  alt.close();
}

describe('Upgrade einer bestehenden Kampagne', () => {
  it('öffnet die alte Datei und bringt alle Neuerungen mit', () => {
    alteKampagne();
    db.initDatabase('Alt');

    // Einzelkarte samt Nebel und Marker übernommen, für die Spieler freigegeben.
    const [karte] = db.listMaps();
    expect(karte).toMatchObject({ name: 'Karte', image_path: '/karten/hafen.png' });
    expect(JSON.parse(karte.fog).enabled).toBe(true);
    const orte = db.getAllLocations();
    expect(orte.find((o) => o.name === 'Kaimauer').map_id).toBe(karte.id);
    expect(orte.find((o) => o.name === 'Ohne Marker').map_id).toBeNull();
    expect(db.getMeta('activeMapId')).toBe(String(karte.id));

    // Einträge, die älter sind als die Volltextsuche, werden gefunden und
    // lassen sich bearbeiten. Vorher blieb ihr Index leer, und das erste
    // UPDATE scheiterte mit "database disk image is malformed".
    expect(db.globalSearch('Kaimauer').map((t) => t.title)).toContain('Kaimauer');
    const kai = orte.find((o) => o.name === 'Kaimauer');
    db.updateLocation(kai.id, { description: 'Salzverkrustet' });
    expect(db.globalSearch('Salzverkrustet').map((t) => t.title)).toContain('Kaimauer');

    // Der alte Chat gehört zum Spielabend; neue Antworten tragen ihre ID.
    expect(db.listChatMessages('spiel').map((m) => m.content)).toEqual(['Alte Frage', 'Alte Antwort']);
    expect(db.listChatMessages('vorbereitung')).toEqual([]);
    db.appendChatMessage('assistant', 'Neu', 'vorbereitung', 'r1');
    expect(db.listChatMessages('vorbereitung')[0].request_id).toBe('r1');

    // Quests bekommen eine Frist, und die neuen Tabellen sind da.
    const [quest] = db.getAllQuests();
    db.updateQuest(quest.id, { deadline_minutes: 600 });
    expect(db.getAllQuests()[0].deadline_minutes).toBe(600);
    db.createChronicleEntry({ text: 'Upgrade überstanden', world_minutes: 1 });
    db.createHandout({ title: 'Brief' });
    db.createRandomTable({ name: 'Wetter', entries: ['Regen'] });
    expect(db.getAllChronicle()).toHaveLength(1);
    expect(db.getAllHandouts()).toHaveLength(1);

    // KI-Änderungen lassen sich auch in der alten Datei zurücknehmen.
    db.mitQuelle('ki:r1', () => db.createNpc({ name: 'Von der KI' }));
    expect(db.undoQuelle('ki:r1').anzahl).toBe(1);
  });

  it('übersteht einen zweiten Start ohne Doppel', () => {
    db.closeDatabase();
    db.initDatabase('Alt');
    expect(db.listMaps()).toHaveLength(1);
    expect(db.listChatMessages('spiel')).toHaveLength(2);
  });
});

describe('Kaputte Kampagnendatei', () => {
  it('lässt die offene Kampagne offen, wenn die neue sich nicht öffnen lässt', () => {
    db.initDatabase('Alt');
    const ordner = path.join(datenDir, 'kampagnen', 'Kaputt');
    mkdirSync(ordner, { recursive: true });
    writeFileSync(path.join(ordner, 'kampagne.db'), 'Das ist keine Datenbank.');

    // Vorher: die alte Verbindung war schon zu, die neue kaputt — jede
    // weitere Aktion scheiterte, angezeigt wurde aber noch "Alt".
    expect(() => db.initDatabase('Kaputt')).toThrow(/Kaputt/);
    expect(db.getActiveCampaign()).toBe('Alt');
    expect(db.getAllQuests().map((q) => q.title)).toContain('Den Brief entschlüsseln');
  });
});
