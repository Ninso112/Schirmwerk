import { describe, it, expect, vi, beforeEach } from 'vitest';

// Minimaler In-Memory-Ersatz fuer die drei Statements aus chat.js.
const mocks = vi.hoisted(() => ({ zeilen: [], naechsteId: 1 }));

vi.mock('./_core.js', () => ({
  getDb: () => ({
    prepare: (sql) => ({
      all: (limit) => {
        const sortiert = [...mocks.zeilen].sort((a, b) => b.id - a.id);
        return sortiert.slice(0, limit);
      },
      run: (...args) => {
        if (sql.startsWith('INSERT')) {
          const [role, content] = args;
          const id = mocks.naechsteId++;
          mocks.zeilen.push({ id, role, content, created_at: '2026-09-03 20:00:00' });
          return { lastInsertRowid: id };
        }
        if (sql.startsWith('DELETE FROM chat_messages WHERE id NOT IN')) {
          const [keep] = args;
          const behalten = new Set([...mocks.zeilen].sort((a, b) => b.id - a.id).slice(0, keep).map((z) => z.id));
          mocks.zeilen = mocks.zeilen.filter((z) => behalten.has(z.id));
          return {};
        }
        mocks.zeilen = [];
        return {};
      },
    }),
  }),
}));

const { listChatMessages, appendChatMessage, clearChatMessages, MAX_CHAT_MESSAGES } =
  await import('./chat.js');

describe('chat_messages', () => {
  beforeEach(() => {
    mocks.zeilen = [];
    mocks.naechsteId = 1;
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
    expect(listChatMessages(99999)).toHaveLength(1);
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
