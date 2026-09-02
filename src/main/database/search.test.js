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
    // Da getDb() eine Exception wirft, fängt der Code sie ab.
    expect(globalSearch('')).toEqual([]);
    expect(globalSearch('a')).toEqual([]);
  });

  it('liefert leere Liste ohne initialisierte DB', () => {
    // getDb() wirft, der try/catch in der Schleife fängt das pro Tabelle.
    expect(globalSearch('test')).toEqual([]);
  });

  it('akzeptiert undefined und null als Query', () => {
    expect(globalSearch(undefined)).toEqual([]);
    expect(globalSearch(null)).toEqual([]);
  });
});

describe('globalSearch - Abdeckung der Tabellen', () => {
  it('durchsucht jede Tabelle mit FTS-Index', async () => {
    // items_fts wurde mit dem Gegenstands-Tab angelegt und von Triggern
    // gefüllt — search.js kannte die Tabelle aber nicht. Gegenstände
    // waren damit über die Volltextsuche nicht auffindbar.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/main/database/search.js', 'utf8');
    const core = readFileSync('src/main/database/_core.js', 'utf8');

    const ftsTabellen = [...core.matchAll(/name: '(\w+)_fts'/g)].map((m) => m[1]);
    expect(ftsTabellen.length).toBeGreaterThan(5);

    const ftsMap = src.slice(src.indexOf('const FTS_TABLE_MAP'), src.indexOf('const SEARCH_LABEL'));
    const fehlend = ftsTabellen.filter((t) => !ftsMap.includes(`${t}: '${t}_fts'`));
    expect(fehlend, `FTS-Index ohne Suchanbindung: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('gibt jeder durchsuchten Tabelle Spalten und ein Label', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/main/database/search.js', 'utf8');
    const spalten = src.slice(src.indexOf('const SEARCHABLE_COLUMNS'), src.indexOf('const FTS_TABLE_MAP'));
    const labels = src.slice(src.indexOf('const SEARCH_LABEL'), src.indexOf('function escapeFtsQuery'));

    const tabellen = [...spalten.matchAll(/^ {2}(\w+):/gm)].map((m) => m[1]);
    expect(tabellen).toContain('items');
    const ohneLabel = tabellen.filter((t) => !new RegExp(`^ {2}${t}:`, 'm').test(labels));
    expect(ohneLabel, `ohne Anzeige-Label: ${ohneLabel.join(', ')}`).toEqual([]);
  });
});
