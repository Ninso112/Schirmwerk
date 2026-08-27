import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const LOCATION_JSON_FIELDS = ['linked_npc_ids'];

export function getAllLocations(filters = {}) {
  return dbGetAll('locations', filters, LOCATION_JSON_FIELDS);
}

export function getLocationById(id) {
  return dbGetById('locations', id, LOCATION_JSON_FIELDS);
}

export function createLocation(data) {
  return dbInsert('locations', data, LOCATION_JSON_FIELDS, 'location');
}

export function updateLocation(id, data) {
  return dbUpdate('locations', id, data, LOCATION_JSON_FIELDS, 'location');
}

export function deleteLocation(id) {
  return dbDelete('locations', id, 'location');
}
