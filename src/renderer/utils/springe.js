// Zu einem Eintrag springen, auch über Tab-Grenzen hinweg. App hört auf
// das Event, wechselt den Tab und setzt das Sprungziel (useSprungziel).

/** Treffer-Typ (wie in der Volltextsuche) → Tab, der ihn verwaltet. */
export const TYPE_TABS = {
  characters: 'characters',
  npcs: 'enemies',
  story_scenes: 'story',
  plot_hooks: 'story',
  locations: 'map',
  sessions: 'log',
  notes: 'log',
  quests: 'story',
  factions: 'story',
  items: 'items',
  // Vorlagen aus dem globalen Bestiarium. Sie liegen nicht in der
  // Kampagnen-Datenbank, werden aber im Gegner-Tab verwaltet.
  enemy_templates: 'enemies',
  // Von der Pinnwand aus: Zufallstabellen leben im Würfel-Tab.
  random_tables: 'dice',
  handouts: 'log',
  clues: 'story',
};

export const SPRUNG_EVENT = 'schirmwerk:springe';

export function springeZu(type, id) {
  window.dispatchEvent(new CustomEvent(SPRUNG_EVENT, { detail: { type, id } }));
}
