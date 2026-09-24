// Pinnwand: angeheftete Einträge der Kampagne, griffbereit neben dem Chat.
// Gespeichert als [{type, id}] in campaign_meta.pinboard; type ist der
// Treffer-Typ der Suche (npcs, locations, …) oder random_tables.

export const PINNWAND_META_KEY = 'pinboard';

export const PIN_TYPEN = [
  'characters', 'npcs', 'locations', 'story_scenes', 'quests',
  'factions', 'items', 'notes', 'random_tables', 'handouts', 'clues',
];

// Mehr passt ohnehin nicht sinnvoll auf einen Spickzettel.
export const MAX_PINS = 30;

export function lesePins(roh) {
  let liste = [];
  try { liste = typeof roh === 'string' && roh ? JSON.parse(roh) : []; } catch { liste = []; }
  const gesehen = new Set();
  return (Array.isArray(liste) ? liste : [])
    .filter((p) => p && PIN_TYPEN.includes(p.type) && Number.isInteger(p.id))
    .filter((p) => !gesehen.has(`${p.type}:${p.id}`) && gesehen.add(`${p.type}:${p.id}`))
    .map((p) => ({ type: p.type, id: p.id }))
    .slice(0, MAX_PINS);
}

export const istAngeheftet = (pins, type, id) => pins.some((p) => p.type === type && p.id === id);

/** Heftet an oder ab; Neues kommt nach oben. */
export function umschalten(pins, type, id) {
  if (istAngeheftet(pins, type, id)) return pins.filter((p) => !(p.type === type && p.id === id));
  return [{ type, id }, ...pins].slice(0, MAX_PINS);
}
