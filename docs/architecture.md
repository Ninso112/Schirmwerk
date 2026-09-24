# Architektur

Schirmwerk folgt der klassischen Electron-Architektur mit strikter
Main-/Renderer-Trennung.

## Prozess-Topologie

```
┌──────────────────────────────────────────────────────────┐
│                   Electron Main Process                  │
│  ┌────────────┐  ┌────────────┐  ┌──────────────────┐   │
│  │ database/  │  │   api.js   │  │  systemPrompt.js │   │
│  │  (SQLite)  │  │ (Cloud-APIs│  │  (PDF-Extraktion)│   │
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
│                    │  preload.cjs (contextBridge)       │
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
│  │  │  Characters, Enemies, Items, Map, Log)     │  │  │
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
│  │  │ useEintragBearbeiten, useAutoSave, ...    │      │  │
│  │  └──────────────────────────────────────────┘      │  │
│  └────────────────────────────────────────────────────┘  │
│                                                            │
│  Shared (Main + Renderer):                                │
│  src/shared/dice.js, src/shared/constants.js,             │
│  src/shared/tools.js, src/shared/uiStrings.js (i18n),     │
│  src/shared/promptTemplate.js                             │
└────────────────────────────────────────────────────────────┘
```

## Datenbankschicht

`src/main/database/` statt einer einzelnen Datei:

- `_core.js` — Verbindung, Schema, FTS5-Setup, generisches CRUD mit
  Tabellen- und Spalten-Whitelist sowie ORDER-BY-Ausdrücken für Felder,
  die nicht alphabetisch sortiert werden dürfen (Priorität, Seltenheit)
- eine Datei je Sachgebiet: `characters`, `npcs`, `scenes`, `locations`,
  `sessions`, `notes`, `quests`, `factions`, `items`, `combat`, `dice`
- `changelog.js` für Undo, `search.js` für die Volltextsuche,
  `context.js` liefert den Kontext für den System-Prompt
- `index.js` bündelt die öffentliche API der Schicht

## Darstellung

`data-theme` steuert hell/dunkel, `data-palette` das Farbschema. Eine
Palette in `src/renderer/styles/themes.css` setzt ausschließlich
CSS-Variablen — palettenspezifische Regeln im Komponenten-CSS gibt es
nicht, damit neue Schemata ohne Eingriff dort auskommen.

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
3. Main: `sendChatMessage` (OpenRouter / OpenCode Zen / Command Code / Ollama, Anbieter in `src/shared/providers.js`); das Regelwerk liest `src/main/regelwerk.js` einmal aus — gekürzt für den Prompt, vollständig für die Suche
4. Loop: Wenn `tool_calls` zurückkommen:
   - Für jeden Tool-Call: User-Bestätigung (nur WRITE_TOOLS)
   - `executeTool(toolName, toolArgs)` → DB-Operation oder Klartext-Antwort
   - Tool-Result zurück an LLM
5. Wenn keine Tool-Calls: Finaler Stream ans Frontend
6. `chat:streamChunk` Events an Renderer

## Sicherheits-Layer

- **contextIsolation: true** in BrowserWindow
- **nodeIntegration: false**
- **Chromium-Sandbox** aktiv; abgeschaltet nur, wenn das System keine
  unprivilegierten User-Namespaces erlaubt (siehe `main.js`)
- **preload.cjs** als einzige Brücke via `contextBridge.exposeInMainWorld`
  (Electron lädt Preload-Skripte immer als CommonJS, daher `.cjs`)
- **CSP** (Content-Security-Policy) via `webRequest.onHeadersReceived`
- **SQL-Whitelist** in `dbGetAll/dbGetById/Insert/Update/Delete`
- **rehype-sanitize** für Markdown (`SafeMarkdown`)
- **API-Key-Redaction** in Fehlermeldungen
- **Path-Traversal-Schutz** in `filemanager.sanitizeName` + `ensureWithin`
- **SSRF-Schutz** für Ollama-Endpoints
- **Navigations-Sperre**: `will-navigate` und `setWindowOpenHandler` halten
  externe Links aus dem App-Fenster und öffnen sie im Systembrowser
- **Undo-Whitelist**: `database/changelog.js` bildet `entity_type` auf feste
  Tabellennamen ab und prüft Spalten gegen `PRAGMA table_info`

## Persistenz

- **WAL-Mode** + Foreign Keys in SQLite
- **Changelog** für Undo (jede Mutation wird mit old/new gespeichert)
- **Auto-Backup** alle 30 Min + beim Beenden, max. 10 Backups pro Kampagne
- **Combat-State** in eigener Singleton-Tabelle, lädt beim Mount
- **Dice-Log** persistiert alle Würfe
- **Settings** mit AES-256-GCM (Electron safeStorage) + Fallback

## Build / Dev

- **Vite** für Renderer (mit SWC-Plugin)
- **electron-builder** liegt als Dependency bereit, ist aber noch nicht
  konfiguriert — `npm run build` erzeugt nur den Renderer nach `dist/renderer`
- **vitest** für Unit-Tests, **Playwright** für Browser-Smoke-Tests
  (`e2e/electronStub.js` stellt dabei `window.electron` bereit)
- **ESLint** flat config (kein legacy `.eslintrc`)
