// Gegen echtes SQLite: Inhalte aus einer anderen Kampagne übernehmen und
// verwaiste Bilder aufräumen.
import { describe, it, expect, vi, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-uebernahme-'));
vi.mock('electron', () => ({ app: { getPath: () => verzeichnis } }));

const db = await import('./index.js');
const { oeffneKampagneLesend } = await import('../filemanager.js');

const BILD = 'data:image/png;base64,iVBORw0KGgo=';
const BILD2 = 'data:image/png;base64,AAAA';

afterAll(() => {
  db.closeDatabase();
  db.closeBestiary();
  fs.rmSync(verzeichnis, { recursive: true, force: true });
});

describe('Inhalte aus einer anderen Kampagne übernehmen', () => {
  it('kopiert Tabellen, Handouts mit Bild, NSCs mit Porträt und Hinweise', () => {
    db.initDatabase('quelle');
    db.createRandomTable({ name: 'Wetter', entries: ['Regen'] });
    db.createHandout({ title: 'Brief', text: 'Geheim', image_path: `bild:${db.speichereBild(BILD)}` });
    const npc = Number(db.createNpc({ name: 'Bela', skills: { Wissen: { Kräuter: 40 } }, location_id: 7 }));
    db.setPortrait('npc', npc, BILD2);
    db.createClue({ title: 'Blutspur', linked_scene_id: 3 });
    db.closeDatabase();

    db.initDatabase('ziel');
    const quelle = oeffneKampagneLesend('quelle');
    try {
      for (const typ of ['random_tables', 'handouts', 'npcs', 'clues']) {
        const liste = db.listeAusKampagne(quelle, typ);
        expect(liste).toHaveLength(1);
        expect(db.kopiereAusKampagne(quelle, typ, liste.map((e) => e.id))).toBe(1);
      }
      expect(() => db.listeAusKampagne(quelle, 'characters')).toThrow();
    } finally {
      quelle.close();
    }

    expect(db.getAllRandomTables()[0].entries).toEqual(['Regen']);
    const handout = db.getAllHandouts()[0];
    expect(db.holeBild(Number(handout.image_path.slice(5)))).toBe(BILD);
    const bela = db.getAllNpcs()[0];
    expect(bela).toMatchObject({ name: 'Bela', location_id: null, skills: { Wissen: { Kräuter: 40 } } });
    expect(db.getPortrait('npc', bela.id)).toBe(BILD2);
    expect(db.getAllClues()[0]).toMatchObject({ title: 'Blutspur', linked_scene_id: null });
  });
});

describe('Übernahme aus einer älteren Kampagne', () => {
  it('kopiert NSCs, auch wenn die Quelle noch eine inzwischen entfernte Spalte hat', () => {
    db.initDatabase('alt-quelle');
    db.createNpc({ name: 'Greta' });
    // Stand vor der Migration: die Quelle wurde seit dem Update nie geöffnet.
    db.getDb().exec("ALTER TABLE npcs ADD COLUMN portrait_path TEXT DEFAULT ''");
    db.getDb().exec("UPDATE npcs SET portrait_path = '/alt/greta.png'");
    db.closeDatabase();

    db.initDatabase('alt-ziel');
    const quelle = oeffneKampagneLesend('alt-quelle');
    try {
      const liste = db.listeAusKampagne(quelle, 'npcs');
      expect(db.kopiereAusKampagne(quelle, 'npcs', liste.map((e) => e.id))).toBe(1);
    } finally {
      quelle.close();
    }
    expect(db.getAllNpcs().map((n) => n.name)).toEqual(['Greta']);
  });
});

describe('Kampagne aufräumen', () => {
  it('entfernt nur Bilder, auf die nichts mehr zeigt — auch kein Rückgängig', () => {
    const alt = db.speichereBild(BILD);
    const id = Number(db.createHandout({ title: 'Karte', image_path: `bild:${alt}` }));
    db.updateHandout(id, { image_path: `bild:${db.speichereBild(BILD2)}` });
    const waise = db.speichereBild(BILD2);

    const vorher = db.bildStatistik();
    expect(vorher.verwaist).toBe(1);
    expect(db.entferneVerwaisteBilder()).toEqual({ entfernt: 1 });
    expect(db.holeBild(waise)).toBeNull();
    // Das ersetzte Bild steht noch im Änderungsprotokoll.
    expect(db.holeBild(alt)).toBe(BILD);
    expect(db.bildStatistik().verwaist).toBe(0);
  });
});
