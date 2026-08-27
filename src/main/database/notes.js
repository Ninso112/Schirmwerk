import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const NOTE_JSON_FIELDS = ['tags'];

export function getAllNotes(filters = {}) {
  return dbGetAll('notes', filters, NOTE_JSON_FIELDS, { orderBy: 'updated_at', orderDir: 'DESC' });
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
