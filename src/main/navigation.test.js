import { describe, it, expect } from 'vitest';
import { istEigeneSeite } from './navigation.js';

const rendererUrl = 'file:///opt/Schirmwerk/resources/app/dist/renderer/index.html';

describe('istEigeneSeite', () => {
  it('lässt nur die eigene Oberfläche zu', () => {
    expect(istEigeneSeite(rendererUrl, { rendererUrl })).toBe(true);
    expect(istEigeneSeite(`${rendererUrl}#spieler`, { rendererUrl })).toBe(true);
    expect(istEigeneSeite('file:///home/x/boese.html', { rendererUrl })).toBe(false);
    expect(istEigeneSeite('https://example.com', { rendererUrl })).toBe(false);
    expect(istEigeneSeite('kaputt', { rendererUrl })).toBe(false);
  });

  it('im Dev-Modus den Vite-Server, aber keinen ähnlich benannten Host', () => {
    const devOrigin = 'http://localhost:5173';
    expect(istEigeneSeite('http://localhost:5173/#spieler', { devOrigin, rendererUrl })).toBe(true);
    expect(istEigeneSeite('http://localhost:5173.boese.de/', { devOrigin, rendererUrl })).toBe(false);
    expect(istEigeneSeite('http://localhost:5173/', { rendererUrl })).toBe(false);
  });
});
