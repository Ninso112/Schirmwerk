// Geteilte Konfigurations-Konstanten für Main- und Renderer-Prozess.

export const SCENE_STATUS = Object.freeze({
  PLANNED: 'Geplant',
  ACTIVE: 'Aktiv',
  DONE: 'Abgeschlossen',
  SKIPPED: 'Übersprungen',
});

export const SCENE_STATUSES = Object.freeze([
  SCENE_STATUS.PLANNED,
  SCENE_STATUS.ACTIVE,
  SCENE_STATUS.DONE,
  SCENE_STATUS.SKIPPED,
]);

export const QUEST_STATUS = Object.freeze({
  ACTIVE: 'Aktiv',
  COMPLETED: 'Abgeschlossen',
  FAILED: 'Fehlgeschlagen',
  PAUSED: 'Pausiert',
});

export const QUEST_STATUSES = Object.freeze([
  QUEST_STATUS.ACTIVE,
  QUEST_STATUS.COMPLETED,
  QUEST_STATUS.FAILED,
  QUEST_STATUS.PAUSED,
]);

export const NPC_DISPOSITION = Object.freeze({
  FRIENDLY: 'Freundlich',
  NEUTRAL: 'Neutral',
  HOSTILE: 'Feindlich',
  UNKNOWN: 'Unbekannt',
});

export const NPC_DISPOSITIONS = Object.freeze([
  NPC_DISPOSITION.FRIENDLY,
  NPC_DISPOSITION.NEUTRAL,
  NPC_DISPOSITION.HOSTILE,
  NPC_DISPOSITION.UNKNOWN,
]);

// 'Händler' und 'Auftraggeber' standen hier früher ebenfalls, kamen aber
// weder in der NPC-Maske noch im Tool-Schema noch im CSS vor: so
// kategorisierte NPCs waren nicht filterbar und bekamen kein Badge.
export const NPC_CATEGORY = Object.freeze({
  STORY: 'Story-NPC',
  ENEMY: 'Gegner',
  EXTRA: 'Statist',
});

export const NPC_CATEGORIES = Object.freeze([
  NPC_CATEGORY.STORY,
  NPC_CATEGORY.ENEMY,
  NPC_CATEGORY.EXTRA,
]);

export const SKILL_CATEGORIES = Object.freeze(['Wissen', 'Soziales', 'Handeln']);

export const QUEST_PRIORITIES = Object.freeze(['Niedrig', 'Normal', 'Kritisch']);

export const ITEM_CATEGORIES = Object.freeze([
  'Waffe', 'Rüstung', 'Ausrüstung', 'Verbrauchsgut',
  'Schriftstück', 'Wertgegenstand', 'Sonstiges',
]);

export const ITEM_RARITIES = Object.freeze([
  'Gewöhnlich', 'Ungewöhnlich', 'Selten', 'Einzigartig',
]);

// Bestiarium: Schwierigkeitsgrade einer Gegner-Vorlage.
export const TEMPLATE_DIFFICULTIES = Object.freeze([
  'Harmlos', 'Leicht', 'Mittel', 'Schwer', 'Tödlich',
]);

// Vorschläge für das Setting einer Vorlage. Bewusst nur Vorschläge:
// das Feld ist freier Text, damit eigene Welten ("Ravenna", "Die Tiefe")
// genauso möglich sind. Die Filterleiste baut sich aus den tatsächlich
// vergebenen Werten auf, nicht aus dieser Liste.
export const SETTING_SUGGESTIONS = Object.freeze([
  'Allgemein', 'Fantasy', 'Mittelalter', 'Gegenwart', 'Horror',
  'Science-Fiction', 'Cyberpunk', 'Endzeit', 'Steampunk', 'Western',
]);

// Vorschläge für die Gattung einer Vorlage — was für ein Wesen ist das?
// Zweites, vom Setting unabhängiges Merkmal: ein Ork kann in Fantasy wie
// in der Endzeit vorkommen, ein Mensch in jedem Setting. Ebenfalls freier
// Text; die Filterleiste baut sich aus den vergebenen Werten auf.
export const SPECIES_SUGGESTIONS = Object.freeze([
  'Mensch', 'Ork', 'Elf', 'Zwerg', 'Tier', 'Bestie', 'Untot',
  'Dämon', 'Konstrukt', 'Roboter', 'Mutant', 'Pflanze', 'Geist', 'Unbekannt',
]);

// Rolle im Kampf. Das Merkmal, nach dem beim Encounter-Bau tatsächlich
// gesucht wird: "ein Anführer und fünf Handlanger".
export const COMBAT_ROLE_SUGGESTIONS = Object.freeze([
  'Anführer', 'Handlanger', 'Nahkämpfer', 'Schütze', 'Späher',
  'Bestie', 'Unterstützer', 'Belagerer', 'Unbestimmt',
]);

// Wo das Wesen zu Hause ist — verbindet das Bestiarium mit den Orten.
export const ENVIRONMENT_SUGGESTIONS = Object.freeze([
  'Überall', 'Stadt', 'Wald', 'Gebirge', 'Untergrund', 'Wasser',
  'Sumpf', 'Wüste', 'Ödland', 'Ruinen', 'Innenräume',
]);

// Wie viele davon üblicherweise auftreten. Freier Text, damit auch
// Angaben wie "3–6" möglich sind.
export const OCCURRENCE_SUGGESTIONS = Object.freeze([
  'Einzelgänger', 'Paar', 'Kleine Gruppe', 'Rudel', 'Horde',
]);

export const FACTION_ALIGNMENTS = Object.freeze(['Gut', 'Neutral', 'Böse', 'Unbekannt']);

export const LOCATION_TYPES = Object.freeze([
  'Ort', 'Stadt', 'Dorf', 'Dungeon', 'Wildnis',
  'Gebäude', 'Taverne', 'Burg', 'Ruine', 'Sonstiges',
]);

// Maximale Werkzeug-Durchläufe pro KI-Antwort. Liegt hier, damit sowohl der
// Chat-Loop als auch der System-Prompt dieselbe Zahl nennen können, ohne
// dass ein Zirkel-Import entsteht.
export const MAX_TOOL_ITERATIONS = 5;

// Wie viele Nachrichten des Chatverlaufs das Modell je Anfrage sieht.
// Gespeichert werden bis zu 500 (database/chat.js); alle mitzuschicken
// liess jede Anfrage über einen Spielabend immer teurer werden, bis zum
// Kontextlimit des Modells.
export const MAX_VERLAUF_NACHRICHTEN = 40;

/**
 * Standard-Tastenkürzel (Strg + Taste, als KeyboardEvent.code). Einzige
 * Quelle für Einstellungen, App und Hotkey-Editor — vorher an vier
 * Stellen gepflegt.
 */
export const HOTKEY_DEFAULTS = Object.freeze({
  tabPrefix: 'Digit', // Strg+1..N für Tab-Wechsel
  search: 'KeyF', // Volltextsuche
  combat: 'KeyK', // Kampf-Tracker
  undo: 'KeyZ', // Rückgängig (mit Shift: Wiederholen)
  palette: 'KeyP', // Befehlspalette
  xCard: 'KeyX', // X-Karte im Spielerfenster zeigen/aufheben
  quickNote: 'KeyN', // Schnellnotiz für das Sitzungsprotokoll
});

/**
 * Heutiges Datum als JJJJ-MM-TT in Ortszeit. toISOString() liefert UTC:
 * in Deutschland stand zwischen Mitternacht und 1 bzw. 2 Uhr der Vortag
 * im Sitzungsprotokoll und beim Enthüllen eines Hinweises.
 */
export function heuteLokal(jetzt = new Date()) {
  const zwei = (n) => String(n).padStart(2, '0');
  return `${jetzt.getFullYear()}-${zwei(jetzt.getMonth() + 1)}-${zwei(jetzt.getDate())}`;
}
