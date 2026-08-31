#!/usr/bin/env node
// Wrapper fuer `npm run dev`: startet Vite, liest den Port aus dem
// Vite-Log, und uebergibt ihn an Electron via SCHIRMWERK_VITE_PORT.

import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

const args = process.argv.slice(2);
const showHelp = args.includes('--help') || args.includes('-h');

if (showHelp) {
  console.log('Verwendung: npm run dev');
  console.log('Startet Vite + Electron, mit automatischer Port-Erkennung.');
  process.exit(0);
}

const port = process.env.SCHIRMWERK_VITE_PORT || '5173';
const url = `http://localhost:${port}`;

console.log(`[Schirmwerk] Starte Vite + Electron (Ziel: ${url})`);

// Vite starten
const vite = spawn('npx', ['vite'], {
  stdio: ['ignore', 'pipe', 'inherit'],
  env: { ...process.env, FORCE_COLOR: '1' },
});

// Vite-Log lesen, um den Port zu finden
const viteLines = createInterface({ input: vite.stdout });
let detectedPort = null;
viteLines.on('line', (line) => {
  // Vite loggt "Local: http://localhost:NNNN/"
  const match = line.match(/Local:\s+http:\/\/localhost:(\d+)/);
  if (match) {
    detectedPort = match[1];
    console.log(`[Schirmwerk] Vite laeuft auf Port ${detectedPort}`);
    // Starte Electron mit dem erkannten Port
    const electron = spawn('npx', ['electron', '.'], {
      stdio: 'inherit',
      env: {
        ...process.env,
        NODE_ENV: 'development',
        SCHIRMWERK_VITE_PORT: detectedPort,
        ELECTRON_ENABLE_LOGGING: '1',
      },
    });
    electron.on('exit', (code) => {
      vite.kill('SIGTERM');
      process.exit(code || 0);
    });
  }
  process.stdout.write(line + '\n');
});

vite.on('exit', (code) => {
  process.exit(code || 0);
});

process.on('SIGTERM', () => {
  vite.kill('SIGTERM');
  process.exit(0);
});
process.on('SIGINT', () => {
  vite.kill('SIGINT');
  process.exit(0);
});
