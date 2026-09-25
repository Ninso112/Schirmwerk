import { klemmeAnsehen } from '../../shared/ansehen.js';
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
  const bereinigt = 'reputation' in (data || {}) ? { ...data, reputation: klemmeAnsehen(data.reputation) } : data;
  return dbUpdate('factions', id, bereinigt, FACTION_JSON_FIELDS, 'faction');
}

export function deleteFaction(id) {
  return dbDelete('factions', id, 'faction');
}
