import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

const CHAR_JSON_FIELDS = ['skills', 'inventory', 'relationships', 'begabungen', 'geistesblitz_verbraucht', 'vor_nachteile', 'ziele'];

export function getAllCharacters() {
  return dbGetAll('characters', {}, CHAR_JSON_FIELDS);
}

export function createCharacter(data) {
  return dbInsert('characters', data, CHAR_JSON_FIELDS, 'character');
}

export function updateCharacter(id, data) {
  return dbUpdate('characters', id, data, CHAR_JSON_FIELDS, 'character');
}

export function deleteCharacter(id) {
  return dbDelete('characters', id, 'character');
}
