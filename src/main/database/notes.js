import { getDb, parseJsonFields, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const NOTE_JSON_FIELDS = ['tags'];

export function getAllNotes(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM notes';
  const params = [];
  const conditions = [];
  if (filters.folder) { conditions.push('folder = ?'); params.push(filters.folder); }
  if (filters.search) {
    conditions.push('(title LIKE ? OR content LIKE ?)');
    params.push(`%${filters.search}%`, `%${filters.search}%`);
  }
  if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
  sql += ' ORDER BY updated_at DESC';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, NOTE_JSON_FIELDS));
}

export function getNoteById(id) {
  return dbGetById('notes', id, NOTE_JSON_FIELDS);
}

export function createNote(data) {
  return dbInsert('notes', data, NOTE_JSON_FIELDS, 'note');
}

export function updateNote(id, data) {
  return dbUpdate('notes', id, data, NOTE_JSON_FIELDS, 'note');
}

export function deleteNote(id) {
  return dbDelete('notes', id, 'note');
}
