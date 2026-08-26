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

export const NPC_CATEGORY = Object.freeze({
  STORY: 'Story-NPC',
  ENEMY: 'Gegner',
  VENDOR: 'Händler',
  QUESTGIVER: 'Auftraggeber',
});

export const SKILL_CATEGORIES = Object.freeze(['Wissen', 'Soziales', 'Handeln']);
