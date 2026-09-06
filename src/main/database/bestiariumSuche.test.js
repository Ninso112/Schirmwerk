// @ts-check
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';

// Gegen eine ECHTE SQLite-Datei, nicht gegen abgefangene SQL-Strings.
// Das ging vorher nicht: better-sqlite3 war bis v12 gegen Electrons ABI
// gebaut und liess sich im Test-Runner nicht laden. Seit v13 sind es
// N-API-Prebuilds, die auch unter blankem Node tragen.
const datenDir = mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-suche-'));

vi.mock('electron', () => ({
  app: { getPath: () => datenDir },
}));

const { getBestiaryDb, closeBestiary, createTemplate } = await import('./bestiary.js');
const { globalSearch } = await import('./search.js');

beforeAll(() => {
  getBestiaryDb();
  createTemplate({
    name: 'Ork-Späher', setting: 'Fantasy', species: 'Ork', hp: 18,
    combat_role: 'Späher', environment: 'Wald', occurrence: 'Kleine Gruppe',
    tags: 'leise', difficulty: 'Mittel',
    description: 'Leise für seine Grösse, riecht nach nassem Fell.',
    specials: 'Wittert Blut auf zwanzig Schritt.',
  });
  createTemplate({
    name: 'Ghul', setting: 'Endzeit', species: 'Untot', hp: 22,
    combat_role: 'Bestie', environment: 'Ruinen', occurrence: 'Horde',
    tags: 'untot,laut', difficulty: 'Mittel',
    description: 'Kommt selten allein.', specials: '',
  });
});

afterAll(() => {
  closeBestiary();
  rmSync(datenDir, { recursive: true, force: true });
});

describe('Bestiarium in der Volltextsuche', () => {
  it('findet eine Vorlage über ihren Namen', () => {
    // Der eigentliche Fund: die Suche kannte nur die Kampagnen-Datenbank.
    // Vorlagen lagen in bestiarium.db und waren über Strg+F unauffindbar.
    const treffer = globalSearch('Ork');
    const vorlagen = treffer.filter((r) => r.type === 'enemy_templates');
    expect(vorlagen).toHaveLength(1);
    expect(vorlagen[0].title).toBe('Ork-Späher');
    expect(vorlagen[0].typeLabel).toBe('Bestiarium');
  });

  it('findet auch über Beschreibung, Besonderheiten und Art', () => {
    expect(globalSearch('nassem Fell').map((r) => r.title)).toContain('Ork-Späher');
    expect(globalSearch('zwanzig Schritt').map((r) => r.title)).toContain('Ork-Späher');
    expect(globalSearch('Untot').map((r) => r.title)).toContain('Ghul');
  });

  it('liefert einen Textausschnitt zur Fundstelle', () => {
    const [treffer] = globalSearch('nassem Fell').filter((r) => r.type === 'enemy_templates');
    expect(treffer.snippet).toContain('nassem Fell');
  });

  it('gewichtet einen Namenstreffer höher als einen im Fliesstext', () => {
    // "Ghul" steht im Namen der einen Vorlage; computeOccurrences zählt
    // Namenstreffer dreifach.
    const [treffer] = globalSearch('Ghul').filter((r) => r.type === 'enemy_templates');
    expect(treffer.score).toBeGreaterThanOrEqual(3);
  });

  it('sucht auch ohne offene Kampagne', () => {
    // Das Bestiarium gilt kampagnenuebergreifend. Vorher brach
    // globalSearch ab, sobald getDb() warf — hier ist nie eine Kampagne
    // geoeffnet worden, die Vorlagen muessen trotzdem kommen.
    const treffer = globalSearch('Ghul');
    expect(treffer.length).toBeGreaterThan(0);
    expect(treffer.every((r) => r.type === 'enemy_templates')).toBe(true);
  });

  it('haelt sich weiterhin an die Mindestlaenge', () => {
    expect(globalSearch('O')).toEqual([]);
    expect(globalSearch('')).toEqual([]);
  });

  it('verschluckt sich nicht an SQL-Sonderzeichen', () => {
    // Der Query landet als Parameter im LIKE, nicht im SQL-Text.
    expect(() => globalSearch("'; DROP TABLE enemy_templates; --")).not.toThrow();
    expect(globalSearch('Ork')).toHaveLength(1);
  });
});
