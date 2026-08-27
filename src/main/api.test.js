import { describe, it, expect } from 'vitest';
import { redactApiKey, validateOllamaEndpoint } from './api.js';

describe('redactApiKey', () => {
  it('lässt unveränderte Strings ohne Schlüssel-Muster', () => {
    expect(redactApiKey('Plain error message')).toBe('Plain error message');
  });

  it('redigiert Bearer-Tokens', () => {
    const result = redactApiKey('Authorization failed: Bearer sk-1234567890abcdef1234');
    expect(result).toContain('[REDACTED]');
    expect(result).not.toContain('sk-1234567890abcdef1234');
  });

  it('redigiert sk-Prefix-Keys', () => {
    const result = redactApiKey('Invalid key: sk-abcdef1234567890abcdefghij');
    expect(result).toBe('Invalid key: sk-[REDACTED]');
  });

  it('redigiert sk-or-Prefix (OpenRouter)', () => {
    const result = redactApiKey('Token sk-or-v1-abcdef1234567890abcdef');
    expect(result).toContain('sk-or-[REDACTED]');
  });

  it('lässt kurze Strings mit sk-Präfix in Ruhe (< 16 Zeichen)', () => {
    expect(redactApiKey('sk-short')).toBe('sk-short');
  });

  it('behandelt Nicht-String-Eingaben', () => {
    expect(redactApiKey(null)).toBe(null);
    expect(redactApiKey(undefined)).toBe(undefined);
    expect(redactApiKey(42)).toBe(42);
  });
});

describe('validateOllamaEndpoint', () => {
  it('akzeptiert leeren String und gibt Default zurück', () => {
    const r = validateOllamaEndpoint('');
    expect(r.ok).toBe(true);
    expect(r.url).toBe('http://localhost:11434');
  });

  it('akzeptiert localhost', () => {
    expect(validateOllamaEndpoint('http://localhost:11434').ok).toBe(true);
    expect(validateOllamaEndpoint('http://127.0.0.1:11434').ok).toBe(true);
  });

  it('akzeptiert private IPv4-Bereiche', () => {
    expect(validateOllamaEndpoint('http://10.0.0.5:11434').ok).toBe(true);
    expect(validateOllamaEndpoint('http://192.168.1.10:11434').ok).toBe(true);
    expect(validateOllamaEndpoint('http://172.16.0.1:11434').ok).toBe(true);
    expect(validateOllamaEndpoint('http://172.31.255.255:11434').ok).toBe(true);
  });

  it('lehnt öffentliche Domains ab (SSRF-Schutz)', () => {
    expect(validateOllamaEndpoint('http://example.com:11434').ok).toBe(false);
    expect(validateOllamaEndpoint('https://api.openai.com').ok).toBe(false);
    expect(validateOllamaEndpoint('http://8.8.8.8').ok).toBe(false);
  });

  it('lehnt Nicht-http(s)-Protokolle ab', () => {
    expect(validateOllamaEndpoint('file:///etc/passwd').ok).toBe(false);
    expect(validateOllamaEndpoint('ftp://localhost').ok).toBe(false);
    expect(validateOllamaEndpoint('javascript:alert(1)').ok).toBe(false);
  });

  it('lehnt ungültige URLs ab', () => {
    expect(validateOllamaEndpoint('not a url').ok).toBe(false);
    expect(validateOllamaEndpoint('http://').ok).toBe(false);
  });

  it('lehnt 172.32+ ab (außerhalb privatem Bereich)', () => {
    expect(validateOllamaEndpoint('http://172.32.0.1').ok).toBe(false);
    expect(validateOllamaEndpoint('http://172.15.0.1').ok).toBe(false);
  });
});
