import { dbGetAll, dbInsert, dbUpdate, dbDelete } from './_core.js';

// chat_history wurde hier serialisiert, obwohl nie etwas hineingeschrieben
// wird — der KI-Verlauf liegt in chat_messages. Jedes Lesen und Schreiben
// einer Sitzung parste damit ein leeres Array für nichts.
const SESSION_JSON_FIELDS = ['players_present', 'linked_scene_ids'];

export function getAllSessions() {
  // Ohne ORDER BY liefert SQLite die Zeilen in undefinierter Reihenfolge.
  // Neueste Sitzung zuerst — darauf verlassen sich Recap und Log-Ansicht.
  return dbGetAll('sessions', {}, SESSION_JSON_FIELDS, {
    order: [['session_number', 'DESC'], ['created_at', 'DESC']],
  });
}

// Was Aufrufer an einer Sitzung setzen dürfen. Entwürfe tragen Hilfsfelder
// mit (z.B. ausProtokoll aus sessionRecap.js); ungefiltert scheiterte daran
// das Speichern in "Abend abschliessen" mit "no column named ausProtokoll".
const FELDER = ['session_number', 'date', 'players_present', 'summary', 'decisions', 'cliffhanger', 'linked_scene_ids'];
const nurSpalten = (data) => Object.fromEntries(FELDER.filter((f) => data?.[f] !== undefined).map((f) => [f, data[f]]));

export function createSession(data) {
  return dbInsert('sessions', nurSpalten(data), SESSION_JSON_FIELDS, 'session');
}

export function updateSession(id, data) {
  return dbUpdate('sessions', id, nurSpalten(data), SESSION_JSON_FIELDS, 'session');
}

export function deleteSession(id) {
  return dbDelete('sessions', id, 'session');
}
