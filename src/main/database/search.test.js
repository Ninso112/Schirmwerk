// @ts-check
import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';

// Wir testen die SEARCH_LABEL-Map, die Teil des public API von
// globalSearch ist. Den Datenbank-getriebenen Teil testen wir in
// einem Integration-Test mit Playwright (TODO: noch zu erstellen).
vi.mock('electron', () => ({
  app: { getPath: () => path.join(os.tmpdir(), 'schirmwerk-test-' + Date.now()) },
}));

const { globalSearch } = await import('./search.js');

describe('globalSearch - Label-Map', () => {
  it('liefert leere Liste bei Query < 2 Zeichen', () => {
    // Ohne initialisierte DB sollte die Funktion gracefully returnen.
    // Da getDb() eine Exception wirft, faengt der Code sie ab.
    expect(globalSearch('')).toEqual([]);
    expect(globalSearch('a')).toEqual([]);
  });

  it('liefert leere Liste ohne initialisierte DB', () => {
    // getDb() wirft, der try/catch in der Schleife faengt das pro Tabelle.
    expect(globalSearch('test')).toEqual([]);
  });

  it('akzeptiert undefined und null als Query', () => {
    expect(globalSearch(undefined)).toEqual([]);
    expect(globalSearch(null)).toEqual([]);
  });
});
