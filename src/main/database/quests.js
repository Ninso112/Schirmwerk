import { dbGetAll, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

export function getAllQuests(filters = {}) {
  // priority wird über einen CASE-Ausdruck sortiert (siehe _core.js),
  // DESC bedeutet damit "Kritisch zuerst". created_at als zweites
  // Kriterium, damit gleich priorisierte Quests stabil sortiert bleiben.
  return dbGetAll('quests', filters, [], {
    orderBy: 'priority',
    orderDir: 'DESC',
    orderBy2: 'created_at',
    orderDir2: 'DESC',
  });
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
