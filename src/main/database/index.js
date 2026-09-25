// Öffentliche API der Datenbankschicht; die Logik liegt in den Sub-Modulen.

export {
  initDatabase,
  closeDatabase,
  getDb,
  getActiveCampaign,
  parseJsonFields,
  stringifyJsonFields,
  assertTable,
  dbGetAll,
  dbInsert,
  dbUpdate,
  dbDelete,
  writeChangelog,
  mitQuelle,
} from './_core.js';

export {
  getAllCharacters, createCharacter, updateCharacter, deleteCharacter,
} from './characters.js';

export {
  getAllNpcs, createNpc, updateNpc, deleteNpc,
} from './npcs.js';

export {
  getAllStoryScenes, createScene, updateScene, deleteScene, reorderScenes,
  getAllPlotHooks, createPlotHook, resolvePlotHook, deletePlotHook, reorderPlotHooks,
} from './scenes.js';

export {
  getAllLocations, createLocation, updateLocation, deleteLocation,
} from './locations.js';

export {
  getAllSessions, createSession, updateSession, deleteSession,
} from './sessions.js';

export {
  getAllNotes, createNote, updateNote, deleteNote,
} from './notes.js';

export {
  getAllQuests, createQuest, updateQuest, deleteQuest, reorderQuests,
} from './quests.js';

export {
  getAllFactions, createFaction, updateFaction, deleteFaction, reorderFactions,
} from './factions.js';

export {
  getAllItems, createItem, updateItem, deleteItem,
} from './items.js';

export {
  getAllClues, createClue, updateClue, deleteClue,
} from './clues.js';

export {
  getAllHandouts, createHandout, updateHandout, deleteHandout,
} from './handouts.js';

export {
  getAllChronicle, createChronicleEntry, updateChronicleEntry, deleteChronicleEntry,
} from './chronicle.js';

export {
  getAllRandomTables, createRandomTable, updateRandomTable, deleteRandomTable,
} from './randomTables.js';

export { getCombatState, saveCombatState, deleteCombatState } from './combat.js';
export { getMeta, setMeta } from './meta.js';
export { listMaps, createMap, updateMap, deleteMap } from './maps.js';
export { speichereBild, holeBild, bilderMitDateipfad, bettePfadEin, bildStatistik, entferneVerwaisteBilder } from './images.js';
export { listChatMessages, appendChatMessage, clearChatMessages } from './chat.js';
export { getPortrait, setPortrait, deletePortrait, copyPortrait } from './portraits.js';
export {
  listTemplates, listFacets,
  normalisiereTags, tagsAlsListe,
  createTemplate, updateTemplate, deleteTemplate, closeBestiary, getBestiaryPath, getBestiaryDb,
} from './bestiary.js';
export { appendDiceLog, listDiceLog, clearDiceLog } from './dice.js';
export { globalSearch } from './search.js';
export { buildContext } from './context.js';
export { listChangelog, undoChangelogEntry, redoChangelogEntry, getTableForEntity, zaehleQuelle, undoQuelle, changelogFuerEintrag } from './changelog.js';

export { listeAusKampagne, kopiereAusKampagne } from './uebernahme.js';

export { getAllRuhmeshalle, verabschiede, updateRuhmeshalle, deleteRuhmeshalle, holeZurueck } from './ruhmeshalle.js';
export { listItemVorlagen, createItemVorlage, updateItemVorlage, deleteItemVorlage } from './itemBibliothek.js';
export { spieleVorlageEin } from './vorlage.js';
