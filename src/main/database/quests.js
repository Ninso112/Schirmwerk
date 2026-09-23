import { dbGetAll, dbInsert, dbUpdate, dbDelete, dbReorder, naechsteSortierung } from './_core.js';

export function getAllQuests(filters = {}) {
  // Zuerst die per Drag-and-Drop gesetzte Reihenfolge. Nie verschobene
  // Quests (sort_order 0) sortiert die Priorität — ein CASE-Ausdruck, DESC
  // heisst "Kritisch zuerst" (siehe _core.js) —, dann das Alter.
  return dbGetAll('quests', filters, [], {
    order: [['sort_order'], ['priority', 'DESC'], ['created_at', 'DESC']],
  });
}

export function createQuest(data) {
  return dbInsert('quests', { sort_order: naechsteSortierung('quests'), ...data }, [], 'quest');
}

export function reorderQuests(ids) {
  return dbReorder('quests', ids);
}

export function updateQuest(id, data) {
  return dbUpdate('quests', id, data, [], 'quest');
}

export function deleteQuest(id) {
  return dbDelete('quests', id, 'quest');
}
