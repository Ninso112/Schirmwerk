import { getDb, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

export function getAllQuests(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM quests';
  const params = [];
  const conditions = [];
  if (filters.status) { conditions.push('status = ?'); params.push(filters.status); }
  if (conditions.length) sql += ' WHERE ' + conditions.join(' AND ');
  sql += ' ORDER BY priority DESC, created_at DESC';
  return database.prepare(sql).all(...params);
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
