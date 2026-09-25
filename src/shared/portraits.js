// Regeln rund um Porträtbilder.
//
// Die Bilder liegen als Data-URL in der Datenbank, nicht als Pfad im
// Dateisystem. Grund: die App verspricht, dass eine Kampagne genau eine
// Datei ist ("kopieren reicht zum Weitergeben"). Mit Pfaden wären die
// Porträts nach einem Export weg — man sähe leere Rahmen und wüsste
// nicht, warum.
//
// Damit das nicht die Datenbank sprengt, werden die Bilder beim Import
// verkleinert und liegen in einer eigenen Tabelle, die nur beim Öffnen
// eines Bogens gelesen wird. Die Listenansichten fassen sie nie an.

/** Wozu es Porträts gibt. Alles andere wird abgewiesen. */
// hall: verabschiedete Charaktere in der Ruhmeshalle (database/ruhmeshalle.js).
export const PORTRAIT_TYPEN = Object.freeze(['character', 'npc', 'template', 'hall']);

/** Höhe, auf die ein Bild beim Import gebracht wird. */
export const PORTRAIT_HOEHE = 320;

/**
 * Obergrenze für die Quelldatei. Grössere lädt Electron zwar auch, aber
 * jenseits davon ist etwas anderes gemeint als ein Porträt — ein Scan,
 * ein Screenshot einer ganzen Karte.
 */
export const MAX_QUELLE_BYTES = 20 * 1024 * 1024;

export function istPortraitTyp(typ) {
  return PORTRAIT_TYPEN.includes(typ);
}

/**
 * Prüft eine Data-URL, bevor sie in die Datenbank geht oder aus ihr in
 * ein <img> gerendert wird.
 *
 * Ohne diese Prüfung liesse sich über eine manipulierte Datenbank eine
 * beliebige URL in den Renderer schleusen. Die CSP erlaubt zwar nur
 * 'self', data: und file:, aber eine data:text/html-URL im img-src wäre
 * unnötiges Risiko.
 */
export function istBildDataUrl(wert) {
  return typeof wert === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(wert);
}

/**
 * Wählt zwischen PNG und JPEG das kleinere Ergebnis.
 *
 * Fotos werden als JPEG deutlich kleiner, gezeichnete Porträts mit
 * wenigen Farben als PNG. Statt eine Annahme zu treffen, welches der
 * beiden Fälle vorliegt, werden beide erzeugt und das kleinere genommen.
 *
 * @param {{png: Uint8Array, jpeg: Uint8Array}} varianten
 * @returns {{dataUrl: string, format: 'png'|'jpeg', bytes: number}}
 */
export function kleinereVariante({ png, jpeg }) {
  const nutzePng = png && (!jpeg || png.length <= jpeg.length);
  const daten = nutzePng ? png : jpeg;
  const format = nutzePng ? 'png' : 'jpeg';
  return {
    dataUrl: `data:image/${format};base64,${Buffer.from(daten).toString('base64')}`,
    format,
    bytes: daten.length,
  };
}
