import { app, BrowserWindow, Menu, ipcMain, dialog } from 'electron';
import path from 'node:path';
import fs from 'node:fs';
import { sendChatMessage, getOllamaModels } from './api.js';
import { getPublicSettings, getSettings, loadSettings, saveSettings, resetSettings } from './settings.js';
import { buildSystemPrompt, getContextInfo, initSystemPrompt } from './systemPrompt.js';
import {
  initDatabase,
  closeDatabase,
  getDb,
  getActiveCampaign,
  getAllCharacters, getCharacterById, createCharacter, updateCharacter, deleteCharacter,
  getAllNpcs, getNpcById, createNpc, updateNpc, deleteNpc,
  getAllStoryScenes, getSceneById, createScene, updateScene, deleteScene,
  getAllPlotHooks, createPlotHook, resolvePlotHook, deletePlotHook,
  getAllLocations, getLocationById, createLocation, updateLocation, deleteLocation,
  getAllSessions, getSessionById, createSession, updateSession, deleteSession,
  getAllNotes, getNoteById, createNote, updateNote, deleteNote,
  getAllQuests, getQuestById, createQuest, updateQuest, deleteQuest,
  getAllFactions, getFactionById, createFaction, updateFaction, deleteFaction,
  buildContext,
  globalSearch,
  getCombatState,
  saveCombatState,
  deleteCombatState,
  appendDiceLog,
  listDiceLog,
  clearDiceLog,
} from './database.js';
import { WRITE_TOOLS, getToolHumanDescription } from '../shared/tools.js';
import { prepareChatRequest, runChatLoop } from './chatOrchestrator.js';
import { listCampaigns, createCampaign, exportCampaign, importCampaign, deleteCampaign, createBackup, listBackups, pruneBackups } from './filemanager.js';
import { swallowError } from './logger.js';

const isDev = process.env.NODE_ENV === 'development';

// Wayland-Kompatibilitaet: Electron auf Linux braucht oft diese
// Flags, damit Fenster sichtbar werden. Wenn bereits Umgebungs-
// Variablen gesetzt sind, ueberschreiben wir sie nicht.
if (!process.env.ELECTRON_DISABLE_SANDBOX) {
  app.commandLine.appendSwitch('disable-sandbox');
}
if (!process.env.ELECTRON_NO_ATTACH_CONSOLE) {
  app.commandLine.appendSwitch('no-sandbox');
}

// Verzeichnis der Hauptprozess-Module (für preload.js, assets).
// app.getAppPath() zeigt im Dev auf das Projekt-Root, in der Packaged-App auf resources/app/.
const mainDir = path.join(app.getAppPath(), 'src', 'main');

let mainWindow;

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

function registerIpcHandlers() {
  // Pending-Bestätigungen (requestId → resolve-Funktion)
  const pendingConfirms = new Map();

  ipcMain.handle('tool:confirmResponse', (_e, { requestId, approved }) => {
    const entry = pendingConfirms.get(requestId);
    if (entry) {
      pendingConfirms.delete(requestId);
      clearTimeout(entry.timeoutId);
      entry.resolve(Boolean(approved));
    }
  });

  async function requestConfirmation(senderWebContents, toolName, toolArgs) {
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
      senderWebContents.send('tool:confirmRequest', {
        requestId,
        toolName,
        toolArgs,
        isWrite: WRITE_TOOLS.has(toolName),
        humanDescription,
      });
    });
  }

  ipcMain.handle('app:getVersion', () => app.getVersion());

  ipcMain.handle('settings:get', () => getPublicSettings());

  ipcMain.handle('settings:set', async (_event, payload) => {
    return await saveSettings(payload);
  });

  ipcMain.handle('settings:reset', async () => {
    return await resetSettings();
  });

  ipcMain.handle('settings:testConnection', async (_event, payload) => {
    const input = payload && typeof payload === 'object' ? payload : {};
    const apiKey = typeof input.apiKey === 'string' && input.apiKey.trim() ? input.apiKey.trim() : getSettings().api.apiKey;
    const model = typeof input.model === 'string' && input.model.trim() ? input.model.trim() : getSettings().api.model;
    const temperature =
      typeof input.temperature === 'number' && Number.isFinite(input.temperature)
        ? input.temperature
        : getSettings().api.temperature;
    const maxTokens =
      typeof input.maxTokens === 'number' && Number.isFinite(input.maxTokens)
        ? input.maxTokens
        : getSettings().api.maxTokens;

    const apiBackend = input.apiBackend || getSettings().api.apiBackend || 'openrouter';
    const ollamaEndpoint = input.ollamaEndpoint || getSettings().api.ollamaEndpoint || 'http://localhost:11434';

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

  ipcMain.handle('settings:getOllamaModels', async (_event, endpoint) => {
    const ep = typeof endpoint === 'string' && endpoint.trim()
      ? endpoint.trim()
      : getSettings().api.ollamaEndpoint || 'http://localhost:11434';
    return await getOllamaModels(ep);
  });

  ipcMain.handle('chat:getContextInfo', (_event, context) => {
    return getContextInfo(context || {});
  });

  // --- Dialog handler ---
  ipcMain.handle('dialog:openFile', async (_e, options = {}) => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: options.title || 'Datei öffnen',
      filters: options.filters || [{ name: 'Alle Dateien', extensions: ['*'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  // --- Charakter-Handler ---
  ipcMain.handle('characters:getAll', () => getAllCharacters());
  ipcMain.handle('characters:getById', (_e, id) => getCharacterById(id));
  ipcMain.handle('characters:create', (_e, data) => createCharacter(data));
  ipcMain.handle('characters:update', (_e, { id, data }) => updateCharacter(id, data));
  ipcMain.handle('characters:delete', (_e, id) => deleteCharacter(id));

  // --- NPC-Handler ---
  ipcMain.handle('npcs:getAll', (_e, filters) => getAllNpcs(filters || {}));
  ipcMain.handle('npcs:getById', (_e, id) => getNpcById(id));
  ipcMain.handle('npcs:create', (_e, data) => createNpc(data));
  ipcMain.handle('npcs:update', (_e, { id, data }) => updateNpc(id, data));
  ipcMain.handle('npcs:delete', (_e, id) => deleteNpc(id));

  // --- Story-Handler ---
  ipcMain.handle('story:getAll', (_e, filters) => getAllStoryScenes(filters || {}));
  ipcMain.handle('story:getById', (_e, id) => getSceneById(id));
  ipcMain.handle('story:create', (_e, data) => createScene(data));
  ipcMain.handle('story:update', (_e, { id, data }) => updateScene(id, data));
  ipcMain.handle('story:delete', (_e, id) => deleteScene(id));

  // --- Plot-Hook-Handler ---
  ipcMain.handle('plotHooks:getAll', (_e, filters) => getAllPlotHooks(filters || {}));
  ipcMain.handle('plotHooks:create', (_e, data) => createPlotHook(data));
  ipcMain.handle('plotHooks:resolve', (_e, id) => resolvePlotHook(id));
  ipcMain.handle('plotHooks:delete', (_e, id) => deletePlotHook(id));

  // --- Location-Handler ---
  ipcMain.handle('locations:getAll', (_e, filters) => getAllLocations(filters || {}));
  ipcMain.handle('locations:getById', (_e, id) => getLocationById(id));
  ipcMain.handle('locations:create', (_e, data) => createLocation(data));
  ipcMain.handle('locations:update', (_e, { id, data }) => updateLocation(id, data));
  ipcMain.handle('locations:delete', (_e, id) => deleteLocation(id));

  // --- Session-Handler ---
  ipcMain.handle('sessions:getAll', () => getAllSessions());
  ipcMain.handle('sessions:getById', (_e, id) => getSessionById(id));
  ipcMain.handle('sessions:create', (_e, data) => createSession(data));
  ipcMain.handle('sessions:update', (_e, { id, data }) => updateSession(id, data));
  ipcMain.handle('sessions:delete', (_e, id) => deleteSession(id));

  // --- Notizen-Handler ---
  ipcMain.handle('notes:getAll', (_e, filters) => getAllNotes(filters || {}));
  ipcMain.handle('notes:getById', (_e, id) => getNoteById(id));
  ipcMain.handle('notes:create', (_e, data) => createNote(data));
  ipcMain.handle('notes:update', (_e, { id, data }) => updateNote(id, data));
  ipcMain.handle('notes:delete', (_e, id) => deleteNote(id));

  // --- Quest-Handler ---
  ipcMain.handle('quests:getAll', (_e, filters) => getAllQuests(filters || {}));
  ipcMain.handle('quests:getById', (_e, id) => getQuestById(id));
  ipcMain.handle('quests:create', (_e, data) => createQuest(data));
  ipcMain.handle('quests:update', (_e, { id, data }) => updateQuest(id, data));
  ipcMain.handle('quests:delete', (_e, id) => deleteQuest(id));

  // --- Fraktionen-Handler ---
  ipcMain.handle('factions:getAll', (_e, filters) => getAllFactions(filters || {}));
  ipcMain.handle('factions:getById', (_e, id) => getFactionById(id));
  ipcMain.handle('factions:create', (_e, data) => createFaction(data));
  ipcMain.handle('factions:update', (_e, { id, data }) => updateFaction(id, data));
  ipcMain.handle('factions:delete', (_e, id) => deleteFaction(id));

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
      const path = await createBackup(name);
      await pruneBackups(name, 10).catch(() => 0);
      return { ok: true, path };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('backups:list', async (_e, name) => {
    try { return await listBackups(name); } catch (err) { swallowError(err, 'backups:list'); return []; }
  });
  ipcMain.handle('backups:prune', async (_e, name, keep) => {
    try { return { ok: true, removed: await pruneBackups(name, keep) }; }
    catch (err) { return { ok: false, error: err.message }; }
  });

  // Auto-Backup-Intervall nach Settings-Aenderung neu starten
  ipcMain.handle('settings:rescheduleBackup', () => {
    scheduleAutoBackup();
    return { ok: true };
  });

  // --- Changelog-Handler ---
  ipcMain.handle('changelog:getAll', () => {
    try {
      return getDb().prepare(`SELECT * FROM changelog ORDER BY timestamp DESC LIMIT 200`).all();
    } catch (err) { swallowError(err, 'changelog:getAll'); return []; }
  });

  ipcMain.handle('changelog:undo', (_e, id) => {
    try {
      const db = getDb();
      const entry = db.prepare(`SELECT * FROM changelog WHERE id = ?`).get(id);
      if (!entry || !entry.old_value) return { ok: false, message: 'Kein Undo-Eintrag gefunden.' };
      const oldVal = JSON.parse(entry.old_value);
      if (entry.action === 'update') {
        db.prepare(`UPDATE ${entry.entity_type}s SET ${Object.keys(oldVal).map(k => `${k} = ?`).join(', ')} WHERE id = ?`)
          .run(...Object.values(oldVal), entry.entity_id);
      } else if (entry.action === 'delete') {
        const table = entry.entity_type === 'character' ? 'characters' : entry.entity_type === 'npc' ? 'npcs' : null;
        if (table) {
          const cols = Object.keys(oldVal).join(', ');
          const placeholders = Object.keys(oldVal).map(() => '?').join(', ');
          db.prepare(`INSERT OR REPLACE INTO ${table} (${cols}) VALUES (${placeholders})`).run(...Object.values(oldVal));
        }
      }
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e.message };
    }
  });

  // --- Kampagnen-Handler ---
  ipcMain.handle('campaign:list', async () => listCampaigns());

  ipcMain.handle('campaign:create', async (_e, name) => {
    const safeName = await createCampaign(name);
    closeDatabase();
    initDatabase(safeName);
    mainWindow?.webContents?.send('campaign:switched', safeName);
    return safeName;
  });

  ipcMain.handle('campaign:switch', async (_e, name) => {
    closeDatabase();
    initDatabase(name);
    mainWindow?.webContents?.send('campaign:switched', name);
    return name;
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
    await exportCampaign(campaignName, result.filePath);
    return { ok: true, path: result.filePath };
  });

  // Sync-Pakete (base64-codierte DB + Metadaten in JSON)
  ipcMain.handle('sync:export', async (_e, name) => {
    try {
      const { exportSyncPackage } = await import('./filemanager.js');
      const res = await exportSyncPackage(name);
      return { ok: true, path: res.path, size: res.size };
    } catch (err) { return { ok: false, error: err.message }; }
  });
  ipcMain.handle('sync:import', async (_e, srcPath, newName) => {
    try {
      const { importSyncPackage } = await import('./filemanager.js');
      const name = await importSyncPackage(srcPath, newName);
      closeDatabase();
      initDatabase(name);
      mainWindow?.webContents?.send('campaign:switched', name);
      return { ok: true, name };
    } catch (err) { return { ok: false, error: err.message }; }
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
    closeDatabase();
    initDatabase(safeName);
    mainWindow?.webContents?.send('campaign:switched', safeName);
    return { ok: true, name: safeName };
  });

  ipcMain.handle('campaign:delete', async (_e, name) => {
    // Switch to 'default' before deleting
    closeDatabase();
    await deleteCampaign(name);
    initDatabase('default');
    mainWindow?.webContents?.send('campaign:switched', 'default');
    return { ok: true };
  });

  ipcMain.handle('chat:sendMessage', async (event, payload) => {
    const prepared = prepareChatRequest(payload);
    try {
      return await runChatLoop({
        ...prepared,
        sender: event.sender,
        requestConfirmation,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      event.sender.send('chat:streamChunk', { requestId: prepared.requestId, error: message, done: true });
      throw err;
    }
  });
}

function createMainWindow() {
  const iconPath = path.join(mainDir, 'assets', 'icon.png');
  const hasIcon = fs.existsSync(iconPath);

  mainWindow = new BrowserWindow({
    width: 1024,
    height: 700,
    minWidth: 800,
    minHeight: 500,
    x: 100,
    y: 100,
    title: 'Schirmwerk',
    ...(hasIcon ? { icon: iconPath } : {}),
    show: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(mainDir, 'preload.js'),
    },
  });

  // Content-Security-Policy: erlaubt nur Ressourcen vom eigenen Bundle und
  // (im Dev) HMR-Verbindungen zum Vite-Server. Schützt gegen XSS-Angriffe
  // über kompromittierte Inhalte (z.B. Notizen oder KI-Antworten).
  mainWindow.webContents.session.webRequest.onHeadersReceived((details, callback) => {
    const isDevHost = details.url.startsWith('http://localhost:5173');
    const csp = [
      "default-src 'self'",
      isDevHost ? "script-src 'self' 'unsafe-inline' 'unsafe-eval'" : "script-src 'self'",
      isDevHost ? "style-src 'self' 'unsafe-inline'" : "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: file:",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'none'",
      "frame-ancestors 'none'",
      "form-action 'none'",
      "connect-src 'self'" + (isDevHost ? ' ws://localhost:5173 http://localhost:5173' : ''),
    ].join('; ');
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    });
  });

  if (isDev) {
    // Vite laeuft moeglicherweise auf einem anderen Port (5173 belegt).
    // Wir lesen den Port aus einer ENV-Variable oder nutzen 5173 als Default.
    const vitePort = process.env.SCHIRMWERK_VITE_PORT || '5173';
    const devUrl = `http://localhost:${vitePort}`;
    mainWindow.loadURL(devUrl);
    console.log(`[Schirmwerk] Dev-Mode: lade ${devUrl}`);
  } else {
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist/renderer/index.html'));
  }

  // Fenster in den Vordergrund holen (manche Wayland-Compositors
  // verstecken Fenster nach dem Erstellen)
  mainWindow.show();
  mainWindow.focus();
  mainWindow.moveTop();

  if (isDev) {
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  }

  // Diagnose-Log: zeige Fensterstatus nach kurzer Verzoegerung
  setTimeout(() => {
    const bounds = mainWindow.getBounds();
    const isVisible = mainWindow.isVisible();
    console.log(`[Schirmwerk] Electron-Fenster: visible=${isVisible}, bounds=${JSON.stringify(bounds)}`);
  }, 1500);
}

// Auto-Backup: Intervall kommt aus den Settings (ui.backupIntervalMinutes).
// Default: 30 Minuten. 0 deaktiviert Auto-Backup.
const DEFAULT_BACKUP_INTERVAL_MIN = 30;
let autoBackupTimer = null;

function scheduleAutoBackup() {
  if (autoBackupTimer) {
    clearInterval(autoBackupTimer);
    autoBackupTimer = null;
  }
  const settings = getSettings();
  const minutes = Number.isFinite(settings?.ui?.backupIntervalMinutes)
    ? settings.ui.backupIntervalMinutes
    : DEFAULT_BACKUP_INTERVAL_MIN;
  if (minutes <= 0) return; // deaktiviert
  const intervalMs = minutes * 60 * 1000;
  autoBackupTimer = setInterval(runAutoBackup, intervalMs);
}

// KI-Tool-Loop: maximale Iterationen, damit Endlosschleifen verhindert werden.
const MAX_TOOL_ITERATIONS = 5;

async function runAutoBackup() {
  try {
    const name = getActiveCampaign();
    const path = await createBackup(name);
    if (path) {
      await pruneBackups(name, 10).catch(() => 0);
      console.log(`[AutoBackup] ${name} -> ${path}`);
    }
  } catch (err) {
    console.warn('[AutoBackup] fehlgeschlagen:', err.message);
  }
}

app.on('before-quit', async () => {
  if (autoBackupTimer) clearInterval(autoBackupTimer);
  await runAutoBackup().catch(() => {});
  closeDatabase();
});

app.whenReady().then(() => {
  // Einstellungen laden und System-Prompt im Hintergrund initialisieren
  Promise.all([loadSettings().catch(() => null), initSystemPrompt().catch(() => null)]).finally(() => {
    initDatabase('default');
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
