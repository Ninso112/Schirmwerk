import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';
import { normalisiereTags } from '../../shared/tags.js';

// Schlagworte immer in der Ablageform ",a,b," (shared/tags.js).
const mitTags = (data) => ('tags' in (data || {}) ? { ...data, tags: normalisiereTags(data.tags) } : data);

export function getAllItems(filters = {}) {
  // rarity läuft über einen CASE-Ausdruck (siehe _core.js), DESC heißt also
  // "seltenste zuerst". Der Name als zweites Kriterium hält die Liste bei
  // gleicher Seltenheit stabil.
  return dbGetAll('items', filters, [], {
    order: [['rarity', 'DESC'], ['name']],
  });
}

export function createItem(data) {
  return dbInsert('items', mitTags(data), [], 'item');
}

export function updateItem(id, data) {
  return dbUpdate('items', id, mitTags(data), [], 'item');
}

export function deleteItem(id) {
  return dbDelete('items', id, 'item');
}
