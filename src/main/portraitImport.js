// Bildimport für Porträts.
//
// Nutzt Electrons nativeImage — kein zusätzliches Paket nötig. Das Bild
// wird auf Porträtgrösse gebracht, bevor es in die Datenbank geht: eine
// unbearbeitete Handyaufnahme hat gern 4 MB, und zehn davon machen eine
// Kampagne unhandlich, die man laut README einfach kopieren können soll.

import { nativeImage } from 'electron';
import fs from 'node:fs/promises';
import { PORTRAIT_HOEHE, MAX_QUELLE_BYTES, kleinereVariante } from '../shared/portraits.js';

/**
 * Liest eine Bilddatei und macht daraus eine Data-URL in Porträtgrösse.
 *
 * @param {string} pfad
 * @returns {Promise<{dataUrl: string, format: string, bytes: number, quelle: {width: number, height: number}}>}
 * @throws wenn die Datei zu gross, kein Bild oder unlesbar ist
 */
export async function importierePortrait(pfad) {
  const stat = await fs.stat(pfad);
  if (stat.size > MAX_QUELLE_BYTES) {
    throw new Error(`Die Datei ist ${Math.round(stat.size / 1024 / 1024)} MB gross. `
      + `Bitte ein Bild unter ${MAX_QUELLE_BYTES / 1024 / 1024} MB wählen.`);
  }

  const bild = nativeImage.createFromPath(pfad);
  // createFromPath wirft nicht, sondern liefert ein leeres Bild — etwa
  // bei einer umbenannten Textdatei oder einem kaputten Download.
  if (bild.isEmpty()) throw new Error('Die Datei liess sich nicht als Bild lesen.');

  const quelle = bild.getSize();
  // Kleine Bilder nicht künstlich hochrechnen; das sähe nur unscharf aus.
  const fertig = quelle.height > PORTRAIT_HOEHE
    ? bild.resize({ height: PORTRAIT_HOEHE, quality: 'good' })
    : bild;

  return { ...kleinereVariante({ png: fertig.toPNG(), jpeg: fertig.toJPEG(82) }), quelle };
}

/**
 * Liest ein Karten- oder Handout-Bild für die Kampagne. Anders als beim
 * Porträt nur auf eine längste Kante begrenzt: eine Karte soll gezoomt
 * lesbar bleiben.
 *
 * @param {string} pfad
 * @param {number} maxKante längste Kante in Pixeln
 * @returns {Promise<{dataUrl: string, format: string, bytes: number}>}
 */
export async function importiereBild(pfad, maxKante) {
  const stat = await fs.stat(pfad);
  if (stat.size > MAX_QUELLE_BYTES * 2) {
    throw new Error(`Die Datei ist ${Math.round(stat.size / 1024 / 1024)} MB gross. `
      + `Bitte ein Bild unter ${(MAX_QUELLE_BYTES * 2) / 1024 / 1024} MB wählen.`);
  }
  return bildAusPuffer(await fs.readFile(pfad), maxKante);
}

/**
 * Wie importiereBild, aber aus einem Puffer — etwa einem Bild aus dem
 * HTBAH-Wiki. `jpegQualitaet` kleiner für Vorschaubilder.
 * @param {Buffer} puffer
 * @param {number} maxKante längste Kante in Pixeln
 */
export function bildAusPuffer(puffer, maxKante, jpegQualitaet = 85) {
  const bild = nativeImage.createFromBuffer(puffer);
  if (bild.isEmpty()) throw new Error('Die Datei liess sich nicht als Bild lesen.');
  const { width, height } = bild.getSize();
  const fertig = Math.max(width, height) > maxKante
    ? bild.resize(width >= height ? { width: maxKante, quality: 'good' } : { height: maxKante, quality: 'good' })
    : bild;
  return kleinereVariante({ png: fertig.toPNG(), jpeg: fertig.toJPEG(jpegQualitaet) });
}

/** Porträt aus einem Puffer, auf Porträtgrösse gebracht wie importierePortrait. */
export function portraitAusPuffer(puffer) {
  const bild = nativeImage.createFromBuffer(puffer);
  if (bild.isEmpty()) throw new Error('Die Datei liess sich nicht als Bild lesen.');
  const fertig = bild.getSize().height > PORTRAIT_HOEHE ? bild.resize({ height: PORTRAIT_HOEHE, quality: 'good' }) : bild;
  return kleinereVariante({ png: fertig.toPNG(), jpeg: fertig.toJPEG(82) });
}
