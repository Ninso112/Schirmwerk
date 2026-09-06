// Volltextsuche mit optionalem FTS5-Index.
// Verwendet FTS5 MATCH (mit bm25 Ranking) wenn verfügbar, sonst
// Fallback auf LIKE. Beide Pfade liefern das gleiche Result-Format.

import { getDb } from './_core.js';
import { getBestiaryDb } from './bestiary.js';

// Das Bestiarium liegt in einer eigenen Datei mit eigener Verbindung
// (siehe bestiary.js), deshalb kommt es unten in einem zweiten Durchgang
// dran und nicht in SEARCHABLE_COLUMNS. Ohne diesen Durchgang fand die
// Suche jeden NSC, aber keine einzige Vorlage.
const BESTIARIUM_SPALTEN = ['name', 'description', 'specials', 'species', 'tags'];

const SEARCHABLE_COLUMNS = {
  characters: ['name', 'profession', 'background', 'notes'],
  npcs: ['name', 'role', 'description', 'motivation', 'faction', 'specials', 'notes'],
  story_scenes: ['title', 'description', 'dm_notes'],
  plot_hooks: ['description'],
  locations: ['name', 'description', 'atmosphere', 'secrets'],
  sessions: ['summary', 'decisions', 'cliffhanger'],
  notes: ['title', 'content', 'folder'],
  quests: ['title', 'description', 'reward'],
  factions: ['name', 'description', 'goals', 'secrets'],
  // Muss zu den Spalten von items_fts in _core.js passen: die FTS-Tabelle
  // liefert sonst Treffer, deren Fundstelle hier nicht gefunden wird.
  items: ['name', 'description', 'effect', 'notes'],
};

const FTS_TABLE_MAP = {
  characters: 'characters_fts',
  npcs: 'npcs_fts',
  story_scenes: 'story_scenes_fts',
  locations: 'locations_fts',
  notes: 'notes_fts',
  quests: 'quests_fts',
  items: 'items_fts',
};

const SEARCH_LABEL = {
  characters: 'Charakter',
  npcs: 'NPC',
  story_scenes: 'Szene',
  plot_hooks: 'Plot-Hook',
  locations: 'Ort',
  sessions: 'Session',
  notes: 'Notiz',
  quests: 'Quest',
  factions: 'Fraktion',
  items: 'Gegenstand',
  enemy_templates: 'Bestiarium',
};

function escapeFtsQuery(q) {
  // FTS5-Syntax: " für Phrasen, * als Präfix-Wildcard, OR/AND als Keywords.
  // Wir verpacken den User-Query in Anführungszeichen, um Keywords zu
  // escapen, und fügen * am Ende für Präfix-Matching hinzu.
  const escaped = q.replace(/"/g, '""');
  return `"${escaped}"*`;
}

export function globalSearch(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  const results = [];

  let database = null;
  try {
    database = getDb();
  } catch {
    // Keine Kampagne offen. Das Bestiarium unten ist trotzdem
    // durchsuchbar — es gilt kampagnenübergreifend.
    database = null;
  }
  if (database) durchsucheKampagne(database, q, results);
  durchsucheBestiarium(q, results);

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 50);
}

/**
 * Vorlagen aus dem globalen Bestiarium. Per LIKE statt FTS — wie schon
 * bei plot_hooks, sessions und factions: ein eigener FTS-Index samt
 * Triggern lohnt für eine Handvoll Vorlagen nicht.
 */
function durchsucheBestiarium(q, results) {
  let db;
  try {
    db = getBestiaryDb();
  } catch {
    // Bestiarium nicht verfügbar — die Kampagnen-Treffer oben bleiben.
    return;
  }
  try {
    const like = `%${q}%`;
    const where = BESTIARIUM_SPALTEN.map((c) => `${c} LIKE ?`).join(' OR ');
    const rows = db
      .prepare(`SELECT id, ${BESTIARIUM_SPALTEN.join(', ')} FROM enemy_templates WHERE ${where} LIMIT 20`)
      .all(...BESTIARIUM_SPALTEN.map(() => like));
    for (const row of rows) {
      results.push({
        type: 'enemy_templates',
        typeLabel: SEARCH_LABEL.enemy_templates,
        id: row.id,
        title: String(row.name || '').slice(0, 80),
        snippet: findSnippet(row, BESTIARIUM_SPALTEN, q),
        score: computeOccurrences(row, BESTIARIUM_SPALTEN, q),
      });
    }
  } catch {
    // Tabelle fehlt (sehr alte Datei) — kein Grund, die Suche abzubrechen.
  }
}

function durchsucheKampagne(database, q, results) {

  // FTS5-Pfad (schneller, mit Ranking)
  for (const [table, ftsTable] of Object.entries(FTS_TABLE_MAP)) {
    try {
      const stmt = database.prepare(
        `SELECT rowid, rank FROM ${ftsTable} WHERE ${ftsTable} MATCH ? ORDER BY rank LIMIT 20`,
      );
      const rows = stmt.all(escapeFtsQuery(q));
      const ids = rows.map((r) => r.rowid);
      if (ids.length === 0) continue;
      // Den bm25-Rank pro Zeile merken: die Daten-Query unten liest aus der
      // Basistabelle und liefert ihn nicht mit.
      const rankById = new Map(rows.map((r) => [r.rowid, r.rank]));

      const colList = SEARCHABLE_COLUMNS[table].join(', ');
      const placeholders = ids.map(() => '?').join(', ');
      const dataRows = database
        .prepare(`SELECT id, ${colList} FROM ${table} WHERE id IN (${placeholders})`)
        .all(...ids);

      for (const row of dataRows) {
        const snippet = findSnippet(row, SEARCHABLE_COLUMNS[table], q);
        const title = String(row.name || row.title || row.description || '').slice(0, 80);
        // bm25 liefert negative ranks; niedriger = relevanter
        const rank = rankById.get(row.id);
        const score = typeof rank === 'number' ? -rank : 1;
        results.push({
          type: table,
          typeLabel: SEARCH_LABEL[table] || table,
          id: row.id,
          title,
          snippet,
          score: score + computeOccurrences(row, SEARCHABLE_COLUMNS[table], q),
        });
      }
    } catch {
      // FTS5-Tabelle fehlt oder Query ungültig -> Fallback unten
    }
  }

  // LIKE-Fallback für Tabellen ohne FTS-Index (plot_hooks, sessions, factions)
  const like = `%${q}%`;
  for (const [table, columns] of Object.entries(SEARCHABLE_COLUMNS)) {
    if (FTS_TABLE_MAP[table]) continue; // schon via FTS durchsucht
    try {
      const where = columns.map((c) => `${c} LIKE ?`).join(' OR ');
      const rows = database
        .prepare(`SELECT id, ${columns.map((c) => `${c} AS ${c}`).join(', ')} FROM ${table} WHERE ${where} LIMIT 20`)
        .all(...columns.map(() => like));
      for (const row of rows) {
        const snippet = findSnippet(row, columns, q);
        const title = String(row.name || row.title || row.description || '').slice(0, 80);
        const score = computeOccurrences(row, columns, q);
        results.push({
          type: table,
          typeLabel: SEARCH_LABEL[table] || table,
          id: row.id,
          title,
          snippet,
          score,
        });
      }
    } catch {
      // Tabelle nicht vorhanden
    }
  }
}

function computeOccurrences(row, columns, q) {
  const lowerQ = q.toLowerCase();
  let score = 0;
  for (const col of columns) {
    const val = String(row[col] || '');
    if (!val) continue;
    const occurrences = val.toLowerCase().split(lowerQ).length - 1;
    if (occurrences > 0) {
      score += occurrences * (col === 'name' || col === 'title' ? 3 : 1);
    }
  }
  return score;
}

function findSnippet(row, columns, q) {
  for (const col of columns) {
    const val = String(row[col] || '');
    if (!val) continue;
    const lowerVal = val.toLowerCase();
    const idx = lowerVal.indexOf(q.toLowerCase());
    if (idx >= 0) {
      const start = Math.max(0, idx - 30);
      const end = Math.min(val.length, idx + q.length + 50);
      return (start > 0 ? '…' : '') + val.slice(start, end) + (end < val.length ? '…' : '');
    }
  }
  return '';
}
