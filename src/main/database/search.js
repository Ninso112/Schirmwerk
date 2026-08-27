import { getDb } from './_core.js';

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
};

export function globalSearch(query) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];
  let database;
  try {
    database = getDb();
  } catch {
    // DB noch nicht initialisiert
    return [];
  }
  const like = `%${q}%`;
  const results = [];

  for (const [table, columns] of Object.entries(SEARCHABLE_COLUMNS)) {
    const where = columns.map((c) => `${c} LIKE ?`).join(' OR ');
    try {
      const rows = database
        .prepare(`SELECT id, ${columns.map((c) => `${c} AS ${c}`).join(', ')} FROM ${table} WHERE ${where} LIMIT 20`)
        .all(...columns.map(() => like));
      for (const row of rows) {
        let score = 0;
        let firstHit = '';
        for (const col of columns) {
          const val = String(row[col] || '');
          if (!val) continue;
          const lowerVal = val.toLowerCase();
          const lowerQ = q.toLowerCase();
          const occurrences = lowerVal.split(lowerQ).length - 1;
          if (occurrences > 0) {
            score += occurrences * (col === 'name' || col === 'title' ? 3 : 1);
            if (!firstHit) {
              const idx = lowerVal.indexOf(lowerQ);
              const start = Math.max(0, idx - 30);
              const end = Math.min(val.length, idx + q.length + 50);
              firstHit = (start > 0 ? '…' : '') + val.slice(start, end) + (end < val.length ? '…' : '');
            }
          }
        }
        const title = String(row.name || row.title || row.description || '').slice(0, 80);
        results.push({
          type: table,
          typeLabel: SEARCH_LABEL[table] || table,
          id: row.id,
          title,
          snippet: firstHit,
          score,
        });
      }
    } catch {
      // Tabelle nicht vorhanden oder andere Fehler
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results.slice(0, 50);
}
