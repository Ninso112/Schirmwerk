// Ruhmeshalle: Spielercharaktere, die gestorben oder in den Ruhestand
// gegangen sind. Statt sie zu löschen, wandert ein Schnappschuss des Bogens
// samt Porträt hierher — mit letzten Worten und Taten. Aus der Halle lässt
// sich eine Figur auch wieder zurückholen.

import { getDb, dbInsert, dbDelete, nurSpaltenVon } from './_core.js';
import { copyPortrait, deletePortrait } from './portraits.js';

// Abschied und Rückkehr laufen bewusst am Änderungsprotokoll vorbei: die
// Halle hat dafür eigene Knöpfe. Über Strg+Z hätte ein Rückgängig nach dem
// Zurückholen den Charakter gelöscht, während sein Halleneintrag schon weg
// war — die Figur wäre verloren gewesen.

const ARTEN = new Set(['tot', 'ruhestand']);
const TEXTFELDER = ['datum', 'letzte_worte', 'taten'];

function bereinige(daten = {}) {
  const sauber = {};
  if (daten.art !== undefined) sauber.art = ARTEN.has(daten.art) ? daten.art : 'tot';
  for (const f of TEXTFELDER) if (daten[f] !== undefined) sauber[f] = String(daten[f] ?? '').slice(0, 20_000);
  return sauber;
}

function parse(row) {
  let charakter = {};
  try { charakter = JSON.parse(row.charakter || '{}'); } catch { /* kaputter Schnappschuss: leer */ }
  return { ...row, charakter };
}

export function getAllRuhmeshalle() {
  return getDb().prepare('SELECT * FROM hall_of_fame ORDER BY created_at DESC, id DESC').all().map(parse);
}

/** Verabschiedet einen Charakter in die Ruhmeshalle. @returns {number} ID des Eintrags */
export function verabschiede(charakterId, daten = {}) {
  const db = getDb();
  return db.transaction(() => {
    const figur = db.prepare('SELECT * FROM characters WHERE id = ?').get(Number(charakterId));
    if (!figur) throw new Error('Charakter nicht gefunden.');
    const { art = 'tot', datum = '', letzte_worte = '', taten = '' } = bereinige({ art: 'tot', ...daten });
    const id = Number(db.prepare(
      'INSERT INTO hall_of_fame (name, art, datum, letzte_worte, taten, charakter) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(figur.name, art, datum, letzte_worte, taten, JSON.stringify(figur)).lastInsertRowid);
    copyPortrait('character', figur.id, 'hall', id);
    deletePortrait('character', figur.id);
    dbDelete('characters', figur.id);
    return id;
  })();
}

export function updateRuhmeshalle(id, daten) {
  const felder = bereinige(daten);
  const spalten = Object.keys(felder);
  if (spalten.length === 0) return 0;
  return getDb()
    .prepare(`UPDATE hall_of_fame SET ${spalten.map((s) => `${s} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
    .run(...spalten.map((s) => felder[s]), Number(id)).changes;
}

export function deleteRuhmeshalle(id) {
  deletePortrait('hall', id);
  return getDb().prepare('DELETE FROM hall_of_fame WHERE id = ?').run(Number(id)).changes;
}

/** Holt eine Figur zurück ins Spiel. @returns {number} Charakter-ID (die alte, wenn frei) */
export function holeZurueck(id) {
  const db = getDb();
  return db.transaction(() => {
    const row = db.prepare('SELECT * FROM hall_of_fame WHERE id = ?').get(Number(id));
    if (!row) throw new Error('Eintrag nicht gefunden.');
    const figur = { ...parse(row).charakter };
    for (const weg of ['created_at', 'updated_at']) delete figur[weg];
    // Unter der alten ID, wenn frei (AUTOINCREMENT vergibt sie nie neu):
    // Beziehungen, Pinnwand und Verlauf zeigen dann wieder auf die Figur.
    const frei = Number.isInteger(figur.id) && !db.prepare('SELECT 1 FROM characters WHERE id = ?').get(figur.id);
    if (!frei) delete figur.id;
    const neu = Number(dbInsert('characters', { ...nurSpaltenVon('characters', figur), name: figur.name || row.name }));
    copyPortrait('hall', row.id, 'character', neu);
    deleteRuhmeshalle(row.id);
    return neu;
  })();
}
