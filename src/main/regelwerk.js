// Regelwerk aus Regelwerk.pdf: einmal auslesen, dann für den System-Prompt
// (gekürzt) und die Regelwerk-Suche (vollständig) bereithalten.
//
// Eigenes Modul, damit die Suche (IPC, KI-Werkzeug) nicht am Prompt hängt.
// Der Pfad wird erst beim Laden bestimmt: app.getAppPath() beim Import
// aufzurufen, brach jedes Modul, das diese Datei nur importiert.

import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { app } from 'electron';
import { sucheImText } from '../shared/regelsuche.js';

// Maximale Zeichenanzahl im Prompt. Das Grundregelwerk hat gut 20 000
// Zeichen; bei 18 000 fiel genau der Abschnitt "Kritische Würfe" (Seite 20)
// weg, und die KI kannte die Regel nicht.
const MAX_RULES_CHARS = 30_000;

let volltext = null;

/**
 * Text einer PDF-Datei, mit zusammengezogenen Leerräumen. Auch für den
 * Abenteuer-Import (main.js).
 * @param {Buffer} puffer
 * @returns {Promise<{text: string, numpages: number}>}
 */
export async function pdfText(puffer) {
  // v1.1.1 ist reines JS und CommonJS, deshalb createRequire statt import
  // (zur Versions-Sperre siehe ladeRegelwerk).
  const require = createRequire(import.meta.url);
  const pdfParse = require('pdf-parse');
  const data = await pdfParse(puffer);
  const text = (data.text || '').replace(/  +/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return { text, numpages: data.numpages || 0 };
}

export async function ladeRegelwerk() {
  if (volltext !== null) return volltext;

  // Liegt im Projektstamm, relativ zu app.getAppPath().
  const pdfPfad = path.join(app.getAppPath(), 'Regelwerk.pdf');
  if (!existsSync(pdfPfad)) {
    console.warn('[Regelwerk] Regelwerk.pdf nicht gefunden:', pdfPfad);
    volltext = '';
    return volltext;
  }

  try {
    // pdf-parse ist auf 1.1.1 gepinnt und darf NICHT auf 2.x angehoben
    // werden: v2 nutzt intern ein pdfjs, das die DOM-APIs DOMMatrix,
    // Path2D und ImageData braucht. Die gibt es nur im Renderer — im
    // Hauptprozess sind sie auch unter Electron 44 undefined (nachgemessen),
    // das Parsing schlägt dort mit 'DOMMatrix is not defined' fehl.
    // (Die frühere zweite Sperre, das fehlende process.getBuiltinModule,
    // ist mit Node 24 weggefallen — die DOM-APIs bleiben der Grund.)
    const data = await pdfText(readFileSync(pdfPfad));
    volltext = data.text;
    console.log(`[Regelwerk] ${volltext.length} Zeichen aus ${data.numpages || 0} Seiten gelesen.`);
  } catch (err) {
    console.error('[Regelwerk] PDF-Parsing fehlgeschlagen:', err.message);
    volltext = '';
  }
  return volltext;
}

/** Anfang des Regelwerks für den System-Prompt; leer, solange nichts geladen ist. */
export function regelwerkFuerPrompt() {
  return (volltext || '').slice(0, MAX_RULES_CHARS);
}

/**
 * Durchsucht das ganze Regelwerk, nicht nur den Teil im Prompt.
 * @returns {{verfuegbar: boolean, treffer: Array<{ausschnitt: string, position: number}>}}
 */
export function sucheImRegelwerk(anfrage, optionen) {
  return { verfuegbar: Boolean(volltext), treffer: sucheImText(volltext || '', anfrage, optionen) };
}
