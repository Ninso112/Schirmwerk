import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';

// Was hier abgesichert wird, faellt in Unit- und e2e-Tests grundsaetzlich
// nicht auf: beide laufen gegen den Quellbaum, nie gegen das gebaute Paket.
// Beide Faelle unten waren real — der eine ausgeliefert, der andere beim
// Anheben von Electron 28 auf 44 entstanden.

const paket = JSON.parse(readFileSync('package.json', 'utf8'));

describe('Auslieferungspaket', () => {
  it('nimmt das Regelwerk mit', () => {
    // PDF_PATH in systemPrompt.js zeigt auf app.getAppPath()/Regelwerk.pdf.
    // Stand die Datei nicht in der files-Liste, startete die App zwar, aber
    // die KI arbeitete ohne Regelwerk — sichtbar nur an einer Zeile im Log.
    expect(paket.build.files).toContain('Regelwerk.pdf');
  });

  // Das Regelwerk steht bewusst nicht im Repo (.gitignore), in der CI
  // fehlt es also immer — dort liess dieser Teil jeden Lauf scheitern.
  // Lokal, wo gebaut wird, muss es liegen.
  it.skipIf(process.env.CI)('findet das Regelwerk im Projektordner', () => {
    expect(existsSync('Regelwerk.pdf')).toBe(true);
  });

  it('laesst die native Erweiterung aus dem asar heraus', () => {
    // better-sqlite3 laedt eine .node-Datei; aus einem asar-Archiv heraus
    // geht das nicht, sie muss daneben entpackt liegen.
    expect(paket.build.asarUnpack).toContain('**/node_modules/better-sqlite3/**');
  });
});

describe('Native Abhaengigkeit', () => {
  const bessereSqlite = JSON.parse(
    readFileSync('node_modules/better-sqlite3/package.json', 'utf8'),
  );

  it('bringt ein Linux-Prebuild mit, statt uebersetzt zu werden', () => {
    // Ab v13 liefert better-sqlite3 N-API-Prebuilds. Die sind ueber Node-
    // UND Electron-Versionen hinweg ABI-stabil, deshalb steht npmRebuild
    // auf false: der Rebuild-Schritt scheiterte sonst daran, dass das
    // node-abi in electron-builder neuere Electron-Versionen nicht kennt.
    expect(Number(bessereSqlite.version.split('.')[0])).toBeGreaterThanOrEqual(13);
    expect(existsSync('node_modules/better-sqlite3/prebuilds/linux-x64.node')).toBe(true);
    expect(paket.build.npmRebuild).toBe(false);
  });

  it('haelt pdf-parse auf 1.1.1', () => {
    // v2 braucht DOMMatrix/Path2D/ImageData. Die gibt es nur im Renderer,
    // im Hauptprozess sind sie auch unter Electron 44 undefined.
    expect(paket.dependencies['pdf-parse']).toBe('1.1.1');
  });
});
