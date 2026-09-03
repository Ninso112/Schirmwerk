// Persistenz des KI-Chats pro Kampagne.
//
// Der Verlauf lebte bisher ausschliesslich im State von useChat. Jeder
// App-Start begann damit bei der Willkommensnachricht — der über einen
// Spielabend aufgebaute Gesprächskontext war weg.

import { getDb } from './_core.js';

// Rollen, die wir zurückspielen. 'error' bleibt draussen: eine
// Fehlermeldung von gestern gehört nicht in den Verlauf von heute.
const PERSISTIERTE_ROLLEN = new Set(['user', 'assistant']);

// Obergrenze, damit eine lange Kampagne die Tabelle nicht unbegrenzt
// wachsen lässt. Ältere Einträge fallen beim Anhängen hinten raus.
export const MAX_CHAT_MESSAGES = 500;

export function listChatMessages(limit = MAX_CHAT_MESSAGES) {
  const anzahl = Number.isInteger(limit) && limit > 0 ? Math.min(limit, MAX_CHAT_MESSAGES) : MAX_CHAT_MESSAGES;
  // Die jüngsten holen, dann wieder in chronologische Reihenfolge drehen.
  const rows = getDb()
    .prepare('SELECT id, role, content, created_at FROM chat_messages ORDER BY id DESC LIMIT ?')
    .all(anzahl);
  return rows.reverse();
}

export function appendChatMessage(role, content) {
  if (!PERSISTIERTE_ROLLEN.has(role)) return null;
  const text = typeof content === 'string' ? content : String(content ?? '');
  if (!text.trim()) return null;

  const database = getDb();
  const info = database
    .prepare('INSERT INTO chat_messages (role, content) VALUES (?, ?)')
    .run(role, text);

  // Ältestes abschneiden, sobald die Grenze überschritten ist.
  database
    .prepare(
      `DELETE FROM chat_messages WHERE id NOT IN (
         SELECT id FROM chat_messages ORDER BY id DESC LIMIT ?
       )`,
    )
    .run(MAX_CHAT_MESSAGES);

  return info.lastInsertRowid;
}

export function clearChatMessages() {
  getDb().prepare('DELETE FROM chat_messages').run();
}
