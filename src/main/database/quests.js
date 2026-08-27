import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

export function getAllQuests(filters = {}) {
  return dbGetAll('quests', filters, [], { orderBy: 'priority', orderDir: 'DESC' });
}

export function getQuestById(id) {
  return dbGetById('quests', id);
}

export function createQuest(data) {
  return dbInsert('quests', data, [], 'quest');
}

export function updateQuest(id, data) {
  return dbUpdate('quests', id, data, [], 'quest');
}

export function deleteQuest(id) {
  return dbDelete('quests', id, 'quest');
}
