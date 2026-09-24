import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';

const css = readFileSync('src/renderer/styles/themes.css', 'utf8');

// Muss zu PALETTES in SettingsDialog.jsx passen; der Test unten prüft das.
const VARIABLEN = [
  '--accent-rgb', '--accent-soft-rgb', '--color-bg', '--color-bg-elevated',
  '--color-bg-subtle', '--color-border-subtle', '--color-border-strong',
  '--color-text', '--color-text-muted',
];

// Jede Palette steht unter zwei Selektoren (:root fuer die App,
// .settings-palette fuer die Vorschau-Kacheln), deshalb bis zur
// naechsten oeffnenden Klammer suchen statt exakt zu vergleichen.
function block(selector) {
  const i = css.indexOf(selector);
  if (i === -1) return null;
  const auf = css.indexOf('{', i);
  return css.slice(auf, css.indexOf('}', auf));
}

const paletten = [...css.matchAll(/:root\[data-palette='([a-z]+)'\],/g)].map((m) => m[1]);

describe('Farbschemata', () => {
  it('definiert mehrere Paletten', () => {
    expect(paletten.length).toBeGreaterThanOrEqual(7);
  });

  it('setzt in jeder Palette alle Variablen für dunkel und hell', () => {
    for (const p of paletten) {
      for (const modus of [`:root[data-palette='${p}']`, `:root[data-palette='${p}'][data-theme='light']`]) {
        const b = block(modus);
        expect(b, `Block fehlt: ${modus}`).toBeTruthy();
        for (const v of VARIABLEN) {
          expect(b, `${v} fehlt in ${modus}`).toContain(v + ':');
        }
      }
    }
  });

  it('setzt ausschließlich Variablen, damit Komponenten-CSS unberührt bleibt', () => {
    const regeln = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const eigenschaften = [...regeln.matchAll(/^\s{2}([a-z-]+):/gm)].map((m) => m[1]);
    const fremde = eigenschaften.filter((p) => !p.startsWith('--'));
    expect(fremde, `keine Variablen: ${fremde.join(', ')}`).toEqual([]);
  });

  it('deckt genau die im Einstellungsdialog angebotenen Paletten ab', () => {
    const dialog = readFileSync('src/renderer/components/SettingsDialog.jsx', 'utf8');
    const start = dialog.indexOf('const PALETTES');
    const liste = dialog.slice(start, dialog.indexOf('];', start));
    const ids = [...liste.matchAll(/id: '([a-z]+)'/g)].map((m) => m[1]);
    expect(ids.sort()).toEqual([...paletten].sort());
  });

  it('nennt --accent-rgb als Zahlentripel, nicht als Farbliteral', () => {
    for (const m of css.matchAll(/--accent(?:-soft)?-rgb:\s*([^;]+);/g)) {
      expect(m[1].trim()).toMatch(/^\d{1,3},\s*\d{1,3},\s*\d{1,3}$/);
    }
  });
});

describe('CSS-Variablen', () => {
  it('verwendet nur Variablen, die irgendwo definiert sind', () => {
    // Dashboard, Vorbereitung und Suche nutzten Namen aus einem älteren
    // Schema (--color-border, --color-bg-secondary …): Karten und Dialoge
    // standen ohne Hintergrund und Rahmen da, ohne dass es auffiel.
    const dateien = readdirSync('src/renderer/styles').filter((d) => d.endsWith('.css'))
      .map((d) => readFileSync(`src/renderer/styles/${d}`, 'utf8'));
    const alles = dateien.join('\n');
    const definiert = new Set([...alles.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    // var(--x, ersatz) hat einen Rückfall und ist deshalb erlaubt.
    const benutzt = new Set([...alles.matchAll(/var\((--[\w-]+)\s*\)/g)].map((m) => m[1]));
    const fehlend = [...benutzt].filter((v) => !definiert.has(v));
    expect(fehlend, `undefiniert: ${fehlend.join(', ')}`).toEqual([]);
  });
});
