import { describe, it, expect, vi, beforeEach } from 'vitest';
import Database from 'better-sqlite3';

// Echtes SQLite im Speicher. Vorher bildete eine Attrappe die einzelnen
// SQL-Befehle nach und brach bei jeder Änderung an einer Abfrage.
const mocks = vi.hoisted(() => ({ db: null }));
vi.mock('./_core.js', () => ({ getDb: () => mocks.db }));

const { listChatMessages, appendChatMessage, clearChatMessages, MAX_CHAT_MESSAGES } =
  await import('./chat.js');

describe('chat_messages', () => {
  beforeEach(() => {
    mocks.db = new Database(':memory:');
    mocks.db.exec(`CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, content TEXT NOT NULL DEFAULT '',
      created_at TEXT DEFAULT (datetime('now')), thread TEXT DEFAULT 'spiel', request_id TEXT)`);
  });

  it('gibt den Verlauf in chronologischer Reihenfolge zurück', () => {
    // Die Abfrage holt die JÜNGSTEN (ORDER BY id DESC) und dreht sie
    // zurück — sonst stünde die neueste Nachricht oben im Chat.
    appendChatMessage('user', 'Erste Frage');
    appendChatMessage('assistant', 'Erste Antwort');
    appendChatMessage('user', 'Zweite Frage');

    expect(listChatMessages().map((m) => m.content))
      .toEqual(['Erste Frage', 'Erste Antwort', 'Zweite Frage']);
  });

  it('speichert keine Fehlermeldungen', () => {
    // Eine Fehlermeldung von gestern gehört nicht in den Kontext von heute.
    expect(appendChatMessage('error', 'Zeitüberschreitung')).toBeNull();
    expect(appendChatMessage('system', 'Prompt')).toBeNull();
    expect(listChatMessages()).toEqual([]);
  });

  it('ignoriert leere Nachrichten', () => {
    expect(appendChatMessage('user', '   ')).toBeNull();
    expect(appendChatMessage('assistant', null)).toBeNull();
    expect(listChatMessages()).toEqual([]);
  });

  it('deckelt den Verlauf bei MAX_CHAT_MESSAGES', () => {
    for (let i = 0; i < MAX_CHAT_MESSAGES + 25; i++) appendChatMessage('user', `Nachricht ${i}`);
    const verlauf = listChatMessages();
    expect(verlauf).toHaveLength(MAX_CHAT_MESSAGES);
    // Die ältesten fallen hinten raus, die jüngste bleibt.
    expect(verlauf.at(-1).content).toBe(`Nachricht ${MAX_CHAT_MESSAGES + 24}`);
    expect(verlauf[0].content).toBe('Nachricht 25');
  });

  it('begrenzt ein überhöhtes Limit', () => {
    appendChatMessage('user', 'Hallo');
    expect(listChatMessages('spiel', 99999)).toHaveLength(1);
  });

  it('hält Spielabend und Vorbereitung getrennt', () => {
    appendChatMessage('user', 'Am Tisch');
    appendChatMessage('user', 'Beim Planen', 'vorbereitung');
    expect(listChatMessages('spiel').map((m) => m.content)).toEqual(['Am Tisch']);
    expect(listChatMessages('vorbereitung').map((m) => m.content)).toEqual(['Beim Planen']);
    // Unbekanntes landet im Spielabend statt in einem Geisterverlauf.
    appendChatMessage('user', 'Irgendwo', 'quatsch');
    expect(listChatMessages('spiel')).toHaveLength(2);
    clearChatMessages('vorbereitung');
    expect(listChatMessages('vorbereitung')).toEqual([]);
    expect(listChatMessages('spiel')).toHaveLength(2);
  });

  it('leert den Verlauf', () => {
    appendChatMessage('user', 'Hallo');
    clearChatMessages();
    expect(listChatMessages()).toEqual([]);
  });
});

describe('chat_messages – Verdrahtung', () => {
  it('legt die Tabelle im Schema an', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('src/main/database/_core.js', 'utf8'))
      .toContain('CREATE TABLE IF NOT EXISTS chat_messages');
  });

  it('schreibt den Verlauf im Hauptprozess, nicht im Renderer', async () => {
    // Im Renderer geschrieben ginge die Antwort verloren, wenn das
    // Fenster während der Anfrage geschlossen wird.
    const { readFileSync } = await import('node:fs');
    const main = readFileSync('src/main/main.js', 'utf8');
    expect(main).toContain("appendChatMessage('user'");
    expect(main).toContain("appendChatMessage('assistant'");
  });
});
