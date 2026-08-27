// @ts-check
import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';

vi.mock('electron', () => ({
  app: { getPath: () => path.join(os.tmpdir(), 'schirmwerk-test-' + Date.now()) },
}));

const { parseJsonFields, stringifyJsonFields, assertTable } = await import('./_core.js');

describe('parseJsonFields', () => {
  it('gibt die Row unverändert zurück ohne jsonFields', () => {
    const row = { id: 1, name: 'Test' };
    expect(parseJsonFields(row)).toEqual(row);
  });

  it('parst JSON-Strings', () => {
    const row = { id: 1, skills: '{"Wissen": {"Lesen": 50}}' };
    const result = parseJsonFields(row, ['skills']);
    expect(result.skills).toEqual({ Wissen: { Lesen: 50 } });
  });

  it('liefert [] für ungültiges JSON in Array-Feldern (Wert startet mit [)', () => {
    const row = { id: 1, inventory: '[kein json' };
    const result = parseJsonFields(row, ['inventory']);
    expect(result.inventory).toEqual([]);
  });

  it('liefert {} für ungültiges JSON in Object-Feldern (Wert startet nicht mit [)', () => {
    const row = { id: 1, skills: 'kein json' };
    const result = parseJsonFields(row, ['skills']);
    expect(result.skills).toEqual({});
  });

  it('behandelt null/undefined Felder als null', () => {
    const row = { id: 1, skills: null };
    expect(parseJsonFields(row, ['skills']).skills).toBe(null);
  });
});

describe('stringifyJsonFields', () => {
  it('serialisiert Arrays zu JSON-Strings', () => {
    const result = stringifyJsonFields({ items: ['a', 'b'] }, ['items']);
    expect(result.items).toBe('["a","b"]');
  });

  it('lässt bereits serialisierte Strings unverändert', () => {
    const result = stringifyJsonFields({ items: '["a"]' }, ['items']);
    expect(result.items).toBe('["a"]');
  });

  it('lässt Felder ohne Eintrag im jsonFields-Array unberührt', () => {
    const result = stringifyJsonFields({ name: 'Test', count: 42 }, ['items']);
    expect(result).toEqual({ name: 'Test', count: 42 });
  });
});

describe('assertTable', () => {
  it('akzeptiert erlaubte Tabellen', () => {
    expect(() => assertTable('characters')).not.toThrow();
    expect(() => assertTable('npcs')).not.toThrow();
    expect(() => assertTable('factions')).not.toThrow();
  });

  it('lehnt unbekannte Tabellen ab', () => {
    expect(() => assertTable('users')).toThrow(/Unbekannte Tabelle/);
    expect(() => assertTable('; DROP TABLE')).toThrow();
    expect(() => assertTable('')).toThrow();
  });
});
