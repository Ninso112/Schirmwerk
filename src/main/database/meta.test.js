import { describe, it, expect, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ store: new Map(), run: [], get: [] }));

vi.mock('./_core.js', () => ({
  getDb: () => ({
    prepare: (sql) => ({
      get: (key) => { mocks.get.push([sql, key]); return mocks.store.has(key) ? { value: mocks.store.get(key) } : undefined; },
      run: (key, value) => { mocks.run.push([sql, key, value]); mocks.store.set(key, value); },
    }),
  }),
}));

const { getMeta, setMeta, META_KEYS } = await import('./meta.js');

describe('campaign_meta', () => {
  it('speichert und liest einen erlaubten Schlüssel', () => {
    setMeta('mapImagePath', '/home/ninso/karten/ravenna.png');
    expect(getMeta('mapImagePath')).toBe('/home/ninso/karten/ravenna.png');
  });

  it('liefert null für einen nie gesetzten Schlüssel', () => {
    mocks.store.clear();
    expect(getMeta('mapImagePath')).toBeNull();
  });

  it('normalisiert null auf einen leeren String statt ihn zu binden', () => {
    // better-sqlite3 wirft bei undefined; null würde die Spalte leeren,
    // ohne dass der Renderer das erwartet.
    expect(setMeta('mapImagePath', null)).toBe('');
  });

  it('weist unbekannte Schlüssel ab', () => {
    // Der Schlüssel kommt aus dem Renderer. Ohne Whitelist wäre die
    // Tabelle eine offene Ablage für beliebige Daten.
    expect(() => setMeta('beliebig', 'x')).toThrow(/Unbekannter Meta-Schlüssel/);
    expect(getMeta('beliebig')).toBeNull();
  });

  it('lässt sich nicht über den Objekt-Prototyp austricksen', () => {
    expect(META_KEYS.has('constructor')).toBe(false);
    expect(getMeta('constructor')).toBeNull();
  });
});

describe('campaign_meta – Verdrahtung', () => {
  it('legt die Tabelle im Schema an', async () => {
    const { readFileSync } = await import('node:fs');
    const core = readFileSync('src/main/database/_core.js', 'utf8');
    expect(core).toContain('CREATE TABLE IF NOT EXISTS campaign_meta');
  });

  it('wird über den Datenbank-Index exportiert', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/main/database/index.js', 'utf8')).toContain("from './meta.js'");
  });
});
