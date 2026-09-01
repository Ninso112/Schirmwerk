import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

export function getAllItems(filters = {}) {
  // rarity läuft über einen CASE-Ausdruck (siehe _core.js), DESC heißt also
  // "seltenste zuerst". Der Name als zweites Kriterium hält die Liste bei
  // gleicher Seltenheit stabil.
  return dbGetAll('items', filters, [], {
    orderBy: 'rarity',
    orderDir: 'DESC',
    orderBy2: 'name',
    orderDir2: 'ASC',
  });
}

export function getItemById(id) {
  return dbGetById('items', id);
}

export function createItem(data) {
  return dbInsert('items', data, [], 'item');
}

export function updateItem(id, data) {
  return dbUpdate('items', id, data, [], 'item');
}

export function deleteItem(id) {
  return dbDelete('items', id, 'item');
}
