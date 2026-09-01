import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const SESSION_JSON_FIELDS = ['players_present', 'linked_scene_ids', 'chat_history'];

export function getAllSessions() {
  // Ohne ORDER BY liefert SQLite die Zeilen in undefinierter Reihenfolge.
  // Neueste Sitzung zuerst — darauf verlassen sich Recap und Log-Ansicht.
  return dbGetAll('sessions', {}, SESSION_JSON_FIELDS, {
    orderBy: 'session_number',
    orderDir: 'DESC',
    orderBy2: 'created_at',
    orderDir2: 'DESC',
  });
}

export function getSessionById(id) {
  return dbGetById('sessions', id, SESSION_JSON_FIELDS);
}

export function createSession(data) {
  return dbInsert('sessions', data, SESSION_JSON_FIELDS, 'session');
}

export function updateSession(id, data) {
  return dbUpdate('sessions', id, data, SESSION_JSON_FIELDS, 'session');
}

export function deleteSession(id) {
  return dbDelete('sessions', id, 'session');
}
