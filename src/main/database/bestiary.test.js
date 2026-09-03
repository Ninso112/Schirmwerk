import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';
import os from 'node:os';

const mocks = vi.hoisted(() => ({ letztes: null, rows: [] }));

// Kein echtes better-sqlite3: das Modul ist gegen Electrons Node-ABI
// gebaut und laesst sich im Test-Runner nicht laden. Wir fangen das
// erzeugte SQL samt Parametern ab — genau dort sitzt die Filterlogik.
vi.mock('better-sqlite3', () => ({
  default: class {
    pragma() {}
    exec() {}
    prepare(sql) {
      return {
        all: (...werte) => { mocks.letztes = { sql, werte }; return mocks.rows; },
        get: (...werte) => { mocks.letztes = { sql, werte }; return mocks.rows[0]; },
        run: (...werte) => { mocks.letztes = { sql, werte }; return { lastInsertRowid: 42 }; },
      };
    }
  },
}));

vi.mock('electron', () => ({
  app: { getPath: () => path.join(os.tmpdir(), 'schirmwerk-bestiary-test') },
}));

const {
  listTemplates, listSettings, listSpecies, createTemplate, updateTemplate, getBestiaryPath,
} = await import('./bestiary.js');

const wo = () => mocks.letztes.sql.replace(/\s+/g, ' ');

describe('Bestiarium – Filter', () => {
  beforeEach(() => { mocks.letztes = null; mocks.rows = []; });

  it('filtert ohne Angaben gar nicht', () => {
    listTemplates();
    expect(wo()).not.toContain('WHERE');
    expect(mocks.letztes.werte).toEqual([]);
  });

  it('behandelt "Alle" wie keinen Filter', () => {
    listTemplates({ setting: 'Alle', species: 'Alle', difficulty: 'Alle' });
    expect(wo()).not.toContain('WHERE');
  });

  it('lässt Setting und Gattung zugleich greifen', () => {
    // Die beiden Merkmale sind unabhängig: ein Ork kann in Fantasy wie
    // in der Endzeit vorkommen, deshalb müssen beide Filter kombinierbar
    // sein statt einander zu ersetzen.
    listTemplates({ setting: 'Fantasy', species: 'Ork' });
    expect(wo()).toContain('setting = ?');
    expect(wo()).toContain('species = ?');
    expect(wo()).toContain('AND');
    expect(mocks.letztes.werte).toEqual(['Fantasy', 'Ork']);
  });

  it('kombiniert alle drei Filter mit der Suche', () => {
    listTemplates({ setting: 'Endzeit', species: 'Mutant', difficulty: 'Schwer', suche: 'Klaue' });
    expect(mocks.letztes.werte).toEqual([
      'Endzeit', 'Mutant', 'Schwer', '%Klaue%', '%Klaue%', '%Klaue%',
    ]);
  });

  it('entschärft Platzhalter in der Suche', () => {
    // Ohne Escaping fände die Suche nach "50%" jeden Eintrag, weil %
    // in LIKE für beliebigen Text steht.
    listTemplates({ suche: '50%' });
    expect(mocks.letztes.werte[0]).toBe('%50\\%%');
    expect(wo()).toContain("ESCAPE '\\'");

    listTemplates({ suche: 'W_6' });
    expect(mocks.letztes.werte[0]).toBe('%W\\_6%');
  });

  it('ignoriert eine Suche aus reinem Leerraum', () => {
    listTemplates({ suche: '   ' });
    expect(wo()).not.toContain('WHERE');
  });

  it('sortiert nach Setting, dann Gattung, dann Name', () => {
    listTemplates();
    expect(wo()).toContain('ORDER BY setting ASC, species ASC, name ASC');
  });
});

describe('Bestiarium – Schreiben', () => {
  beforeEach(() => { mocks.letztes = null; });

  it('verlangt einen Namen', () => {
    expect(() => createTemplate({ name: '   ' })).toThrow(/Namen/);
    expect(() => updateTemplate(1, {})).toThrow(/Namen/);
  });

  it('füllt fehlende Angaben mit brauchbaren Standardwerten', () => {
    createTemplate({ name: 'Namenloses Etwas' });
    const w = mocks.letztes.werte[0];
    expect(w.setting).toBe('Allgemein');
    expect(w.species).toBe('Unbekannt');
    expect(w.difficulty).toBe('Mittel');
    expect(w.hp).toBe(10);
  });

  it('weist eine erfundene Schwierigkeit ab', () => {
    createTemplate({ name: 'Ork', difficulty: 'Weltuntergang' });
    expect(mocks.letztes.werte[0].difficulty).toBe('Mittel');
  });

  it('rettet unsinnige LP auf einen brauchbaren Wert', () => {
    createTemplate({ name: 'Ork', hp: -5 });
    expect(mocks.letztes.werte[0].hp).toBe(10);
    createTemplate({ name: 'Ork', hp: '23' });
    expect(mocks.letztes.werte[0].hp).toBe(23);
  });

  it('legt JSON-Felder als Text ab', () => {
    createTemplate({ name: 'Ork', skills: { Handeln: { Schleichen: 45 } }, attacks: [{ name: 'Bogen' }] });
    expect(mocks.letztes.werte[0].skills).toBe('{"Handeln":{"Schleichen":45}}');
    expect(mocks.letztes.werte[0].attacks).toBe('[{"name":"Bogen"}]');
  });
});

describe('Bestiarium – Ablage', () => {
  it('liegt neben den Einstellungen, nicht in einer Kampagne', () => {
    // Der ganze Punkt der Übung: Vorlagen sollen kampagnenübergreifend
    // gelten. Läge die Datei unter kampagnen/<name>/, wäre nichts gewonnen.
    const p = getBestiaryPath();
    expect(path.basename(p)).toBe('bestiarium.db');
    expect(p).not.toContain('kampagnen');
  });

  it('liefert die vergebenen Settings und Gattungen für die Filterleisten', () => {
    listSettings();
    expect(wo()).toContain('GROUP BY setting');
    listSpecies();
    expect(wo()).toContain('GROUP BY species');
  });
});
