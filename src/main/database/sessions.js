import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const SESSION_JSON_FIELDS = ['players_present', 'linked_scene_ids', 'chat_history'];

export function getAllSessions() {
  return dbGetAll('sessions', {}, SESSION_JSON_FIELDS);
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
