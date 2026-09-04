import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

// Die gepackte App laedt index.html per loadFile() ueber file://. Mit
// Vites Standard base '/' zeigten die Asset-Pfade dort auf das
// Wurzelverzeichnis der Platte: das Fenster oeffnete sich, blieb aber
// leer. Im Dev-Server faellt das nicht auf, weil der von '/' ausliefert.

describe('Vite-Konfiguration', () => {
  const config = readFileSync('vite.config.js', 'utf8');

  it('erzeugt relative Asset-Pfade', () => {
    expect(config).toMatch(/base:\s*'\.\/'/);
  });

  it('hält den Dev-Port fest', () => {
    // Der Hauptprozess lädt fest localhost:5173 und die CSP erlaubt nur
    // diesen Host; ohne strictPort weicht Vite bei belegtem Port aus.
    expect(config).toMatch(/strictPort:\s*true/);
    expect(config).toMatch(/port:\s*5173/);
  });
});

describe('Gebautes Bündel', () => {
  const indexPfad = 'dist/renderer/index.html';

  it.skipIf(!existsSync(indexPfad))('verweist nur relativ auf seine Assets', () => {
    const html = readFileSync(indexPfad, 'utf8');
    const pfade = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
    expect(pfade.length).toBeGreaterThan(0);

    const absolut = pfade.filter((p) => p.startsWith('/'));
    expect(absolut, `absolute Pfade laufen unter file:// ins Leere: ${absolut.join(', ')}`).toEqual([]);
  });

  it.skipIf(!existsSync(indexPfad))('legt die Assets neben die index.html', () => {
    const html = readFileSync(indexPfad, 'utf8');
    for (const [, pfad] of html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)) {
      expect(existsSync(`dist/renderer/${pfad.slice(2)}`), `fehlt: ${pfad}`).toBe(true);
    }
  });
});
