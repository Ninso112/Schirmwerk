import { describe, it, expect, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ calls: [] }));
vi.mock('./_core.js', () => ({
  dbGetAll: (...a) => { mocks.calls.push(['getAll', ...a]); return []; },
  dbGetById: (...a) => { mocks.calls.push(['getById', ...a]); return null; },
  dbInsert: (...a) => { mocks.calls.push(['insert', ...a]); return 1; },
  dbUpdate: (...a) => { mocks.calls.push(['update', ...a]); return 1; },
  dbDelete: (...a) => { mocks.calls.push(['delete', ...a]); },
}));

const { getAllItems, createItem, deleteItem } = await import('./items.js');

describe('items', () => {
  it('sortiert seltenste zuerst, dann nach Name', () => {
    mocks.calls = [];
    getAllItems();
    const [, table, , , options] = mocks.calls[0];
    expect(table).toBe('items');
    expect(options).toMatchObject({ orderBy: 'rarity', orderDir: 'DESC', orderBy2: 'name' });
  });

  it('schreibt Änderungen unter dem Typ "item" ins Changelog', () => {
    mocks.calls = [];
    createItem({ name: 'Laterne' });
    deleteItem(7);
    expect(mocks.calls[0].at(-1)).toBe('item');
    expect(mocks.calls[1].at(-1)).toBe('item');
  });
});

describe('items – Verdrahtung', () => {
  it('ist als Tabelle freigegeben und semantisch sortierbar', async () => {
    const { readFileSync } = await import('node:fs');
    const core = readFileSync('src/main/database/_core.js', 'utf8');
    expect(core).toContain("'factions', 'items'");
    expect(core).toMatch(/items: \{\s*rarity: `CASE rarity/);
    expect(core).toContain('CREATE TABLE IF NOT EXISTS items');
    // Volltextsuche muss die neue Tabelle mit indizieren
    expect(core).toContain("name: 'items_fts'");
  });

  it('kann per Undo rückgängig gemacht werden', async () => {
    const { getTableForEntity } = await import('./changelog.js');
    expect(getTableForEntity('item')).toBe('items');
  });

  it('ist über IPC und für die KI lesbar', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/main/main.js', 'utf8')).toContain("ipcMain.handle('items:getAll'");
    expect(readFileSync('src/shared/tools.js', 'utf8')).toContain("name: 'read_all_items'");
  });
});
