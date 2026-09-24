import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

// Was der Renderer an einem Handout setzen darf.
const FELDER = ['title', 'text', 'image_path'];
const nur = (data) => Object.fromEntries(FELDER.filter((f) => data?.[f] !== undefined).map((f) => [f, String(data[f] ?? '')]));

export function getAllHandouts() {
  return dbGetAll('handouts', {}, [], { order: [['title']] });
}

export function createHandout(data) {
  const werte = nur(data);
  if (!werte.title?.trim()) throw new Error('Das Handout braucht einen Titel.');
  return dbInsert('handouts', werte, [], 'handout');
}

export function updateHandout(id, data) {
  return dbUpdate('handouts', id, nur(data), [], 'handout');
}

export function deleteHandout(id) {
  return dbDelete('handouts', id, 'handout');
}
