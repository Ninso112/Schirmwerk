// Bilder für Karten und Handouts liegen als Data-URL in der Kampagne
// (Tabelle images), damit Export und Sicherung sie mitnehmen. Verwiesen
// wird darauf mit "bild:<id>". Ältere Einträge enthalten noch einen
// Dateipfad; beides muss angezeigt werden können.

export const BILD_PREFIX = 'bild:';

/** Längste Kante nach dem Import je Zweck: Karten bleiben gezoomt scharf. */
export const BILD_KANTE = Object.freeze({ karte: 4096, handout: 2048 });

export const istBildRef = (wert) => typeof wert === 'string' && /^bild:\d+$/.test(wert);

export const bildRef = (id) => `${BILD_PREFIX}${id}`;

export function bildId(wert) {
  return istBildRef(wert) ? Number(wert.slice(BILD_PREFIX.length)) : null;
}

/** Ein Dateipfad aus der Zeit vor der Einbettung (kein Verweis, nicht leer). */
export const istDateipfad = (wert) => typeof wert === 'string' && wert.trim() !== '' && !istBildRef(wert);
