import { describe, it, expect } from 'vitest';
import {
  istPortraitTyp, istBildDataUrl, kleinereVariante, PORTRAIT_TYPEN, PORTRAIT_HOEHE,
} from './portraits.js';

describe('istPortraitTyp', () => {
  it('kennt genau die drei vorgesehenen Typen', () => {
    expect(PORTRAIT_TYPEN).toEqual(['character', 'npc', 'template', 'hall']);
    for (const t of PORTRAIT_TYPEN) expect(istPortraitTyp(t)).toBe(true);
  });

  it('weist alles andere ab', () => {
    // Der Typ kommt aus dem Renderer und entscheidet, welche Datenbank
    // angefasst wird.
    expect(istPortraitTyp('item')).toBe(false);
    expect(istPortraitTyp('')).toBe(false);
    expect(istPortraitTyp(null)).toBe(false);
    expect(istPortraitTyp('constructor')).toBe(false);
  });
});

describe('istBildDataUrl', () => {
  const echt = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==';

  it('akzeptiert die drei Bildformate', () => {
    expect(istBildDataUrl(echt)).toBe(true);
    expect(istBildDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg==')).toBe(true);
    expect(istBildDataUrl('data:image/webp;base64,UklGRh4AAABX')).toBe(true);
  });

  it('weist alles ab, was kein Bild ist', () => {
    // Der Wert landet direkt in einem img-src; eine data:text/html-URL
    // hätte dort nichts verloren.
    expect(istBildDataUrl('data:text/html;base64,PHNjcmlwdD4=')).toBe(false);
    expect(istBildDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(istBildDataUrl('javascript:alert(1)')).toBe(false);
    expect(istBildDataUrl('file:///etc/passwd')).toBe(false);
    expect(istBildDataUrl('https://example.invalid/bild.png')).toBe(false);
  });

  it('weist Unfug ab', () => {
    expect(istBildDataUrl('')).toBe(false);
    expect(istBildDataUrl(null)).toBe(false);
    expect(istBildDataUrl(42)).toBe(false);
    expect(istBildDataUrl('data:image/png;base64,')).toBe(false);
  });
});

describe('kleinereVariante', () => {
  const png = new Uint8Array(100);
  const jpeg = new Uint8Array(40);

  it('nimmt das kleinere der beiden Formate', () => {
    // Fotos werden als JPEG kleiner, gezeichnete Porträts als PNG.
    expect(kleinereVariante({ png, jpeg }).format).toBe('jpeg');
    expect(kleinereVariante({ png: jpeg, jpeg: png }).format).toBe('png');
  });

  it('meldet die tatsächliche Grösse', () => {
    expect(kleinereVariante({ png, jpeg }).bytes).toBe(40);
  });

  it('erzeugt eine Data-URL, die die eigene Prüfung besteht', () => {
    const { dataUrl } = kleinereVariante({ png: new Uint8Array([1, 2, 3]), jpeg });
    expect(istBildDataUrl(dataUrl)).toBe(true);
  });

  it('kommt mit nur einem Format aus', () => {
    expect(kleinereVariante({ png, jpeg: null }).format).toBe('png');
    expect(kleinereVariante({ png: null, jpeg }).format).toBe('jpeg');
  });

  it('hält eine brauchbare Porträthöhe fest', () => {
    expect(PORTRAIT_HOEHE).toBeGreaterThanOrEqual(200);
    expect(PORTRAIT_HOEHE).toBeLessThanOrEqual(600);
  });
});
