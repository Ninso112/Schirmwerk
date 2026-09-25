// Stimmung einer Szene fürs Spielerfenster (story_scenes.mood). Nur
// CSS-Klassen — was davon wie aussieht, steht in styles/player.css.

export const STIMMUNGEN = Object.freeze(['nacht', 'feuer', 'wasser', 'wald', 'nebel', 'gruft', 'sturm']);

/** Gültige Stimmung oder '' (keine). */
export const stimmungVon = (wert) => (STIMMUNGEN.includes(wert) ? wert : '');
