// @ts-check
import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';

vi.mock('electron', () => ({
  app: { getPath: () => path.join(os.tmpdir(), 'schirmwerk-test-' + Date.now()) },
}));

vi.mock('./api.js', () => ({
  sendChatMessage: vi.fn(),
}));
vi.mock('./systemPrompt.js', () => ({
  buildSystemPrompt: vi.fn(() => 'TEST_SYSTEM_PROMPT'),
}));
vi.mock('./database/context.js', () => ({
  buildContext: vi.fn(() => ({})),
}));
vi.mock('./database/index.js', () => ({}));
vi.mock('./toolExecutor.js', () => ({ executeTool: vi.fn(() => 'ausgeführt') }));

const { prepareChatRequest } = await import('./chatOrchestrator.js');

describe('prepareChatRequest', () => {
  it('akzeptiert ein leeres Payload und generiert requestId', () => {
    const result = prepareChatRequest({});
    expect(result.requestId).toMatch(/^chat-/);
    expect(result.messages[0].role).toBe('system');
    expect(result.messages[0].content).toBe('TEST_SYSTEM_PROMPT');
  });

  it('akzeptiert Messages als Array', () => {
    const result = prepareChatRequest([{ role: 'user', content: 'Hallo' }]);
    expect(result.messages).toHaveLength(2);
    expect(result.messages[1]).toEqual({ role: 'user', content: 'Hallo' });
  });

  it('filtert bestehende System-Messages', () => {
    const result = prepareChatRequest([
      { role: 'system', content: 'sollte ignoriert werden' },
      { role: 'user', content: 'Hallo' },
    ]);
    expect(result.messages).toHaveLength(2);
    expect(result.messages[0].role).toBe('system');
    expect(result.messages[0].content).toBe('TEST_SYSTEM_PROMPT');
  });

  it('verwendet explizite requestId', () => {
    const result = prepareChatRequest({ requestId: 'my-req-1' });
    expect(result.requestId).toBe('my-req-1');
  });
});

const { runChatLoop } = await import('./chatOrchestrator.js');
const { sendChatMessage } = await import('./api.js');

describe('runChatLoop', () => {
  const sender = { send: vi.fn(), isDestroyed: () => false };
  const basis = { requestId: 'r1', messages: [], tools: [], sender, requestConfirmation: vi.fn() };

  it('stellt je Antwort genau eine gestreamte Anfrage', async () => {
    // Früher: erst ohne Stream anfragen, Antwort verwerfen, gestreamt neu
    // anfragen — doppelte Kosten für jede Antwort.
    vi.mocked(sendChatMessage).mockReset().mockResolvedValueOnce({ content: 'Hallo', tool_calls: null });
    const ergebnis = await runChatLoop(basis);
    expect(ergebnis.content).toBe('Hallo');
    expect(sendChatMessage).toHaveBeenCalledTimes(1);
    expect(vi.mocked(sendChatMessage).mock.calls[0][5].stream).toBe(true);
  });

  it('fragt nach einer Werkzeug-Runde genau einmal nach', async () => {
    vi.mocked(sendChatMessage).mockReset()
      .mockResolvedValueOnce({ content: null, tool_calls: [{ id: 't1', function: { name: 'read_all_items', arguments: '{}' } }] })
      .mockResolvedValueOnce({ content: 'Fertig', tool_calls: null });
    const ergebnis = await runChatLoop(basis);
    expect(ergebnis.content).toBe('Fertig');
    expect(sendChatMessage).toHaveBeenCalledTimes(2);
  });
});

describe('runChatLoop – Abbruch während der Rückfrage', () => {
  it('führt ein Schreibwerkzeug nach dem Abbruch nicht mehr aus, auch bei Zustimmung', async () => {
    // Vorher wurde die Rückfrage abgewartet und danach trotzdem
    // geschrieben — nach einem Kampagnenwechsel in die falsche Kampagne.
    const { executeTool } = await import('./toolExecutor.js');
    vi.mocked(executeTool).mockClear();
    const controller = new AbortController();
    vi.mocked(sendChatMessage).mockReset()
      .mockResolvedValueOnce({ content: null, tool_calls: [{ id: 't1', function: { name: 'create_npc', arguments: '{"name":"X"}' } }] });
    const requestConfirmation = vi.fn(async () => { controller.abort(); return true; });

    await expect(runChatLoop({
      requestId: 'r2', messages: [], tools: [], sender: { send: vi.fn(), isDestroyed: () => false },
      requestConfirmation, signal: controller.signal,
    })).rejects.toMatchObject({ abgebrochen: true });
    expect(executeTool).not.toHaveBeenCalled();
  });
});

describe('prepareChatRequest – Verlaufslänge', () => {
  it('schickt nur die jüngsten Nachrichten mit', async () => {
    const { MAX_VERLAUF_NACHRICHTEN } = await import('../shared/constants.js');
    const verlauf = Array.from({ length: 300 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `#${i}` }));
    const { messages } = prepareChatRequest({ messages: verlauf });
    expect(messages).toHaveLength(MAX_VERLAUF_NACHRICHTEN + 1);
    expect(messages.at(-1).content).toBe('#299');
  });
});
