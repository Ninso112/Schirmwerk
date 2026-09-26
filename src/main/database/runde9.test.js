// Gegen echtes SQLite: Ruhmeshalle, NSC-Beziehungen, Schlagworte an
// Gegenständen und die Gegenstands-Bibliothek.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-runde9-'));
vi.mock('electron', () => ({ app: { getPath: () => verzeichnis } }));

const db = await import('./index.js');
const BILD = `data:image/png;base64,${'A'.repeat(40)}`;

beforeAll(() => { db.initDatabase('runde9'); });
afterAll(() => {
  db.closeDatabase();
  db.closeBestiary();
  fs.rmSync(verzeichnis, { recursive: true, force: true });
});

describe('Ruhmeshalle', () => {
  it('verabschiedet einen Charakter samt Porträt und holt ihn zurück', () => {
    const id = Number(db.createCharacter({ name: 'Alrik', skills: { Handeln: { Klettern: 40 } }, ziele: [{ text: 'Rache' }] }));
    db.setPortrait('character', id, BILD);
    const hallId = db.verabschiede(id, { art: 'tot', letzte_worte: 'Sagt meiner Mutter …', taten: 'Hielt die Brücke', datum: 'Tag 12' });

    expect(db.getAllCharacters().some((c) => c.id === id)).toBe(false);
    const [eintrag] = db.getAllRuhmeshalle();
    expect(eintrag).toMatchObject({ id: hallId, name: 'Alrik', art: 'tot', letzte_worte: 'Sagt meiner Mutter …', taten: 'Hielt die Brücke' });
    expect(db.getPortrait('hall', hallId)).toBe(BILD);
    expect(db.getPortrait('character', id)).toBeNull();

    db.updateRuhmeshalle(hallId, { art: 'quatsch', taten: 'Hielt die Brücke allein' });
    expect(db.getAllRuhmeshalle()[0]).toMatchObject({ art: 'tot', taten: 'Hielt die Brücke allein' });

    const zurueck = db.holeZurueck(hallId);
    // Alte ID zurück, damit Beziehungen und Pinnwand wieder stimmen.
    expect(zurueck).toBe(id);
    const figur = db.getAllCharacters().find((c) => c.id === zurueck);
    expect(figur).toMatchObject({ name: 'Alrik', skills: { Handeln: { Klettern: 40 } } });
    expect(figur.ziele).toEqual([{ text: 'Rache' }]);
    expect(db.getPortrait('character', zurueck)).toBe(BILD);
    expect(db.getAllRuhmeshalle()).toEqual([]);
  });

  it('läuft am Änderungsprotokoll vorbei, damit Strg+Z nichts verliert', () => {
    const id = Number(db.createCharacter({ name: 'Brom' }));
    const vorher = db.listChangelog(1000).length;
    const hallId = db.verabschiede(id, {});
    db.holeZurueck(hallId);
    expect(db.listChangelog(1000).length).toBe(vorher);
    // Das jüngste Undo trifft also wieder das Anlegen — nicht die Rückkehr.
    expect(db.listChangelog(1)[0]).toMatchObject({ entity_type: 'character', action: 'create', entity_id: id });
  });

  it('verweigert Unbekanntes', () => {
    expect(() => db.verabschiede(99999, {})).toThrow('nicht gefunden');
  });
});

describe('NSC-Beziehungen', () => {
  it('speichert Beziehungen als Liste', () => {
    const a = Number(db.createNpc({ name: 'Bela' }));
    const b = Number(db.createNpc({ name: 'Hafenmeister', relationships: [{ typ: 'npc', id: a, text: 'schuldet ihr Geld' }] }));
    expect(db.getAllNpcs().find((n) => n.id === b).relationships).toEqual([{ typ: 'npc', id: a, text: 'schuldet ihr Geld' }]);
  });
});

describe('Gegenstände mit Schlagworten und Bibliothek', () => {
  it('normalisiert Schlagworte im Kampagnen-Katalog', () => {
    const id = Number(db.createItem({ name: 'Muskete', tags: 'Schusswaffe, Fernkampf, schusswaffe' }));
    expect(db.getAllItems().find((i) => i.id === id).tags).toBe(',fernkampf,schusswaffe,');
  });

  it('filtert die Bibliothek nach dem Gegenstands-Filter der Kampagne', () => {
    db.createItemVorlage({ name: 'Langschwert', category: 'Waffe', tags: ['nahkampf', 'fantasy'] });
    const pistole = db.createItemVorlage({ name: 'Pistole', tags: 'Schusswaffe, Modern' });
    expect(db.listItemVorlagen().map((v) => v.name)).toEqual(['Langschwert', 'Pistole']);
    expect(db.listItemVorlagen({ filter: { ausgeschlossen: ['schusswaffe'] } }).map((v) => v.name)).toEqual(['Langschwert']);
    expect(db.listItemVorlagen({ suche: 'modern' }).map((v) => v.name)).toEqual(['Pistole']);
    db.updateItemVorlage(pistole, { effect: '2W10 Schaden' });
    expect(db.listItemVorlagen({ suche: 'pistole' })[0].effect).toBe('2W10 Schaden');
    expect(() => db.createItemVorlage({ name: ' ' })).toThrow('Namen');
    db.deleteItemVorlage(pistole);
    expect(db.listItemVorlagen().map((v) => v.name)).toEqual(['Langschwert']);
    // % und _ sind Text, keine Platzhalter.
    db.createItemVorlage({ name: 'Rabatt 50% Trank' });
    expect(db.listItemVorlagen({ suche: '50%' }).map((v) => v.name)).toEqual(['Rabatt 50% Trank']);
    expect(db.listItemVorlagen({ suche: '_' })).toEqual([]);
  });
});

describe('Kampagnen-Vorlagen', () => {
  it('füllt Tabellen, Gegenstands-Filter und Kalender', () => {
    db.initDatabase('vorlage-fantasy');
    expect(db.spieleVorlageEin('fantasy')).toBe(true);
    expect(db.getAllRandomTables().map((r) => r.name)).toContain('Tavernennamen');
    expect(JSON.parse(db.getMeta('itemFilter')).ausgeschlossen).toContain('schusswaffe');
    expect(JSON.parse(db.getMeta('worldCalendar')).enabled).toBe(true);
    expect(db.spieleVorlageEin('constructor')).toBe(false);
    db.initDatabase('runde9');
  });
});
