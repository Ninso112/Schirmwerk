// Persistenz des KI-Chats pro Kampagne.
//
// Der Verlauf lebte bisher ausschliesslich im State von useChat. Jeder
// App-Start begann damit bei der Willkommensnachricht — der über einen
// Spielabend aufgebaute Gesprächskontext war weg.
//
// Zwei getrennte Verläufe: einer für den Spielabend, einer für die
// Vorbereitung. Lange Vorbereitungsgespräche füllten sonst am Tisch den
// Kontext. Ältere Nachrichten (ohne Spalte) zählen zum Spielabend.

import { getDb } from './_core.js';

export const CHAT_THREADS = ['spiel', 'vorbereitung'];
const thread = (wert) => (CHAT_THREADS.includes(wert) ? wert : 'spiel');

// Rollen, die wir zurückspielen. 'error' bleibt draussen: eine
// Fehlermeldung von gestern gehört nicht in den Verlauf von heute.
const PERSISTIERTE_ROLLEN = new Set(['user', 'assistant']);

// Obergrenze je Verlauf, damit eine lange Kampagne die Tabelle nicht
// unbegrenzt wachsen lässt. Ältere Einträge fallen beim Anhängen raus.
export const MAX_CHAT_MESSAGES = 500;

export function listChatMessages(verlauf = 'spiel', limit = MAX_CHAT_MESSAGES) {
  const anzahl = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_CHAT_MESSAGES) : MAX_CHAT_MESSAGES;
  // Die jüngsten holen, dann wieder in chronologische Reihenfolge drehen.
  const rows = getDb()
    .prepare('SELECT id, role, content, created_at, request_id FROM chat_messages WHERE thread = ? ORDER BY id DESC LIMIT ?')
    .all(thread(verlauf), anzahl);
  return rows.reverse();
}

/** @param {string} [requestId] Anfrage-ID der Antwort — für "Änderungen zurücknehmen". */
export function appendChatMessage(role, content, verlauf = 'spiel', requestId = null) {
  if (!PERSISTIERTE_ROLLEN.has(role)) return null;
  const text = typeof content === 'string' ? content : String(content ?? '');
  if (!text.trim()) return null;

  const database = getDb();
  const t = thread(verlauf);
  const info = database
    .prepare('INSERT INTO chat_messages (role, content, thread, request_id) VALUES (?, ?, ?, ?)')
    .run(role, text, t, typeof requestId === 'string' ? requestId : null);

  // Ältestes dieses Verlaufs abschneiden, sobald die Grenze überschritten ist.
  database
    .prepare(
      `DELETE FROM chat_messages WHERE thread = ? AND id NOT IN (
         SELECT id FROM chat_messages WHERE thread = ? ORDER BY id DESC LIMIT ?
       )`,
    )
    .run(t, t, MAX_CHAT_MESSAGES);

  return info.lastInsertRowid;
}

export function clearChatMessages(verlauf = 'spiel') {
  getDb().prepare('DELETE FROM chat_messages WHERE thread = ?').run(thread(verlauf));
}
