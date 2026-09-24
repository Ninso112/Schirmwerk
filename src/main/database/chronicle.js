import { getDb, dbInsert, dbUpdate, dbDelete } from './_core.js';

// In Spielwelt-Zeit sortiert; Einträge ohne Kalenderzeit hinten, in der
// Reihenfolge, in der sie festgehalten wurden.
export function getAllChronicle() {
  return getDb()
    .prepare('SELECT * FROM chronicle ORDER BY world_minutes IS NULL, world_minutes, id')
    .all();
}

export function createChronicleEntry({ text, world_minutes = null } = {}) {
  const inhalt = String(text ?? '').trim();
  if (!inhalt) throw new Error('Der Chronik-Eintrag braucht einen Text.');
  return dbInsert('chronicle', { text: inhalt, world_minutes: Number.isInteger(world_minutes) ? world_minutes : null }, [], 'chronicle_entry');
}

export function updateChronicleEntry(id, { text }) {
  const inhalt = String(text ?? '').trim();
  if (!inhalt) throw new Error('Der Chronik-Eintrag braucht einen Text.');
  return dbUpdate('chronicle', id, { text: inhalt }, [], 'chronicle_entry');
}

export function deleteChronicleEntry(id) {
  return dbDelete('chronicle', id, 'chronicle_entry');
}
