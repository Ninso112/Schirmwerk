import { describe, it, expect, vi, beforeEach, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import { rmSync } from 'node:fs';

const TEST_ROOT = path.join(os.tmpdir(), 'schirmwerk-bestiary-test');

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
  app: { getPath: () => TEST_ROOT },
}));

// getBestiaryDb() legt das Verzeichnis mit einem echten mkdirSync an —
// auch wenn better-sqlite3 hier gemockt ist. Ohne das Aufraeumen blieb
// es nach dem Testlauf liegen.
afterAll(() => {
  rmSync(TEST_ROOT, { recursive: true, force: true });
});

const {
  listTemplates, listSettings, listSpecies, createTemplate, updateTemplate, getBestiaryPath,
  normalisiereTags, tagsAlsListe,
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

  it('lässt alle Merkmale gleichzeitig greifen', () => {
    listTemplates({
      setting: 'Endzeit', species: 'Mutant', combatRole: 'Anführer',
      environment: 'Ödland', occurrence: 'Rudel', tag: 'fliegt',
      difficulty: 'Schwer', suche: 'Klaue',
    });
    expect(mocks.letztes.werte).toEqual([
      'Endzeit', 'Mutant', 'Anführer', 'Ödland', 'Rudel',
      '%,fliegt,%', 'Schwer',
      // Die Suche läuft über Name, Beschreibung, Besonderheiten und Tags.
      '%Klaue%', '%Klaue%', '%Klaue%', '%Klaue%',
    ]);
  });

  it('sucht ein Schlagwort mit umschliessenden Kommas', () => {
    // Sonst fände der Filter "fliegt" auch "entfliegt".
    listTemplates({ tag: 'Fliegt' });
    expect(mocks.letztes.werte).toEqual(['%,fliegt,%']);
    expect(wo()).toContain('tags LIKE ?');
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

  it('ignoriert die neuen Merkmale, solange sie auf "Alle" stehen', () => {
    listTemplates({ combatRole: 'Alle', environment: 'Alle', occurrence: 'Alle', tag: 'Alle' });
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

  it('normalisiert Schlagworte in eine durchsuchbare Form', () => {
    createTemplate({ name: 'Ork', tags: 'Fliegt, UNTOT ,  fliegt , ' });
    // Kleingeschrieben, doppelte weg, sortiert, in Kommas eingefasst.
    expect(mocks.letztes.werte[0].tags).toBe(',fliegt,untot,');
  });

  it('lässt das Tag-Feld leer, wenn nichts drinsteht', () => {
    createTemplate({ name: 'Ork', tags: '  ,  , ' });
    expect(mocks.letztes.werte[0].tags).toBe('');
  });

  it('füllt auch die neuen Merkmale mit Standardwerten', () => {
    createTemplate({ name: 'Etwas' });
    const w = mocks.letztes.werte[0];
    expect(w.combat_role).toBe('Unbestimmt');
    expect(w.environment).toBe('Überall');
    expect(w.occurrence).toBe('Einzelgänger');
    expect(w.tags).toBe('');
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

describe('Schlagworte', () => {
  it('fasst sie in Kommas ein, damit ganze Worte gefunden werden', () => {
    // ",fliegt," passt nicht auf ",entfliegt," — genau das ist der Zweck.
    expect(normalisiereTags('fliegt')).toBe(',fliegt,');
    expect(normalisiereTags('entfliegt')).toBe(',entfliegt,');
    expect(normalisiereTags('entfliegt').includes(',fliegt,')).toBe(false);
  });

  it('nimmt auch ein Array entgegen', () => {
    expect(normalisiereTags(['Untot', 'fliegt'])).toBe(',fliegt,untot,');
  });

  it('liest die Ablageform wieder als Liste', () => {
    expect(tagsAlsListe(',fliegt,untot,')).toEqual(['fliegt', 'untot']);
    expect(tagsAlsListe('')).toEqual([]);
    expect(tagsAlsListe(null)).toEqual([]);
  });
});

describe('Bestiarium – Migration bestehender Dateien', () => {
  it('legt keinen Index auf nachgerüstete Spalten im Tabellen-Schema an', async () => {
    // Beide liefen zuerst im selben exec(). Auf einer älteren Datei warf
    // CREATE INDEX ... (combat_role) mit "no such column", bevor die
    // Nachrüstung die Spalte überhaupt anlegen konnte — das Bestiarium
    // liess sich dann gar nicht mehr öffnen.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/main/database/bestiary.js', 'utf8');
    // Nur den Template-String selbst betrachten, nicht den Kommentar
    // darunter — der erklärt ja genau diesen Fehler.
    const beginn = src.indexOf('const SCHEMA = `');
    const schema = src.slice(beginn, src.indexOf('`;', beginn));
    expect(schema).toContain('CREATE TABLE IF NOT EXISTS enemy_templates');
    expect(schema).not.toContain('CREATE INDEX');

    const nachgeruestet = [...src.matchAll(/^ {2}\['(\w+)',/gm)].map((m) => m[1]);
    expect(nachgeruestet).toContain('combat_role');
    expect(nachgeruestet.length).toBeGreaterThan(3);
  });

  it('rüstet die Spalten vor dem Anlegen der Indizes nach', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/main/database/bestiary.js', 'utf8');
    const oeffnen = src.slice(src.indexOf('export function getBestiaryDb'), src.indexOf('export function closeBestiary'));
    expect(oeffnen.indexOf('spaltenNachruesten')).toBeLessThan(oeffnen.indexOf('exec(INDIZES)'));
    expect(oeffnen.indexOf('exec(SCHEMA)')).toBeLessThan(oeffnen.indexOf('spaltenNachruesten'));
  });
});
