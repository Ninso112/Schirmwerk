import { getDb, parseJsonFields, dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

const SCENE_JSON_FIELDS = ['linked_npc_ids'];

export function getAllStoryScenes(filters = {}) {
  return dbGetAll('story_scenes', filters, SCENE_JSON_FIELDS, {
    orderBy: 'act',
    orderBy2: 'chapter',
    orderDir2: 'ASC',
  });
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
  // Über dbUpdate, damit der Changelog den Vorher-Zustand kennt — ohne ihn
  // schlug das Rückgängigmachen fehl. plot_hooks hat kein updated_at.
  return dbUpdate('plot_hooks', id, { resolved: 1 }, [], 'plot_hook', false);
}

export function deletePlotHook(id) {
  return dbDelete('plot_hooks', id, 'plot_hook');
}
