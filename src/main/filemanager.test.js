import { describe, it, expect, beforeAll, vi } from 'vitest';
import path from 'node:path';
import os from 'node:os';

// electron-Mock, bevor das Modul geladen wird
beforeAll(() => {
  // @ts-ignore
  globalThis.__testUserData = path.join(os.tmpdir(), `schirmwerk-test-${Date.now()}`);
});

vi.mock('electron', () => ({
  app: {
    getPath: (key) => {
      if (key === 'userData') return globalThis.__testUserData;
      return os.tmpdir();
    },
  },
}));

import { sanitizeName, ensureWithin } from './filemanager.js';

describe('sanitizeName', () => {
  it('akzeptiert einfache Namen', () => {
    expect(sanitizeName('Meine Kampagne', 'Kampagnenname')).toBe('Meine Kampagne');
  });

  it('akzeptiert Umlaute und Sonderzeichen der lateinischen Unicode-Blöcke', () => {
    expect(sanitizeName('Hôtel España', 'Test')).toBe('Hôtel España');
    expect(sanitizeName('Schön-wetter_123', 'Test')).toBe('Schön-wetter_123');
  });

  it('neutralisiert Pfad-Traversal-Versuche (Slashes/.. werden zu Whitespace)', () => {
    // sanitizeName ersetzt unzulässige Zeichen, verwirft den Namen aber nicht.
    // Pfad-Traversal wird unschädlich gemacht: '../etc/passwd' -> 'etc passwd'
    expect(sanitizeName('../etc/passwd', 'Test')).toBe('etc passwd');
    expect(sanitizeName('foo/bar', 'Test')).toBe('foo bar');
    expect(sanitizeName('..\\windows', 'Test')).toBe('windows');
  });

  it('filtert Sonderzeichen heraus', () => {
    expect(sanitizeName('a;b', 'Test')).toBe('ab');
    expect(sanitizeName('a&b', 'Test')).toBe('ab');
    expect(sanitizeName('a"b', 'Test')).toBe('ab');
  });

  it('verwirft leere oder whitespace-only Namen', () => {
    expect(() => sanitizeName('', 'Test')).toThrow();
    expect(() => sanitizeName('   ', 'Test')).toThrow();
    expect(() => sanitizeName(null, 'Test')).toThrow();
    expect(() => sanitizeName(undefined, 'Test')).toThrow();
  });

  it('bereinigt mehrfache Slashes und Whitespaces', () => {
    expect(sanitizeName('  foo  bar  ', 'Test')).toBe('foo bar');
    expect(sanitizeName('foo///bar', 'Test')).toBe('foo bar');
  });
});

describe('ensureWithin', () => {
  const base = path.resolve('/safe/base');

  it('akzeptiert Pfade innerhalb des Basisverzeichnisses', () => {
    expect(() => ensureWithin(base, path.join(base, 'sub', 'file.db'))).not.toThrow();
    expect(() => ensureWithin(base, base)).not.toThrow();
  });

  it('lehnt Pfade außerhalb des Basisverzeichnisses ab', () => {
    expect(() => ensureWithin(base, '/etc/passwd')).toThrow();
    expect(() => ensureWithin(base, path.join(base, '..', 'evil'))).toThrow();
  });

  it('lehnt Pfade ab, die nur einen ähnlichen Prefix haben', () => {
    // /safe/baseevil darf NICHT als innerhalb von /safe/base gelten
    expect(() => ensureWithin(base, '/safe/baseevil/file.db')).toThrow();
  });
});
