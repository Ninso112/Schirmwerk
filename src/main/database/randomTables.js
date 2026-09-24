import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

const JSON_FIELDS = ['entries'];

export function getAllRandomTables(filters = {}) {
  return dbGetAll('random_tables', filters, JSON_FIELDS, { order: [['name']] });
}

export function createRandomTable(data) {
  return dbInsert('random_tables', data, JSON_FIELDS, 'random_table');
}

export function updateRandomTable(id, data) {
  return dbUpdate('random_tables', id, data, JSON_FIELDS, 'random_table');
}

export function deleteRandomTable(id) {
  return dbDelete('random_tables', id, 'random_table');
}
