import { app, BrowserWindow, Menu, ipcMain, dialog, shell } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { sendChatMessage, getModels } from './api.js';
import { getPublicSettings, loadSettings, saveSettings, resetSettings, setLastCampaign, getLastCampaign } from './settings.js';
import { initSystemPrompt } from './systemPrompt.js';
import { sucheImRegelwerk, pdfText } from './regelwerk.js';
import { ITEM_FILTER_META_KEY, leseItemFilter } from '../shared/tags.js';
import {
  initDatabase,
  closeDatabase,
  getDb,
  getActiveCampaign,
  getAllCharacters, createCharacter, updateCharacter, deleteCharacter,
  getAllRuhmeshalle, verabschiede, updateRuhmeshalle, deleteRuhmeshalle, holeZurueck,
  listItemVorlagen, createItemVorlage, updateItemVorlage, deleteItemVorlage, spieleVorlageEin,
  getAllNpcs, createNpc, updateNpc, deleteNpc,
  getAllStoryScenes, createScene, updateScene, deleteScene, reorderScenes,
  getAllPlotHooks, createPlotHook, resolvePlotHook, deletePlotHook, reorderPlotHooks,
  getAllLocations, createLocation, updateLocation, deleteLocation,
  getAllSessions, createSession, updateSession, deleteSession,
  getAllNotes, createNote, updateNote, deleteNote,
  getAllQuests, createQuest, updateQuest, deleteQuest, reorderQuests,
  getAllFactions, createFaction, updateFaction, deleteFaction, reorderFactions,
  getAllItems, createItem, updateItem, deleteItem,
  getAllRandomTables, createRandomTable, updateRandomTable, deleteRandomTable,
  getAllChronicle, createChronicleEntry, updateChronicleEntry, deleteChronicleEntry,
  getAllHandouts, createHandout, updateHandout, deleteHandout,
  getAllClues, createClue, updateClue, deleteClue,
  buildContext,
  globalSearch,
  getCombatState,
  saveCombatState,
  deleteCombatState,
  appendDiceLog,
  listDiceLog,
  clearDiceLog,
  listChangelog,
  undoChangelogEntry,
  redoChangelogEntry,
  zaehleQuelle,
  undoQuelle,
  changelogFuerEintrag,
  getMeta,
  setMeta,
  listMaps,
  speichereBild,
  holeBild,
  bilderMitDateipfad,
  bettePfadEin,
  bildStatistik,
  entferneVerwaisteBilder,
  listeAusKampagne,
  kopiereAusKampagne,
  createMap,
  updateMap,
  deleteMap,
  listChatMessages,
  appendChatMessage,
  clearChatMessages,
  getPortrait,
  setPortrait,
  deletePortrait,
  copyPortrait,
  listTemplates,
  listFacets,
  getBestiaryPath,
  getBestiaryDb,
  createTemplate,
  updateTemplate,
  deleteTemplate,
  closeBestiary,
} from './database/index.js';
import { WRITE_TOOLS, getToolHumanDescription } from '../shared/tools.js';
import { prepareChatRequest, runChatLoop, apiOptionen } from './chatOrchestrator.js';
import { listCampaigns, createCampaign, exportCampaign, importCampaign, deleteCampaign, createBackup, listBackups, pruneBackups, restoreBackup, createBestiaryBackup, restoreBestiaryBackup, BESTIARY_BACKUP_NAME, sanitizeName, oeffneKampagneLesend, kampagnenGroesse } from './filemanager.js';
import { swallowError } from './logger.js';
import { BILD_KANTE, bildRef, bildId } from '../shared/bilder.js';
import { registriereAnfrage, beendeAnfrage, brecheAnfrageAb, brecheAlleAnfragenAb } from './laufendeAnfragen.js';
import { listeWikiAbenteuer, ladeWikiAbenteuer, ladeWikiBild } from './wikiAbenteuer.js';
import { istEigeneSeite } from './navigation.js';
import { pathToFileURL } from 'node:url';

const isDev = process.env.NODE_ENV === 'development';

// Die Chromium-Sandbox braucht unter Linux unprivilegierte User-Namespaces
// (ein AppImage kann das SUID-Hilfsprogramm nicht nutzen). Wo das System
// sie sperrt — etwa Ubuntu ab 24.04 per AppArmor — startet Electron sonst
// gar nicht. Früher wurde die Sandbox deshalb überall abgeschaltet; jetzt
// nur noch dort, wo sie tatsächlich nicht laufen kann.
if (process.platform === 'linux' && !userNamespacesVerfuegbar()) {
  console.warn('[Schirmwerk] Keine User-Namespaces verfügbar — starte ohne Sandbox.');
  app.commandLine.appendSwitch('no-sandbox');
}

function userNamespacesVerfuegbar() {
  const lies = (datei) => {
    try { return fs.readFileSync(datei, 'utf8').trim(); } catch { return null; }
  };
  if (lies('/proc/sys/kernel/unprivileged_userns_clone') === '0') return false;
  if (lies('/proc/sys/kernel/apparmor_restrict_unprivileged_userns') === '1') return false;
  if (lies('/proc/sys/user/max_user_namespaces') === '0') return false;
  return true;
}

// Verzeichnis der Hauptprozess-Module (für preload.cjs, assets).
// app.getAppPath() zeigt im Dev auf das Projekt-Root, in der Packaged-App auf resources/app/.
const mainDir = path.join(app.getAppPath(), 'src', 'main');

let mainWindow;
let playerWindow;

/**
 * Die offene Verbindung, falls `name` die aktive Kampagne ist. Backup und
 * Export brauchen sie, um den WAL-Inhalt mitzunehmen (siehe filemanager).
 */
function offeneDbFuer(name) {
  try {
    return sanitizeName(name, 'Kampagnenname') === getActiveCampaign() ? getDb() : null;
  } catch {
    return null;
  }
}

// Vite läuft möglicherweise auf einem anderen Port (5173 belegt).
// Wir lesen den Port aus einer ENV-Variable oder nutzen 5173 als Default.
const vitePort = process.env.SCHIRMWERK_VITE_PORT || '5173';
const devOrigin = `http://localhost:${vitePort}`;
const rendererDatei = () => path.join(app.getAppPath(), 'dist/renderer/index.html');

function createAppMenu() {
  const template = [
    {
      label: 'Datei',
      submenu: [
        {
          label: 'Beenden',
          accelerator: process.platform === 'darwin' ? 'Cmd+Q' : 'Ctrl+Q',
          click: () => {
            app.quit();
          },
        },
      ],
    },
    {
      label: 'Kampagne',
      submenu: [
        {
          label: 'Neue Kampagne',
          click: () => {
            mainWindow?.webContents?.send('campaign:new');
          },
        },
        {
          label: 'Kampagne öffnen',
          click: () => {
            mainWindow?.webContents?.send('campaign:open');
          },
        },
      ],
    },
    {
      label: 'Einstellungen',
      submenu: [
        {
          label: 'Einstellungen öffnen',
          accelerator: process.platform === 'darwin' ? 'Cmd+,' : 'Ctrl+,',
          click: () => {
            mainWindow?.webContents?.send('app:openSettings');
          },
        },
      ],
    },
    {
      label: 'Hilfe',
      submenu: [
        {
          label: 'Über Schirmwerk',
          click: () => {
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Über Schirmwerk',
              message: 'Schirmwerk',
              detail: `HTBAH Spielleitungs-Assistent\nVersion ${app.getVersion()}`,
              buttons: ['OK'],
            });
          },
        },
      ],
    },
  ];

  const menu = Menu.buildFromTemplate(template);
  Menu.setApplicationMenu(menu);
}

/**
 * Öffnet eine Kampagne: DB umschalten, Auswahl persistieren, Renderer
 * informieren. Die Aufrufstellen (wechseln, anlegen, importieren, löschen)
 * liefen vorher jeweils eigenständig — dabei fehlte überall das Merken
 * der Auswahl.
 */
/**
 * Karten und Handouts, die noch auf eine Datei zeigen, in die Kampagne
 * übernehmen — sonst fehlen die Bilder nach Export oder Sicherung auf
 * einem anderen Rechner. Fehlt die Datei, bleibt der Pfad stehen.
 */
async function bettetBilderEin() {
  let offen = [];
  try { offen = bilderMitDateipfad(); } catch (err) { swallowError(err, 'bilder:liste'); return; }
  if (offen.length === 0) return;
  const { importiereBild } = await import('./portraitImport.js');
  for (const { tabelle, id, image_path: pfad } of offen) {
    try {
      const bild = await importiereBild(pfad, tabelle === 'maps' ? BILD_KANTE.karte : BILD_KANTE.handout);
      bettePfadEin(tabelle, id, speichereBild(bild.dataUrl));
    } catch (err) {
      swallowError(err, `bilder:einbetten:${tabelle}:${id}`);
    }
  }
}

/** @param {{vorlage?: string}} [optionen] vorlage: nur für eine frisch angelegte Kampagne */
async function activateCampaign(name, { vorlage } = {}) {
  // Kein closeDatabase() vorab: initDatabase schliesst die alte Kampagne
  // erst, wenn die neue sicher offen ist. Scheitert sie, bleibt die alte.
  initDatabase(name);
  // Vor campaign:switched — sonst lädt die Oberfläche die leere Kampagne.
  if (vorlage) spieleVorlageEin(vorlage);
  // Laufende KI-Antworten gehören zur alten Kampagne: ihre Werkzeuge
  // schrieben sonst in die neue, und die Antwort landete in deren Verlauf.
  brecheAlleAnfragenAb();
  await bettetBilderEin();
  try {
    await setLastCampaign(name);
  } catch (err) {
    swallowError(err, 'activateCampaign:persist');
  }
  mainWindow?.webContents?.send('campaign:switched', name);
  // Auch das Spielerfenster: sein Bild-Cache gehört zur alten Kampagne.
  if (playerWindow && !playerWindow.isDestroyed()) playerWindow.webContents.send('campaign:switched', name);
  return name;
}

// Kanäle, die nur lesen. Alles andere gilt als schreibend und stösst das
// Spielerfenster an.
//
// Die Richtung ist Absicht: wer einen Kanal hinzufügt und ihn hier nicht
// einträgt, erzeugt ein überflüssiges Neuladen — harmlos. Andersherum
// (Liste der schreibenden Kanäle) würde ein vergessener Eintrag der
// Gruppe still ein veraltetes Bild zeigen. Deshalb der Umweg über die
// Negativliste.
const NUR_LESENDE_KANAELE = new Set([
  'settings:get', 'settings:testConnection', 'settings:getModels', 'rules:search',
  'characters:getAll', 'npcs:getAll', 'story:getAll', 'plotHooks:getAll',
  'locations:getAll', 'sessions:getAll', 'notes:getAll', 'quests:getAll',
  'factions:getAll', 'hall:getAll', 'itemLibrary:list', 'items:getAll', 'randomTables:getAll', 'maps:getAll', 'chronicle:getAll', 'handouts:getAll', 'clues:getAll',
  // Das Chatfenster fragt den Kontext alle 30 Sekunden ab. Ohne diesen
  // Eintrag lud das Spielerfenster jedes Mal komplett neu.
  'context:build',
  'combat:load',
  'meta:get',
  'diceLog:list',
  'changelog:getAll', 'changelog:forEntry',
  'campaign:list', 'campaign:getActive', 'campaign:stats', 'campaign:listFrom',
  'chat:history',
  'bestiary:list', 'bestiary:facets', 'bestiary:backups',
  'portrait:get', 'portrait:getMany', 'images:get',
  'player:isOpen',
  'search:global',
  'backups:list',
  'dialog:openFile',
  'adventure:open',
  'wiki:adventures', 'wiki:adventure', 'wiki:imagePreview',
  'tool:confirmResponse',
  'chat:abort',
]);

const ABENTEUER_MAX_BYTES = 50 * 1024 * 1024;

function registerIpcHandlers() {
  // Pending-Bestätigungen (requestId → resolve-Funktion)
  const pendingConfirms = new Map();

  // Jeder Handler läuft durch diesen Wrapper. Der eine Ort, an dem sich
  // das Spielerfenster nicht "vergessen" lässt — die 99 Registrierungen
  // unten bleiben unverändert und müssen nichts davon wissen.
  const rohesHandle = ipcMain.handle.bind(ipcMain);
  ipcMain.handle = (kanal, behandler) =>
    rohesHandle(kanal, async (event, ...args) => {
      const ergebnis = await behandler(event, ...args);
      // Erst nach erfolgreichem Durchlauf: eine geworfene Ausnahme hat
      // nichts geändert, wovon das Spielerfenster wissen müsste.
      if (!NUR_LESENDE_KANAELE.has(kanal)) benachrichtigeSpielerfenster(kanal);
      return ergebnis;
    });

  ipcMain.handle('tool:confirmResponse', (_e, { requestId, approved }) => {
    const entry = pendingConfirms.get(requestId);
    if (entry) {
      pendingConfirms.delete(requestId);
      clearTimeout(entry.timeoutId);
      entry.resolve(Boolean(approved));
    }
  });

  async function requestConfirmation(senderWebContents, toolName, toolArgs, signal) {
    const requestId = `confirm-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const humanDescription = getToolHumanDescription(toolName, toolArgs);
    return new Promise((resolve) => {
      // Timeout nach 120 Sekunden → auto-ablehnen
      const timeoutId = setTimeout(() => {
        if (pendingConfirms.has(requestId)) {
          pendingConfirms.delete(requestId);
          resolve(false);
        }
      }, 120_000);
      pendingConfirms.set(requestId, { resolve, timeoutId });
      // Abbruch (Knopf, Kampagnenwechsel) beendet auch die Rückfrage.
      // Vorher wartete die Anfrage bis zu zwei Minuten auf eine Antwort,
      // und der Dialog blieb offen.
      signal?.addEventListener('abort', () => {
        if (!pendingConfirms.has(requestId)) return;
        pendingConfirms.delete(requestId);
        clearTimeout(timeoutId);
        resolve(false);
        if (!senderWebContents.isDestroyed?.()) senderWebContents.send('tool:confirmCancel', { requestId });
      }, { once: true });
      senderWebContents.send('tool:confirmRequest', {
        requestId,
        toolName,
        toolArgs,
        isWrite: WRITE_TOOLS.has(toolName),
        humanDescription,
      });
    });
  }

  ipcMain.handle('settings:get', () => getPublicSettings());

  // Beide können das Backup-Intervall ändern.
  ipcMain.handle('settings:set', async (_event, payload) => {
    const ergebnis = await saveSettings(payload);
    scheduleAutoBackup();
    return ergebnis;
  });

  ipcMain.handle('settings:reset', async () => {
    const ergebnis = await resetSettings();
    scheduleAutoBackup();
    return ergebnis;
  });

  ipcMain.handle('settings:testConnection', async (_event, payload) => {
    const { apiKey, model, temperature, maxTokens, apiBackend, ollamaEndpoint } =
      apiOptionen(payload && typeof payload === 'object' ? payload : {});

    const startedAt = Date.now();
    const result = await sendChatMessage(
      [
        { role: 'user', content: 'Bitte antworte mit genau einem Wort: OK' },
      ],
      undefined,
      model,
      temperature,
      Math.min(maxTokens, 128),
      { stream: false, apiKey, apiBackend, ollamaEndpoint },
    );
    const content = result?.content ?? result ?? '';

    return {
      ok: true,
      latencyMs: Date.now() - startedAt,
      model,
      preview: typeof content === 'string' ? content.slice(0, 120) : '',
    };
  });

  ipcMain.handle('settings:getModels', async (_event, payload) =>
    getModels(apiOptionen(payload && typeof payload === 'object' ? payload : {})));

  // Datei-Dialoge
  ipcMain.handle('dialog:openFile', async (_e, options = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || 'Datei öffnen',
      filters: options.filters || [{ name: 'Alle Dateien', extensions: ['*'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  // Kaufabenteuer für den Import: Die Datei wählt der Hauptprozess selbst,
  // der Renderer bekommt nur den Text — kein Pfad kommt von aussen.
  ipcMain.handle('adventure:open', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Abenteuer öffnen',
      filters: [{ name: 'Abenteuer', extensions: ['pdf', 'md', 'txt'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    const datei = result.filePaths[0];
    if (fs.statSync(datei).size > ABENTEUER_MAX_BYTES) throw new Error('Die Datei ist grösser als 50 MB.');
    const puffer = fs.readFileSync(datei);
    const text = path.extname(datei).toLowerCase() === '.pdf'
      ? (await pdfText(puffer)).text
      : puffer.toString('utf8');
    return { name: path.basename(datei), text };
  });

  // Fertige Abenteuer aus dem HTBAH-Wiki (wikiAbenteuer.js). Der Renderer
  // schickt nur den Titel; die Adresse steht fest im Hauptprozess.
  ipcMain.handle('wiki:adventures', () => listeWikiAbenteuer());
  ipcMain.handle('wiki:adventure', (_e, titel) => ladeWikiAbenteuer(titel));
  // Vorschau als Data-URL: die CSP lässt keine fremden Bildadressen zu.
  ipcMain.handle('wiki:imagePreview', async (_e, name) => {
    const { bildAusPuffer } = await import('./portraitImport.js');
    return bildAusPuffer(await ladeWikiBild(name), 200, 70).dataUrl;
  });
  // Ein Wiki-Bild in die Kampagne: als Handout, Karte oder NSC-Porträt.
  ipcMain.handle('wiki:imageImport', async (_e, { name, ziel, npcId, abenteuer } = {}) => {
    const { bildAusPuffer, portraitAusPuffer } = await import('./portraitImport.js');
    const puffer = await ladeWikiBild(name);
    const titel = String(name).replace(/\.[^.]+$/, '');
    if (ziel === 'portrait') {
      if (!Number.isInteger(npcId) || !getAllNpcs().some((n) => n.id === npcId)) throw new Error('NSC nicht gefunden.');
      setPortrait('npc', npcId, portraitAusPuffer(puffer).dataUrl);
      return { ok: true };
    }
    if (ziel === 'karte') {
      return { ok: true, id: createMap({ name: titel, image_path: bildRef(speichereBild(bildAusPuffer(puffer, BILD_KANTE.karte).dataUrl)) }) };
    }
    if (ziel !== 'handout') throw new Error(`Unbekanntes Ziel: ${ziel}`);
    // Quelle im Text: Namensnennung nach CC BY-NC-SA.
    const quelle = `Aus dem HTBAH-Wiki${abenteuer ? ` („${String(abenteuer).slice(0, 200)}“)` : ''}: https://howtobeahero.de/index.php?title=${encodeURIComponent(`Datei:${name}`.replace(/ /g, '_'))}`;
    const ref = bildRef(speichereBild(bildAusPuffer(puffer, BILD_KANTE.handout).dataUrl));
    return { ok: true, id: createHandout({ title: titel, text: quelle, image_path: ref }) };
  });

  // --- Charakter-Handler ---
  ipcMain.handle('characters:getAll', () => getAllCharacters());
  ipcMain.handle('characters:create', (_e, data) => createCharacter(data));
  ipcMain.handle('characters:update', (_e, { id, data }) => updateCharacter(id, data));
  ipcMain.handle('characters:delete', (_e, id) => deleteCharacter(id));

  // --- Gegenstands-Bibliothek (global, liegt beim Bestiarium) ---
  // Mit filter: nur, was in die offene Kampagne passt (Gegenstands-Filter).
  ipcMain.handle('itemLibrary:list', (_e, { suche = '', gefiltert = false } = {}) => listItemVorlagen({
    suche, filter: gefiltert ? leseItemFilter(getMeta(ITEM_FILTER_META_KEY)) : null,
  }));
  ipcMain.handle('itemLibrary:create', (_e, data) => createItemVorlage(data));
  ipcMain.handle('itemLibrary:update', (_e, { id, data }) => updateItemVorlage(id, data));
  ipcMain.handle('itemLibrary:delete', (_e, id) => deleteItemVorlage(id));

  // --- Ruhmeshalle ---
  ipcMain.handle('hall:getAll', () => getAllRuhmeshalle());
  ipcMain.handle('hall:farewell', (_e, { id, data }) => verabschiede(id, data));
  ipcMain.handle('hall:update', (_e, { id, data }) => updateRuhmeshalle(id, data));
  ipcMain.handle('hall:delete', (_e, id) => deleteRuhmeshalle(id));
  ipcMain.handle('hall:restore', (_e, id) => holeZurueck(id));

  // --- NPC-Handler ---
  ipcMain.handle('npcs:getAll', (_e, filters) => getAllNpcs(filters || {}));
  ipcMain.handle('npcs:create', (_e, data) => createNpc(data));
  ipcMain.handle('npcs:update', (_e, { id, data }) => updateNpc(id, data));
  ipcMain.handle('npcs:delete', (_e, id) => deleteNpc(id));

  // --- Story-Handler ---
  ipcMain.handle('story:getAll', (_e, filters) => getAllStoryScenes(filters || {}));
  ipcMain.handle('story:create', (_e, data) => createScene(data));
  ipcMain.handle('story:update', (_e, { id, data }) => updateScene(id, data));
  ipcMain.handle('story:delete', (_e, id) => deleteScene(id));
  ipcMain.handle('story:reorder', (_e, ids) => reorderScenes(ids));

  // --- Plot-Hook-Handler ---
  ipcMain.handle('plotHooks:getAll', (_e, filters) => getAllPlotHooks(filters || {}));
  ipcMain.handle('plotHooks:create', (_e, data) => createPlotHook(data));
  ipcMain.handle('plotHooks:resolve', (_e, id) => resolvePlotHook(id));
  ipcMain.handle('plotHooks:delete', (_e, id) => deletePlotHook(id));
  ipcMain.handle('plotHooks:reorder', (_e, ids) => reorderPlotHooks(ids));

  // --- Location-Handler ---
  ipcMain.handle('locations:getAll', (_e, filters) => getAllLocations(filters || {}));
  ipcMain.handle('locations:create', (_e, data) => createLocation(data));
  ipcMain.handle('locations:update', (_e, { id, data }) => updateLocation(id, data));
  ipcMain.handle('locations:delete', (_e, id) => deleteLocation(id));

  // --- Session-Handler ---
  ipcMain.handle('sessions:getAll', () => getAllSessions());
  ipcMain.handle('sessions:create', (_e, data) => createSession(data));
  ipcMain.handle('sessions:update', (_e, { id, data }) => updateSession(id, data));
  ipcMain.handle('sessions:delete', (_e, id) => deleteSession(id));

  // --- Notizen-Handler ---
  ipcMain.handle('notes:getAll', (_e, filters) => getAllNotes(filters || {}));
  ipcMain.handle('notes:create', (_e, data) => createNote(data));
  ipcMain.handle('notes:update', (_e, { id, data }) => updateNote(id, data));
  ipcMain.handle('notes:delete', (_e, id) => deleteNote(id));

  // --- Quest-Handler ---
  ipcMain.handle('quests:getAll', (_e, filters) => getAllQuests(filters || {}));
  ipcMain.handle('quests:create', (_e, data) => createQuest(data));
  ipcMain.handle('quests:update', (_e, { id, data }) => updateQuest(id, data));
  ipcMain.handle('quests:delete', (_e, id) => deleteQuest(id));
  ipcMain.handle('quests:reorder', (_e, ids) => reorderQuests(ids));

  // --- Fraktionen-Handler ---
  ipcMain.handle('factions:getAll', (_e, filters) => getAllFactions(filters || {}));
  ipcMain.handle('factions:create', (_e, data) => createFaction(data));
  ipcMain.handle('factions:update', (_e, { id, data }) => updateFaction(id, data));
  ipcMain.handle('factions:delete', (_e, id) => deleteFaction(id));
  ipcMain.handle('factions:reorder', (_e, ids) => reorderFactions(ids));

  // --- Gegenstands-Handler ---
  ipcMain.handle('items:getAll', (_e, filters) => getAllItems(filters || {}));
  ipcMain.handle('items:create', (_e, data) => createItem(data));
  ipcMain.handle('items:update', (_e, { id, data }) => updateItem(id, data));
  ipcMain.handle('items:delete', (_e, id) => deleteItem(id));

  // Chronik der Spielwelt
  ipcMain.handle('chronicle:getAll', () => getAllChronicle());
  ipcMain.handle('chronicle:create', (_e, data) => createChronicleEntry(data));
  ipcMain.handle('chronicle:update', (_e, { id, data }) => updateChronicleEntry(id, data));
  ipcMain.handle('chronicle:delete', (_e, id) => deleteChronicleEntry(id));

  // Hinweis-Tracker
  ipcMain.handle('clues:getAll', () => getAllClues());
  ipcMain.handle('clues:create', (_e, data) => createClue(data));
  ipcMain.handle('clues:update', (_e, { id, data }) => updateClue(id, data));
  ipcMain.handle('clues:delete', (_e, id) => deleteClue(id));

  // Handout-Bibliothek
  ipcMain.handle('handouts:getAll', () => getAllHandouts());
  ipcMain.handle('handouts:create', (_e, data) => createHandout(data));
  ipcMain.handle('handouts:update', (_e, { id, data }) => updateHandout(id, data));
  ipcMain.handle('handouts:delete', (_e, id) => deleteHandout(id));

  // Regelwerk-Suche (Text aus Regelwerk.pdf)
  ipcMain.handle('rules:search', (_e, anfrage) => sucheImRegelwerk(String(anfrage ?? '')));

  // Eingebettete Bilder für Karten und Handouts (shared/bilder.js).
  ipcMain.handle('images:choose', async (_e, { zweck } = {}) => {
    const auswahl = await dialog.showOpenDialog(mainWindow, {
      title: zweck === 'handout' ? 'Bild für das Handout wählen' : 'Karte wählen',
      filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
      properties: ['openFile'],
    });
    if (auswahl.canceled || auswahl.filePaths.length === 0) return { ok: false, canceled: true };
    try {
      const pfad = auswahl.filePaths[0];
      const { importiereBild } = await import('./portraitImport.js');
      const bild = await importiereBild(pfad, BILD_KANTE[zweck] ?? BILD_KANTE.handout);
      return { ok: true, ref: bildRef(speichereBild(bild.dataUrl)), name: path.basename(pfad, path.extname(pfad)) };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });
  ipcMain.handle('images:get', (_e, ref) => {
    const id = bildId(ref);
    return id === null ? null : holeBild(id);
  });

  // Karten
  ipcMain.handle('maps:getAll', () => listMaps());
  ipcMain.handle('maps:create', (_e, data) => createMap(data));
  ipcMain.handle('maps:update', (_e, { id, data }) => updateMap(id, data));
  ipcMain.handle('maps:delete', (_e, id) => deleteMap(id));

  // Zufallstabellen
  ipcMain.handle('randomTables:getAll', () => getAllRandomTables());
  ipcMain.handle('randomTables:create', (_e, data) => createRandomTable(data));
  ipcMain.handle('randomTables:update', (_e, { id, data }) => updateRandomTable(id, data));
  ipcMain.handle('randomTables:delete', (_e, id) => deleteRandomTable(id));

  // --- Context-Handler ---
  ipcMain.handle('context:build', () => buildContext());

  // --- Volltextsuche ---
  ipcMain.handle('search:global', (_e, query) => {
    try { return globalSearch(query); } catch (err) { swallowError(err, 'search:global'); return []; }
  });

  // --- Combat-Persistenz ---
  ipcMain.handle('combat:load', () => {
    try { return getCombatState(); } catch (err) { swallowError(err, 'combat:load'); return null; }
  });
  ipcMain.handle('combat:save', (_e, state) => {
    try { saveCombatState(state); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('combat:clear', () => {
    try { deleteCombatState(); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

  // --- Dice-Log ---
  ipcMain.handle('diceLog:append', (_e, entry) => {
    try { return { ok: true, id: appendDiceLog(entry) }; }
    catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('diceLog:list', (_e, opts) => {
    try { return listDiceLog(opts || {}); } catch (err) { swallowError(err, 'diceLog:list'); return []; }
  });
  ipcMain.handle('diceLog:clear', () => {
    try { clearDiceLog(); return { ok: true }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

  // --- Backups ---
  ipcMain.handle('backups:create', async (_e, name) => {
    try {
      const path = await createBackup(name, offeneDbFuer(name));
      await pruneBackups(name, 10).catch(() => 0);
      return { ok: true, path };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('backups:list', async (_e, name) => {
    try { return await listBackups(name); } catch (err) { swallowError(err, 'backups:list'); return []; }
  });
  ipcMain.handle('backups:restore', async (_e, { name, path: backupPath }) => {
    try {
      // Die Datenbank muss zu sein, bevor die Datei ersetzt wird: unter WAL
      // schriebe ein offener Handle die alten Daten sonst zurück.
      closeDatabase();
      const ergebnis = await restoreBackup(name, backupPath);
      await activateCampaign(sanitizeName(name, 'Kampagnenname'));
      return ergebnis;
    } catch (err) {
      // Datenbank in jedem Fall wieder öffnen, sonst steht die App still.
      try { await activateCampaign(getLastCampaign()); }
      catch (e) { swallowError(e, 'backups:restore:reopen'); }
      return { ok: false, error: err.message };
    }
  });

  // --- Kampagnen-Metadaten (z.B. Pfad zum Kartenbild) ---
  ipcMain.handle('meta:get', (_e, key) => getMeta(key));
  ipcMain.handle('meta:set', (_e, { key, value }) => setMeta(key, value));

  // --- Spieler-Fenster ---
  ipcMain.handle('player:isOpen', () => Boolean(playerWindow && !playerWindow.isDestroyed()));
  ipcMain.handle('player:toggle', () => {
    const offen = Boolean(playerWindow && !playerWindow.isDestroyed());
    if (offen) closePlayerWindow(); else createPlayerWindow();
    return !offen;
  });

  // --- Bestiarium (global, kampagnenübergreifend) ---
  ipcMain.handle('bestiary:list', (_e, filter) => listTemplates(filter || {}));
  // Filterleisten der Oberfläche: die tatsächlich vergebenen Werte, nicht
  // eine feste Liste — eigene Settings, Gattungen und Schlagworte sollen
  // möglich sein, ohne dass jemand Code anfasst.
  ipcMain.handle('bestiary:facets', () => listFacets());
  ipcMain.handle('bestiary:create', (_e, daten) => createTemplate(daten));
  ipcMain.handle('bestiary:update', (_e, { id, data }) => updateTemplate(id, data));
  ipcMain.handle('bestiary:delete', (_e, id) => deleteTemplate(id));

  // Sicherungen des Bestiariums. Es liegt ausserhalb jeder Kampagne und
  // war deshalb von keinem Backup erfasst.
  ipcMain.handle('bestiary:backups', async () => {
    try { return await listBackups(BESTIARY_BACKUP_NAME); }
    catch (err) { swallowError(err, 'bestiary:backups'); return []; }
  });
  ipcMain.handle('bestiary:backupNow', async () => {
    try {
      const pfad = await createBestiaryBackup(getBestiaryPath(), getBestiaryDb());
      await pruneBackups(BESTIARY_BACKUP_NAME, 10).catch(() => 0);
      return { ok: true, path: pfad };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('bestiary:restoreBackup', async (_e, backupPath) => {
    try {
      // Verbindung schliessen, bevor die Datei ersetzt wird — sonst
      // schriebe der WAL-Checkpoint den alten Stand zurück.
      closeBestiary();
      return await restoreBestiaryBackup(getBestiaryPath(), backupPath);
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // --- Porträtbilder ---
  ipcMain.handle('portrait:get', (_e, { type, id }) => {
    try { return getPortrait(type, id); }
    catch (err) { swallowError(err, 'portrait:get'); return null; }
  });

  ipcMain.handle('portrait:choose', async (_e, { type, id }) => {
    const auswahl = await dialog.showOpenDialog(mainWindow, {
      title: 'Porträt wählen',
      filters: [{ name: 'Bilder', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'] }],
      properties: ['openFile'],
    });
    if (auswahl.canceled || auswahl.filePaths.length === 0) return { ok: false, canceled: true };
    try {
      const { importierePortrait } = await import('./portraitImport.js');
      const bild = await importierePortrait(auswahl.filePaths[0]);
      setPortrait(type, id, bild.dataUrl);
      return { ok: true, dataUrl: bild.dataUrl, bytes: bild.bytes };
    } catch (err) {
      return { ok: false, error: err.message };
    }
  });

  // Mehrere auf einmal: die Spieleransicht hätte sonst je
  // Kampfteilnehmer einen eigenen Aufruf.
  ipcMain.handle('portrait:getMany', (_e, eintraege) => {
    const ergebnis = {};
    for (const { type, id } of Array.isArray(eintraege) ? eintraege : []) {
      try {
        const bild = getPortrait(type, id);
        if (bild) ergebnis[`${type}:${id}`] = bild;
      } catch (err) { swallowError(err, 'portrait:getMany'); }
    }
    return ergebnis;
  });

  ipcMain.handle('portrait:copy', (_e, { fromType, fromId, toType, toId }) => {
    try { return copyPortrait(fromType, fromId, toType, toId); }
    catch (err) { swallowError(err, 'portrait:copy'); return { ok: false }; }
  });

  ipcMain.handle('portrait:delete', (_e, { type, id }) => {
    try { return deletePortrait(type, id); }
    catch (err) { return { ok: false, error: err.message }; }
  });

  // --- KI-Chat-Verlauf ---
  ipcMain.handle('chat:history', (_e, thread) => {
    try {
      // Je Antwort: wie viele ihrer Änderungen noch zurückgenommen werden können.
      return listChatMessages(thread).map((m) => ({
        ...m, aenderungen: m.request_id ? zaehleQuelle(`ki:${m.request_id}`) : 0,
      }));
    } catch (err) { swallowError(err, 'chat:history'); return []; }
  });

  // Verlauf eines Eintrags ({ table, id }, table wie die Suchtreffer-Typen).
  ipcMain.handle('changelog:forEntry', (_e, { table, id } = {}) => changelogFuerEintrag(String(table ?? ''), Number(id)));

  // Alle Änderungen einer KI-Antwort auf einmal zurücknehmen.
  ipcMain.handle('changelog:undoRequest', (_e, requestId) => undoQuelle(`ki:${String(requestId ?? '')}`));
  ipcMain.handle('chat:clearHistory', (_e, thread) => {
    try { clearChatMessages(thread); return { ok: true }; }
    catch (err) { swallowError(err, 'chat:clearHistory'); return { ok: false }; }
  });

  // --- Changelog-Handler ---
  // limit: "Abend abschliessen" braucht mehr als die letzten 200 — ein
  // Abenteuer-Import allein legt so viele an.
  ipcMain.handle('changelog:getAll', (_e, limit) => {
    try {
      return listChangelog(Number.isInteger(limit) ? limit : 200);
    } catch (err) { swallowError(err, 'changelog:getAll'); return []; }
  });

  ipcMain.handle('changelog:undo', (_e, id) => {
    try {
      return undoChangelogEntry(id);
    } catch (e) {
      return { ok: false, message: e.message };
    }
  });
  ipcMain.handle('changelog:redo', (_e, id) => {
    try {
      return redoChangelogEntry(id);
    } catch (e) {
      return { ok: false, message: e.message };
    }
  });

  // --- Kampagnen-Handler ---
  ipcMain.handle('campaign:list', async () => listCampaigns());

  // Der Renderer kennt die aktive Kampagne sonst nicht und zeigt im
  // Kopfbereich stur 'default' an, egal was tatsächlich offen ist.
  ipcMain.handle('campaign:getActive', () => getActiveCampaign());

  // Grösse der offenen Kampagne und was "Aufräumen" freigäbe.
  ipcMain.handle('campaign:stats', async () => ({
    groesse: await kampagnenGroesse(getActiveCampaign()),
    ...bildStatistik(),
  }));

  ipcMain.handle('campaign:cleanup', async () => {
    const vorher = await kampagnenGroesse(getActiveCampaign());
    const { entfernt } = entferneVerwaisteBilder();
    const nachher = await kampagnenGroesse(getActiveCampaign());
    return { entfernt, frei: Math.max(0, vorher - nachher) };
  });

  /** Andere Kampagne kurz lesend öffnen; nie die offene selbst. */
  const mitQuellKampagne = (name, fn) => {
    if (sanitizeName(name, 'Kampagnenname') === getActiveCampaign()) throw new Error('Das ist die geöffnete Kampagne.');
    const quelle = oeffneKampagneLesend(name);
    try { return fn(quelle); } finally { quelle.close(); }
  };

  ipcMain.handle('campaign:listFrom', (_e, { quelle, typ } = {}) => mitQuellKampagne(quelle, (db) => listeAusKampagne(db, typ)));

  ipcMain.handle('campaign:copyFrom', (_e, { quelle, typ, ids } = {}) => mitQuellKampagne(quelle, (db) => kopiereAusKampagne(db, typ, ids)));

  ipcMain.handle('campaign:create', async (_e, name, vorlage) => {
    const safeName = await createCampaign(name);
    return await activateCampaign(safeName, { vorlage: typeof vorlage === 'string' ? vorlage : undefined });
  });

  ipcMain.handle('campaign:switch', async (_e, name) => {
    // sanitizeName ist Pflicht: initDatabase() baut daraus einen Pfad und
    // legt das Verzeichnis an. Ohne Prüfung könnte '../..' eine DB
    // ausserhalb des Kampagnen-Ordners erzeugen.
    return await activateCampaign(sanitizeName(name, 'Kampagnenname'));
  });

  ipcMain.handle('campaign:export', async (_e, campaignName) => {
    const result = await dialog.showSaveDialog(mainWindow, {
      title: 'Kampagne exportieren',
      defaultPath: `${campaignName}.db`,
      filters: [
        { name: 'Schirmwerk Kampagne', extensions: ['db'] },
        { name: 'Alle Dateien', extensions: ['*'] },
      ],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    await exportCampaign(campaignName, result.filePath, offeneDbFuer(campaignName));
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle('campaign:import', async () => {
    const openResult = await dialog.showOpenDialog(mainWindow, {
      title: 'Kampagne importieren',
      filters: [
        { name: 'Schirmwerk Kampagne', extensions: ['db'] },
        { name: 'Alle Dateien', extensions: ['*'] },
      ],
      properties: ['openFile'],
    });
    if (openResult.canceled || openResult.filePaths.length === 0) return { ok: false, canceled: true };

    const srcPath = openResult.filePaths[0];
    const baseName = path.basename(srcPath, '.db');

    const safeName = await importCampaign(srcPath, baseName);
    await activateCampaign(safeName);
    return { ok: true, name: safeName };
  });

  ipcMain.handle('campaign:delete', async (_e, name) => {
    // Nur die offene Kampagne muss vorher zu. Vorher wurde immer
    // geschlossen und auf 'default' gewechselt — auch beim Löschen einer
    // anderen, und nach einem Fehler blieb die Datenbank ganz zu.
    const aktiv = sanitizeName(name, 'Kampagnenname') === getActiveCampaign();
    if (aktiv) closeDatabase();
    try {
      await deleteCampaign(name);
    } finally {
      if (aktiv) await activateCampaign('default');
    }
    return { ok: true };
  });

  ipcMain.handle('chat:abort', (_e, requestId) => ({ ok: brecheAnfrageAb(requestId) }));

  ipcMain.handle('chat:sendMessage', async (event, payload) => {
    const prepared = prepareChatRequest(payload);
    const controller = registriereAnfrage(prepared.requestId);

    // Verlauf hier schreiben, nicht im Renderer: so landet er auch dann in
    // der Datenbank, wenn das Fenster während der Antwort geschlossen wird.
    const letzteFrage = [...prepared.messages].reverse().find((m) => m.role === 'user');
    if (letzteFrage) {
      try { appendChatMessage('user', letzteFrage.content, payload?.thread); }
      catch (err) { swallowError(err, 'chat:persistUser'); }
    }

    try {
      const ergebnis = await runChatLoop({
        ...prepared,
        sender: event.sender,
        requestConfirmation,
        signal: controller.signal,
      });
      try { appendChatMessage('assistant', ergebnis?.content, payload?.thread, prepared.requestId); }
      catch (err) { swallowError(err, 'chat:persistAssistant'); }
      return { ...ergebnis, aenderungen: zaehleQuelle(`ki:${prepared.requestId}`) };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!event.sender.isDestroyed()) {
        event.sender.send('chat:streamChunk', {
          requestId: prepared.requestId,
          error: message,
          // Ein Abbruch ist kein Ausfall — der Renderer soll ihn ruhiger
          // darstellen als einen echten Fehler.
          aborted: Boolean(err?.abgebrochen),
          done: true,
        });
      }
      throw err;
    } finally {
      beendeAnfrage(prepared.requestId);
    }
  });

  // Globalen Zustand nicht dauerhaft verbiegen: ab hier ist ipcMain.handle
  // wieder das Original. Ein zweiter Aufruf dieser Funktion würde sonst
  // jeden Handler doppelt einpacken.
  ipcMain.handle = rohesHandle;
}

function createMainWindow() {
  const iconPath = path.join(mainDir, 'assets', 'icon.png');
  const hasIcon = fs.existsSync(iconPath);

  mainWindow = new BrowserWindow({
    // Größe als Wunsch, Position bewusst nicht: unter einem kachelnden
    // Compositor werden x/y ohnehin ignoriert, und unter einem
    // schwebenden zwingen sie das Fenster in eine feste Ecke, statt es
    // dort zu lassen, wo der Fenstermanager es hinlegen würde.
    width: 1024,
    height: 700,
    minWidth: 800,
    minHeight: 500,
    title: 'Schirmwerk',
    ...(hasIcon ? { icon: iconPath } : {}),
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(mainDir, 'preload.cjs'),
    },
  });

  // Content-Security-Policy: erlaubt nur Ressourcen vom eigenen Bundle und
  // (im Dev) HMR-Verbindungen zum Vite-Server. Schützt gegen XSS-Angriffe
  // über kompromittierte Inhalte (z.B. Notizen oder KI-Antworten).
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const isDevHost = isDev && details.url.startsWith(devOrigin);
    const csp = [
      "default-src 'self'",
      isDevHost ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: file:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'none'",
      "connect-src 'self'" + (isDevHost ? ` ${devOrigin.replace('http', 'ws')} ${devOrigin}` : ''),
    ].join('; ');
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });


  sichereNavigation(mainWindow);

  if (isDev) {
    mainWindow.loadURL(devOrigin);
    console.log(`[Schirmwerk] Dev-Mode: lade ${devOrigin}`);
  } else {
    mainWindow.loadFile(rendererDatei());
  }

  // Fenster in den Vordergrund holen (manche Wayland-Compositors
  // verstecken Fenster nach dem Erstellen)
  mainWindow.show();
  mainWindow.focus();
  mainWindow.moveTop();

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Ohne das bliebe die App mit einem verwaisten Spieler-Fenster am Leben,
  // wenn die Spielleitung ihr Fenster schliesst.
  mainWindow.on('closed', () => {
    closePlayerWindow();
    mainWindow = null;
  });
}

/**
 * Navigation absichern. Ohne das navigiert ein Klick auf einen Link in
 * einer Notiz, einem Handout oder einer KI-Antwort das Fenster selbst auf
 * die fremde Seite — und die bekäme über das Preload-Skript Zugriff auf
 * alle IPC-Kanäle. Externe Links gehören in den System-Browser. Gilt für
 * beide Fenster; das Spielerfenster hatte den Schutz vorher nicht.
 */
function sichereNavigation(fenster) {
  const erlaubt = { devOrigin: isDev ? devOrigin : null, rendererUrl: pathToFileURL(rendererDatei()).href };
  fenster.webContents.on('will-navigate', (event, url) => {
    if (istEigeneSeite(url, erlaubt)) return;
    event.preventDefault();
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
  });
  fenster.webContents.setWindowOpenHandler(({ url }) => {
    // Der Druck-Export öffnet bewusst ein leeres Fenster und schreibt das
    // HTML selbst hinein — das muss erlaubt bleiben.
    if (!url || url === 'about:blank') return { action: 'allow' };
    if (/^https?:\/\//i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

/**
 * Stösst das Spielerfenster an, sich neu zu laden. Tut nichts, wenn keins
 * offen ist — der Normalfall, solange ohne Beamer gespielt wird.
 *
 * Bewusst ohne Nutzlast: das Fenster holt sich seinen Stand selbst. Würde
 * hier der geänderte Datensatz mitgeschickt, müsste jeder Aufrufer wissen,
 * was die Spieleransicht daraus zu machen hat.
 */
function benachrichtigeSpielerfenster(grund) {
  if (!playerWindow || playerWindow.isDestroyed()) return;
  playerWindow.webContents.send('spieler:aktualisieren', grund);
}

/**
 * Zweites Fenster für Beamer oder zweiten Monitor. Lädt dasselbe Bundle,
 * der Hash '#spieler' schaltet den Renderer auf die Spieler-Ansicht um.
 * Die CSP hängt an der Session und gilt damit auch hier.
 */
function createPlayerWindow() {
  if (playerWindow && !playerWindow.isDestroyed()) {
    playerWindow.show();
    playerWindow.focus();
    return playerWindow;
  }

  playerWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 480,
    minHeight: 360,
    title: 'Schirmwerk — Spieleransicht',
    backgroundColor: '#000000',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(mainDir, 'preload.cjs'),
    },
  });

  // Kein Anwendungsmenü im Spieler-Fenster: die Gruppe soll dort keine
  // Kampagne wechseln oder Einstellungen öffnen können.
  playerWindow.setMenuBarVisibility(false);
  sichereNavigation(playerWindow);

  if (isDev) {
    playerWindow.loadURL(`${devOrigin}/#spieler`);
  } else {
    playerWindow.loadFile(rendererDatei(), { hash: 'spieler' });
  }

  playerWindow.on('closed', () => {
    playerWindow = null;
    mainWindow?.webContents?.send('player:state', false);
  });

  mainWindow?.webContents?.send('player:state', true);
  return playerWindow;
}

function closePlayerWindow() {
  if (playerWindow && !playerWindow.isDestroyed()) playerWindow.close();
  playerWindow = null;
}

// Auto-Backup: Intervall kommt aus den Settings (ui.backupIntervalMinutes,
// normalisiert in settings.js). 0 deaktiviert Auto-Backup.
let autoBackupTimer = null;

function scheduleAutoBackup() {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  // getPublicSettings, nicht getSettings: letzteres liefert nur api.* —
  // das eingestellte Intervall wurde dadurch nie gelesen.
  const minutes = getPublicSettings().ui?.backupIntervalMinutes;
  if (!(minutes > 0)) return; // deaktiviert
  const intervalMs = minutes * 60 * 1000;
  autoBackupTimer = setInterval(runAutoBackup, intervalMs);
}

async function runAutoBackup() {
  try {
    const name = getActiveCampaign();
    const path = await createBackup(name, offeneDbFuer(name));
    if (path) {
      await pruneBackups(name, 10).catch(() => 0);
      console.log(`[AutoBackup] ${name} -> ${path}`);
    }
  } catch (err) {
    console.warn('[AutoBackup] fehlgeschlagen:', err.message);
  }

  // Das Bestiarium gehört zu keiner Kampagne und lief deshalb bisher
  // ohne jede Sicherung mit.
  try {
    const pfad = await createBestiaryBackup(getBestiaryPath(), getBestiaryDb());
    if (pfad) {
      await pruneBackups(BESTIARY_BACKUP_NAME, 10).catch(() => 0);
      console.log(`[AutoBackup] Bestiarium -> ${pfad}`);
    }
  } catch (err) {
    console.warn('[AutoBackup] Bestiarium fehlgeschlagen:', err.message);
  }
}

// Electron wartet nicht auf asynchrone 'before-quit'-Listener. Vorher war
// dieser Handler async — das Abschluss-Backup lief dadurch praktisch nie zu
// Ende. Deshalb: Quit einmalig abfangen, aufräumen, dann hart beenden.
let isShuttingDown = false;
app.on('before-quit', (event) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  event.preventDefault();

  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  runAutoBackup()
    .catch((err) => console.warn('[Shutdown] Abschluss-Backup fehlgeschlagen:', err.message))
    .finally(() => {
      try { closeDatabase(); } catch { /* bereits geschlossen */ }
      try { closeBestiary(); } catch { /* bereits geschlossen */ }
      app.exit(0);
    });
});

app.whenReady().then(() => {
  // Einstellungen laden und System-Prompt im Hintergrund initialisieren
  Promise.all([loadSettings().catch(() => null), initSystemPrompt().catch(() => null)]).finally(async () => {
    // Zuletzt geöffnete Kampagne wiederherstellen. Wurde ihr Verzeichnis
    // ausserhalb der App gelöscht, fällt der Start auf 'default' zurück
    // statt eine leere DB unter dem alten Namen neu anzulegen.
    let start = 'default';
    try {
      const gewuenscht = sanitizeName(getLastCampaign(), 'Kampagnenname');
      const vorhanden = await listCampaigns();
      if (gewuenscht === 'default' || vorhanden.includes(gewuenscht)) start = gewuenscht;
    } catch (err) {
      swallowError(err, 'startup:lastCampaign');
    }
    try {
      initDatabase(start);
    } catch (err) {
      // Kaputte Kampagnendatei: lieber mit 'default' starten als gar nicht.
      swallowError(err, 'startup:initDatabase');
      initDatabase('default');
    }
    void bettetBilderEin();
    createAppMenu();
    registerIpcHandlers();
    createMainWindow();
    // Auto-Backup-Timer mit Settings-Intervall starten
    scheduleAutoBackup();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
