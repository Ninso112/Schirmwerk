import { getDb, parseJsonFields, writeChangelog, dbGetById, dbInsert, dbUpdate, dbDelete } from './_core.js';

const SCENE_JSON_FIELDS = ['linked_npc_ids'];

export function getAllStoryScenes(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM story_scenes';
  const params = [];
  if (filters.status) {
    sql += ' WHERE status = ?';
    params.push(filters.status);
  }
  sql += ' ORDER BY act, chapter, sort_order';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, SCENE_JSON_FIELDS));
}

export function getSceneById(id) {
  return dbGetById('story_scenes', id, SCENE_JSON_FIELDS);
}

export function createScene(data) {
  return dbInsert('story_scenes', data, SCENE_JSON_FIELDS, 'scene');
}

export function updateScene(id, data) {
  return dbUpdate('story_scenes', id, data, SCENE_JSON_FIELDS, 'scene');
}

export function deleteScene(id) {
  return dbDelete('story_scenes', id, 'scene');
}

// Plot Hooks
export function getAllPlotHooks(filters = {}) {
  const database = getDb();
  let sql = 'SELECT * FROM plot_hooks';
  const params = [];
  if (filters.resolved !== undefined) {
    sql += ' WHERE resolved = ?';
    params.push(filters.resolved ? 1 : 0);
  }
  sql += ' ORDER BY created_at DESC';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, ['linked_scene_ids']));
}

export function createPlotHook(data) {
  return dbInsert('plot_hooks', { description: data.description || '', resolved: 0, linked_scene_ids: '[]' }, [], 'plot_hook');
}

export function resolvePlotHook(id) {
  getDb().prepare(`UPDATE plot_hooks SET resolved = 1 WHERE id = ?`).run(id);
  writeChangelog('plot_hook', id, 'update', null, { resolved: 1 });
}

export function deletePlotHook(id) {
  return dbDelete('plot_hooks', id, 'plot_hook');
}
