import { getDb } from './_core.js';

export function appendDiceLog(entry) {
  const database = getDb();
  const stmt = database.prepare(`
    INSERT INTO dice_log (character_name, skill_name, skill_value, roll_result, formula, outcome, hidden)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(
    entry.character_name ?? '',
    entry.skill_name ?? '',
    entry.skill_value ?? null,
    entry.roll_result,
    entry.formula ?? '',
    entry.outcome ?? '',
    entry.hidden ? 1 : 0,
  );
  return info.lastInsertRowid;
}

export function listDiceLog(opts = {}) {
  const database = getDb();
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? Math.min(opts.limit, 1000) : 50;
  // Nach id statt timestamp sortieren: datetime('now') hat nur
  // Sekundengenauigkeit, mehrere Würfe in derselben Sekunde kämen sonst
  // in beliebiger Reihenfolge zurück.
  if (opts.character) {
    return database
      .prepare('SELECT * FROM dice_log WHERE character_name = ? ORDER BY id DESC LIMIT ?')
      .all(opts.character, limit);
  }
  return database
    .prepare('SELECT * FROM dice_log ORDER BY id DESC LIMIT ?')
    .all(limit);
}

export function clearDiceLog() {
  getDb().prepare('DELETE FROM dice_log').run();
}
