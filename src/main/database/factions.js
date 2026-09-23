import { dbGetAll, dbInsert, dbUpdate, dbDelete, dbReorder, naechsteSortierung } from './_core.js';

const FACTION_JSON_FIELDS = ['related_npc_ids'];

export function getAllFactions(filters = {}) {
  return dbGetAll('factions', filters, FACTION_JSON_FIELDS, { order: [['sort_order'], ['name']] });
}

export function createFaction(data) {
  return dbInsert('factions', { sort_order: naechsteSortierung('factions'), ...data }, FACTION_JSON_FIELDS, 'faction');
}

export function reorderFactions(ids) {
  return dbReorder('factions', ids);
}

export function updateFaction(id, data) {
  return dbUpdate('factions', id, data, FACTION_JSON_FIELDS, 'faction');
}

export function deleteFaction(id) {
  return dbDelete('factions', id, 'faction');
}
