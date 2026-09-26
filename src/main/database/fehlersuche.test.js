// Regressionstests aus dem Fehlersuch-Lauf, gegen echtes SQLite.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-fehlersuche-'));
vi.mock('electron', () => ({ app: { getPath: () => verzeichnis } }));

const db = await import('./index.js');
const { abendEntwurf } = await import('../../shared/sessionRecap.js');

beforeAll(() => { db.initDatabase('fehlersuche'); });
afterAll(() => {
  db.closeDatabase();
  db.closeBestiary();
  fs.rmSync(verzeichnis, { recursive: true, force: true });
});

describe('dbUpdate auf einen gelöschten Eintrag', () => {
  it('schreibt kein Änderungsprotokoll (Auto-Save nach dem Löschen)', () => {
    const id = Number(db.createCharacter({ name: 'Gelöscht' }));
    db.deleteCharacter(id);
    const vorher = db.listChangelog(1000).length;
    expect(db.updateCharacter(id, { name: 'Nachzügler' })).toBe(0);
    expect(db.listChangelog(1000).length).toBe(vorher);
    // Das jüngste Undo trifft weiter das Löschen, nicht eine Geister-Änderung.
    expect(db.listChangelog(1)[0]).toMatchObject({ entity_id: id, action: 'delete' });
  });
});

describe('Abend abschliessen: Sitzung speichern', () => {
  it('speichert den Entwurf samt Hilfsfeldern (vorher: "no column named ausProtokoll")', () => {
    const entwurf = abendEntwurf({ sessions: [], changelog: [], t: (k) => k, heute: '2026-09-25' });
    expect(entwurf).toHaveProperty('ausProtokoll');
    const id = Number(db.createSession({ ...entwurf, cliffhanger: 'Ein Schuss fällt.' }));
    expect(db.getAllSessions().find((s) => s.id === id)).toMatchObject({ session_number: 1, cliffhanger: 'Ein Schuss fällt.' });
  });
});

describe('Den Spielern bekannt', () => {
  it('neue NSCs, Orte und Fraktionen sind unbekannt', () => {
    const npc = Number(db.createNpc({ name: 'Neu' }));
    const ort = Number(db.createLocation({ name: 'Versteck' }));
    const fraktion = Number(db.createFaction({ name: 'Kult' }));
    expect(db.getAllNpcs().find((n) => n.id === npc).bekannt).toBe(0);
    expect(db.getAllLocations().find((l) => l.id === ort).bekannt).toBe(0);
    expect(db.getAllFactions().find((f) => f.id === fraktion).bekannt).toBe(0);
  });
});

describe('Nachrüstung "bekannt"', () => {
  it('lässt Bestehendes beim Update bekannt, damit sich die Spielerfassung nicht ändert', () => {
    db.initDatabase('alt-bekannt');
    const npc = Number(db.createNpc({ name: 'Alter NSC' }));
    // Zustand vor dem Update: die Spalte gab es noch nicht.
    db.getDb().exec('ALTER TABLE npcs DROP COLUMN bekannt');
    db.initDatabase('fehlersuche');
    db.initDatabase('alt-bekannt');
    expect(db.getAllNpcs().find((n) => n.id === npc).bekannt).toBe(1);
    // Einmalig: was danach neu kommt, ist wieder unbekannt.
    const frisch = Number(db.createNpc({ name: 'Frisch' }));
    expect(db.getAllNpcs().find((n) => n.id === frisch).bekannt).toBe(0);
    db.initDatabase('fehlersuche');
  });
});

describe('Undo einer älteren Änderung', () => {
  it('setzt nur die Felder dieser Änderung zurück, nicht spätere', () => {
    const id = Number(db.createNpc({ name: 'Wirt', description: 'alt', hp_current: 10, hp_max: 10 }));
    db.mitQuelle('ki:undo-test', () => db.updateNpc(id, { hp_current: 3 }));
    // Danach von Hand, als ganze Zeile wie aus der Oberfläche:
    const zeile = db.getAllNpcs().find((n) => n.id === id);
    db.updateNpc(id, { ...zeile, description: 'neu' });

    db.undoQuelle('ki:undo-test');
    expect(db.getAllNpcs().find((n) => n.id === id)).toMatchObject({ hp_current: 10, description: 'neu' });

    // Redo der Handänderung fasst die LP nicht wieder an.
    const hand = db.listChangelog(5).find((e) => e.entity_id === id && e.source === 'manual' && e.action === 'update');
    db.undoChangelogEntry(hand.id);
    expect(db.getAllNpcs().find((n) => n.id === id)).toMatchObject({ hp_current: 10, description: 'alt' });
    db.redoChangelogEntry(hand.id);
    expect(db.getAllNpcs().find((n) => n.id === id)).toMatchObject({ hp_current: 10, description: 'neu' });
  });
});
