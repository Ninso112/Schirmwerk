import { getDb, dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';
import { heuteLokal } from '../../shared/constants.js';

// Was der Renderer an einem Hinweis setzen darf.
const FELDER = ['title', 'text', 'revealed', 'linked_scene_id', 'linked_location_id', 'notes'];

function bereinige(data) {
  const werte = {};
  for (const f of FELDER) {
    if (data?.[f] === undefined) continue;
    if (f === 'revealed') werte.revealed = data.revealed ? 1 : 0;
    else if (f.startsWith('linked_')) werte[f] = Number.isInteger(data[f]) ? data[f] : null;
    else werte[f] = String(data[f] ?? '');
  }
  return werte;
}

/** Offene zuerst: was die Gruppe noch finden kann, ist beim Spielen wichtiger. */
export function getAllClues() {
  return dbGetAll('clues', {}, [], { order: [['revealed'], ['title']] });
}

export function createClue(data) {
  const werte = bereinige(data);
  if (!werte.title?.trim()) throw new Error('Der Hinweis braucht einen Titel.');
  if (werte.revealed) werte.revealed_at = heuteLokal();
  return dbInsert('clues', werte, [], 'clue');
}

/**
 * Beim Enthüllen das Datum merken, beim Zurücknehmen löschen — nur wenn
 * sich der Status ändert: der Auto-Save schickt immer alle Felder mit.
 */
export function updateClue(id, data) {
  const werte = bereinige(data);
  if ('revealed' in werte) {
    const vorher = getDb().prepare('SELECT revealed FROM clues WHERE id = ?').get(id)?.revealed;
    if (vorher !== werte.revealed) werte.revealed_at = werte.revealed ? heuteLokal() : null;
  }
  return dbUpdate('clues', id, werte, [], 'clue');
}

export function deleteClue(id) {
  return dbDelete('clues', id, 'clue');
}
