import { getDb, parseJsonFields, dbGetAll, dbInsert, dbUpdate, dbDelete, dbReorder, naechsteSortierung } from './_core.js';

const SCENE_JSON_FIELDS = ['linked_npc_ids'];

export function getAllStoryScenes(filters = {}) {
  return dbGetAll('story_scenes', filters, SCENE_JSON_FIELDS, {
    // sort_order ist die Drag-and-Drop-Reihenfolge der Timeline. Ohne sie
    // blieb eine verschobene Szene in der Timeline an ihrem alten Platz.
    order: [['act'], ['chapter'], ['sort_order']],
  });
}

export function createScene(data) {
  // 0 ist die Formular-Vorgabe, keine gewählte Position: ans Ende.
  const sortOrder = data.sort_order || naechsteSortierung('story_scenes');
  return dbInsert('story_scenes', { ...data, sort_order: sortOrder }, SCENE_JSON_FIELDS, 'scene');
}

export function reorderScenes(ids) {
  return dbReorder('story_scenes', ids);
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
  sql += ' ORDER BY sort_order ASC, created_at DESC';
  return database.prepare(sql).all(...params).map(row => parseJsonFields(row, ['linked_scene_ids']));
}

export function createPlotHook(data) {
  return dbInsert('plot_hooks', {
    description: data.description || '', resolved: 0, linked_scene_ids: '[]',
    sort_order: naechsteSortierung('plot_hooks'),
  }, [], 'plot_hook');
}

export function reorderPlotHooks(ids) {
  return dbReorder('plot_hooks', ids);
}

export function resolvePlotHook(id) {
  // Über dbUpdate, damit der Changelog den Vorher-Zustand kennt — ohne ihn
  // schlug das Rückgängigmachen fehl. plot_hooks hat kein updated_at.
  return dbUpdate('plot_hooks', id, { resolved: 1 }, [], 'plot_hook', false);
}

export function deletePlotHook(id) {
  return dbDelete('plot_hooks', id, 'plot_hook');
}
