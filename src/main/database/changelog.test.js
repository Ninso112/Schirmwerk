import { describe, it, expect, beforeEach, vi } from 'vitest';

// getDb wird gemockt: die Tests prüfen die Undo-Logik, nicht SQLite.
const mocks = vi.hoisted(() => ({ db: null }));
vi.mock('./_core.js', () => ({ getDb: () => mocks.db }));

const { undoChangelogEntry, getTableForEntity } = await import('./changelog.js');

/** Minimaler better-sqlite3-Ersatz, der ausgeführte Statements mitschreibt. */
function makeDb({ entry, columns }) {
  const executed = [];
  return {
    executed,
    prepare(sql) {
      return {
        get: () => {
          if (sql.startsWith('SELECT * FROM changelog')) return entry;
          return undefined;
        },
        all: () => {
          if (sql.startsWith('PRAGMA table_info')) return columns.map((name) => ({ name }));
          return [];
        },
        run: (...args) => {
          executed.push({ sql, args });
          return { changes: 1 };
        },
      };
    },
  };
}

describe('getTableForEntity', () => {
  it('bildet scene auf story_scenes ab, nicht auf scenes', () => {
    expect(getTableForEntity('scene')).toBe('story_scenes');
  });

  it('kennt alle geschriebenen entity_types', () => {
    for (const t of ['character', 'npc', 'scene', 'plot_hook', 'location', 'session', 'note', 'quest', 'faction']) {
      expect(getTableForEntity(t)).toBeTruthy();
    }
  });

  it('lehnt unbekannte Typen ab, statt einen Tabellennamen zu raten', () => {
    expect(getTableForEntity('robert"; DROP TABLE npcs; --')).toBeNull();
    expect(getTableForEntity('constructor')).toBeNull();
  });
});

describe('undoChangelogEntry', () => {
  beforeEach(() => { mocks.db = null; });

  it('stellt eine Szene wieder her (früher: Tabelle "scenes" existiert nicht)', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'scene', entity_id: 7, action: 'update', old_value: JSON.stringify({ id: 7, title: 'Alt', status: 'Geplant' }) },
      columns: ['id', 'title', 'status'],
    });
    const res = undoChangelogEntry(1);
    expect(res.ok).toBe(true);
    expect(mocks.db.executed[0].sql).toContain('UPDATE story_scenes');
  });

  it('schreibt die id nicht in die SET-Klausel', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'npc', entity_id: 3, action: 'update', old_value: JSON.stringify({ id: 3, name: 'Bela' }) },
      columns: ['id', 'name'],
    });
    undoChangelogEntry(1);
    expect(mocks.db.executed[0].sql).toBe('UPDATE npcs SET name = ? WHERE id = ?');
  });

  it('ignoriert Spalten, die es in der Tabelle nicht gibt', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'note', entity_id: 2, action: 'update', old_value: JSON.stringify({ title: 'X', boese: 1 }) },
      columns: ['id', 'title'],
    });
    undoChangelogEntry(1);
    expect(mocks.db.executed[0].sql).toBe('UPDATE notes SET title = ? WHERE id = ?');
  });

  it('macht ein CREATE rückgängig, indem es den Datensatz löscht', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'quest', entity_id: 9, action: 'create', old_value: null },
      columns: ['id', 'title'],
    });
    const res = undoChangelogEntry(1);
    expect(res.ok).toBe(true);
    expect(mocks.db.executed[0].sql).toBe('DELETE FROM quests WHERE id = ?');
    expect(mocks.db.executed[0].args).toEqual([9]);
  });

  it('stellt gelöschte Notizen wieder her, nicht nur Charaktere und NPCs', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'note', entity_id: 4, action: 'delete', old_value: JSON.stringify({ id: 4, title: 'Weg' }) },
      columns: ['id', 'title'],
    });
    const res = undoChangelogEntry(1);
    expect(res.ok).toBe(true);
    expect(mocks.db.executed[0].sql).toContain('INSERT OR REPLACE INTO notes');
  });

  it('meldet unbekannte Entity-Typen als Fehler statt still zu scheitern', () => {
    mocks.db = makeDb({
      entry: { id: 1, entity_type: 'unbekannt', entity_id: 1, action: 'update', old_value: '{}' },
      columns: ['id'],
    });
    const res = undoChangelogEntry(1);
    expect(res.ok).toBe(false);
    expect(res.message).toContain('unbekannt');
  });
});
