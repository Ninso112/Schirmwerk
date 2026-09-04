// Zentrale Re-Exports für Rückwärtskompatibilität.
// Bestehende Imports `from './database.js'` funktionieren weiterhin,
// aber die Logik liegt jetzt in Sub-Modulen.

export {
  initDatabase,
  closeDatabase,
  getDb,
  getActiveCampaign,
  parseJsonFields,
  stringifyJsonFields,
  assertTable,
  dbGetAll,
  dbGetById,
  dbInsert,
  dbUpdate,
  dbDelete,
  writeChangelog,
} from './_core.js';

export {
  getAllCharacters, getCharacterById, createCharacter, updateCharacter, deleteCharacter,
} from './characters.js';

export {
  getAllNpcs, getNpcById, createNpc, updateNpc, deleteNpc,
} from './npcs.js';

export {
  getAllStoryScenes, getSceneById, createScene, updateScene, deleteScene,
  getAllPlotHooks, createPlotHook, resolvePlotHook, deletePlotHook,
} from './scenes.js';

export {
  getAllLocations, getLocationById, createLocation, updateLocation, deleteLocation,
} from './locations.js';

export {
  getAllSessions, getSessionById, createSession, updateSession, deleteSession,
} from './sessions.js';

export {
  getAllNotes, getNoteById, createNote, updateNote, deleteNote,
} from './notes.js';

export {
  getAllQuests, getQuestById, createQuest, updateQuest, deleteQuest,
} from './quests.js';

export {
  getAllFactions, getFactionById, createFaction, updateFaction, deleteFaction,
} from './factions.js';

export {
  getAllItems, getItemById, createItem, updateItem, deleteItem,
} from './items.js';

export { getCombatState, saveCombatState, deleteCombatState } from './combat.js';
export { getMeta, setMeta } from './meta.js';
export { listChatMessages, appendChatMessage, clearChatMessages } from './chat.js';
export { getPortrait, setPortrait, deletePortrait, copyPortrait } from './portraits.js';
export {
  listTemplates, listSettings, listSpecies, listFacets, getTemplate,
  normalisiereTags, tagsAlsListe,
  createTemplate, updateTemplate, deleteTemplate, closeBestiary, getBestiaryPath,
} from './bestiary.js';
export { appendDiceLog, listDiceLog, clearDiceLog } from './dice.js';
export { globalSearch } from './search.js';
export { buildContext } from './context.js';
export { listChangelog, undoChangelogEntry, getTableForEntity } from './changelog.js';
