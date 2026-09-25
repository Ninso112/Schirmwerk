import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

const NPC_JSON_FIELDS = ['skills', 'attacks', 'relationships'];

export function getAllNpcs(filters = {}) {
  return dbGetAll('npcs', filters, NPC_JSON_FIELDS);
}

export function createNpc(data) {
  return dbInsert('npcs', data, NPC_JSON_FIELDS, 'npc');
}

export function updateNpc(id, data) {
  return dbUpdate('npcs', id, data, NPC_JSON_FIELDS, 'npc');
}

export function deleteNpc(id) {
  return dbDelete('npcs', id, 'npc');
}
