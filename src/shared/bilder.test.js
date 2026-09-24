import { describe, it, expect } from 'vitest';
import { istBildRef, bildRef, bildId, istDateipfad } from './bilder.js';

describe('Bildverweise', () => {
  it('unterscheidet Verweis, Dateipfad und leer', () => {
    expect(istBildRef(bildRef(12))).toBe(true);
    expect(bildId('bild:12')).toBe(12);
    expect(bildId('bild:x')).toBeNull();
    expect(istDateipfad('/karten/hafen.png')).toBe(true);
    expect(istDateipfad('bild:3')).toBe(false);
    expect(istDateipfad('  ')).toBe(false);
  });
});
