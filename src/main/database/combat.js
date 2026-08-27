import { getDb } from './_core.js';

export function getCombatState() {
  const database = getDb();
  const row = database.prepare('SELECT state FROM combat_state WHERE id = 1').get();
  if (!row) return null;
  try {
    return JSON.parse(row.state);
  } catch {
    return null;
  }
}

export function saveCombatState(state) {
  if (!state) {
    deleteCombatState();
    return;
  }
  const database = getDb();
  const serialized = JSON.stringify(state);
  database
    .prepare(
      `INSERT INTO combat_state (id, state, updated_at)
       VALUES (1, ?, datetime('now'))
       ON CONFLICT(id) DO UPDATE SET state = excluded.state, updated_at = datetime('now')`,
    )
    .run(serialized);
}

export function deleteCombatState() {
  getDb().prepare('DELETE FROM combat_state WHERE id = 1').run();
}
