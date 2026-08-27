# Architektur

Schirmwerk folgt der klassischen Electron-Architektur mit strikter
Main-/Renderer-Trennung.

## Prozess-Topologie

```
┌──────────────────────────────────────────────────────────┐
│                   Electron Main Process                  │
│  ┌────────────┐  ┌────────────┐  ┌──────────────────┐   │
│  │ database.js│  │   api.js   │  │  systemPrompt.js │   │
│  │  (SQLite)  │  │ (OpenRouter│  │  (PDF-Extraktion)│   │
│  │            │  │  /Ollama)  │  │                  │   │
│  └─────┬──────┘  └─────┬──────┘  └────────┬─────────┘   │
│        │               │                  │             │
│        └───────────┬───┴──────────────────┘             │
│                    │  IPC (ipcMain.handle)               │
│                    │  + toolExecutor (KI-Tools)          │
│                    │  + filemanager (Backups)            │
│                    │  + settings (Krypto)                │
│                    │                                     │
│  ┌─────────────────▼─────────────────────────────────┐ │
│  │                    main.js                         │ │
│  │  Lifecycle, IPC-Handler, App-Menü, Window, CSP    │ │
│  └─────────────────┬─────────────────────────────────┘ │
│                    │  preload.js (contextBridge)        │
└────────────────────┼─────────────────────────────────────┘
                     │ window.electron.ipc.invoke / on
┌────────────────────▼─────────────────────────────────────┐
│                 Electron Renderer Process               │
│  ┌──────────────────────────────────────────────────┐  │
│  │  React 19 + Vite 6                               │  │
│  │                                                  │  │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐       │  │
│  │  │  App.jsx │  │ TabBar   │  │ Settings │       │  │
│  │  │ + Theme  │  │ + Tabs   │  │ Dialog   │       │  │
│  │  └────┬─────┘  └────┬─────┘  └──────────┘       │  │
│  │       │             │                            │  │
│  │  ┌────▼─────────────▼────────────────────────┐  │  │
│  │  │  Tab-Components (Dashboard, Story, Dice,  │  │  │
│  │  │  Characters, Enemies, Map, Log)            │  │  │
│  │  └────┬────────────────────────────────────────┘  │  │
│  │       │                                           │  │
│  │  ┌────▼─────────┐  ┌────────────┐  ┌──────────┐  │  │
│  │  │ ChatPanel    │  │ Combat     │  │ Confirm  │  │  │
│  │  │ + useChat    │  │ Tracker    │  │ Dialog   │  │  │
│  │  └──────────────┘  └────────────┘  └──────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────┐  ┌──────────┐  ┌──────────┐         │  │
│  │  │ SafeMD   │  │ Search   │  │ Toast    │         │  │
│  │  │ (Sanitize)│  │ Modal    │  │          │         │  │
│  │  └──────────┘  └──────────┘  └──────────┘         │  │
│  │                                                    │  │
│  │  ┌──────────────────────────────────────────┐      │  │
│  │  │ Hooks: useCharacters, useNpcs, useChat,   │      │  │
│  │  │ useDatabase, useAutoSave, useSystemTheme  │      │  │
│  │  └──────────────────────────────────────────┘      │  │
│  └────────────────────────────────────────────────────┘  │
│                                                            │
│  Shared (Main + Renderer):                                │
│  src/shared/dice.js, src/shared/constants.js,             │
│  src/shared/tools.js                                      │
└────────────────────────────────────────────────────────────┘
```

## Datenfluss

### Lesen
1. Renderer mountet Komponente
2. Hook (z.B. `useCharacters`) ruft `ipc.invoke('characters:getAll')`
3. Main: `dbGetAll('characters', {}, JSON_FIELDS)` mit Whitelist
4. SQL Query → JSON-Parse → zurück
5. Hook setzt State → Komponente rendert

### Schreiben
1. UI-Event (z.B. Save-Button)
2. Optimistisches State-Update im Renderer
3. `ipc.invoke('domain:action', { id, data })`
4. Main: `dbUpdate(...)` mit Whitelist
5. Changelog-Eintrag wird geschrieben
6. Erfolg → ggf. weiterer UI-Flow

### KI-Chat mit Tool-Use
1. User sendet Nachricht
2. `chat:sendMessage` mit Messages + Tools
3. Main: `sendChatMessage` (OpenRouter / Ollama)
4. Loop: Wenn `tool_calls` zurückkommen:
   - Für jeden Tool-Call: User-Bestätigung (nur WRITE_TOOLS)
   - `executeTool(toolName, toolArgs)` → DB-Operation oder Klartext-Antwort
   - Tool-Result zurück an LLM
5. Wenn keine Tool-Calls: Finaler Stream ans Frontend
6. `chat:streamChunk` Events an Renderer

## Sicherheits-Layer

- **contextIsolation: true** in BrowserWindow
- **nodeIntegration: false**
- **preload.js** als einzige Brücke via `contextBridge.exposeInMainWorld`
- **CSP** (Content-Security-Policy) via `webRequest.onHeadersReceived`
- **SQL-Whitelist** in `dbGetAll/dbGetById/Insert/Update/Delete`
- **rehype-sanitize** für Markdown (`SafeMarkdown`)
- **API-Key-Redaction** in Fehlermeldungen
- **Path-Traversal-Schutz** in `filemanager.sanitizeName` + `ensureWithin`
- **SSRF-Schutz** für Ollama-Endpoints

## Persistenz

- **WAL-Mode** + Foreign Keys in SQLite
- **Changelog** für Undo (jede Mutation wird mit old/new gespeichert)
- **Auto-Backup** alle 30 Min + beim Beenden, max. 10 Backups pro Kampagne
- **Combat-State** in eigener Singleton-Tabelle, lädt beim Mount
- **Dice-Log** persistiert alle Würfe
- **Settings** mit AES-256-GCM (Electron safeStorage) + Fallback

## Build / Dev

- **Vite** für Renderer (mit SWC-Plugin)
- **Electron-Builder** für Packaging (in `package.json` konfigurierbar)
- **vitest** für Unit-Tests
- **ESLint** flat config (kein legacy `.eslintrc`)
