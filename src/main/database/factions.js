import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const FACTION_JSON_FIELDS = ['related_npc_ids'];

export function getAllFactions(filters = {}) {
  return dbGetAll('factions', filters, FACTION_JSON_FIELDS);
}

export function getFactionById(id) {
  return dbGetById('factions', id, FACTION_JSON_FIELDS);
}

export function createFaction(data) {
  return dbInsert('factions', data, FACTION_JSON_FIELDS, 'faction');
}

export function updateFaction(id, data) {
  return dbUpdate('factions', id, data, FACTION_JSON_FIELDS, 'faction');
}

export function deleteFaction(id) {
  return dbDelete('factions', id, 'faction');
}
