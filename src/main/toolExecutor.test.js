import { describe, it, expect, vi } from 'vitest';

vi.mock('electron', () => ({
  app: { getPath: () => '/tmp/test-' + Date.now() },
}));

const { toolError } = await import('./toolExecutor.js');

describe('toolError', () => {
  it('formatiert NOT_FOUND-Fehler', () => {
    const result = toolError('read_character', 'NOT_FOUND', 'Charakter "Foo" nicht gefunden.');
    expect(result).toBe('[ERROR:NOT_FOUND] read_character: Charakter "Foo" nicht gefunden.');
  });

  it('formatiert EXECUTION_ERROR-Fehler', () => {
    const result = toolError('create_npc', 'EXECUTION_ERROR', 'Name fehlt');
    expect(result).toBe('[ERROR:EXECUTION_ERROR] create_npc: Name fehlt');
  });

  it('parst das Format korrekt', () => {
    const result = toolError('foo', 'BAR', 'msg');
    const match = result.match(/^\[ERROR:(.+?)\] (.+?): (.+)$/);
    expect(match).toBeTruthy();
    expect(match[1]).toBe('BAR');
    expect(match[2]).toBe('foo');
    expect(match[3]).toBe('msg');
  });
});
