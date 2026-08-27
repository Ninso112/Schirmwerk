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
