# Changelog

Alle nennenswerten Änderungen an Schirmwerk.

## [Unreleased]

### Behoben
- Dev-Start lief in einen Timeout: `wait-on` wartete auf acht Vite-Ports
  gleichzeitig (UND-Verknüpfung), Electron startete deshalb nie. Vite hört
  jetzt fest auf 5173 (`strictPort`)
- Preload-Skript wurde nicht geladen — Electron 28 lädt Preload immer als
  CommonJS, daher `preload.cjs` statt `.js`
- PDF-Regelwerk wurde nicht mehr gelesen; `pdf-parse` auf 1.1.1 gepinnt,
  da Version 2 Node 22 und DOM-APIs voraussetzt
- `changelog:undo` baute Tabellennamen aus `entity_type + 's'`: Szenen
  schlugen fehl, Undo eines DELETE ging nur für Charaktere und NPCs, Undo
  eines CREATE gar nicht
- `campaign:switch` reichte den Kampagnennamen ungeprüft an `initDatabase`
  weiter, das daraus einen Pfad baut
- Ollama war ohne OpenRouter-Schlüssel unbenutzbar
- „Einstellungen zurücksetzen" löschte den API-Schlüssel aus dem Speicher
- Hotkeys und Backup-Intervall gingen bei jedem Start verloren
- Quest-Priorität sortierte alphabetisch, „Kritisch" landete hinten
- Sitzungen kamen ohne `ORDER BY`, das Würfel-Log in beliebiger Reihenfolge
- Abschluss-Backup beim Beenden lief nie zu Ende
- `9999999W6` fror die App ein
- Streaming-Abbruch gab bereits gezeigten Text doppelt aus
- Initiative-Würfe landeten im StrictMode doppelt im Kampf-Log
- Disposition-Auswahl bot „Aktiv" statt „Neutral" an und schrieb das auch so
  in die Datenbank

### Features
- Neuer Tab **Gegenstände**: Katalog je Abenteuer mit Art, Seltenheit, Wert,
  Anzahl, Regelwirkung und Fundort; in Volltextsuche, Undo und Changelog
  eingehängt, per `read_all_items` für die KI lesbar
- Acht Farbschemata mit je heller und dunkler Variante (Gruvbox, Nord,
  Dracula, Solarized, Catppuccin, Everforest, Tokyo Night); alle 16
  Kombinationen halten WCAG AA
- System-Prompt kennt jetzt Kampagne, letzte Sitzung samt Cliffhanger und
  die verfügbaren Werkzeuge inklusive Bestätigungspflicht
- Vorlage für den eigenen System-Prompt in den Einstellungen

### Geändert
- Oberfläche entschlackt: Emoji aus Beschriftungen entfernt, Versalien
  aufgelöst, Farbverläufe und Schlagschatten reduziert
- Farbwerte lagen 144-mal hartkodiert im CSS und liegen jetzt in Variablen
- Deutsche und englische Oberfläche vollständig; Datenbankwerte werden
  weiterhin deutsch gespeichert und nur zur Anzeige übersetzt
- Externe Links öffnen im Systembrowser statt im App-Fenster

### Tests
- Von 86 auf 136 Unit-Tests; Playwright-Smoke-Tests von 3 Fehlschlägen auf
  17 grüne Tests (sie prüften vorher nur den Browser-Modus-Hinweis)
- Neue Tests halten `docs/` an den Code gekoppelt

### Doku
- README neu geschrieben; sie beschrieb Dateien und Pfade, die es nicht
  mehr gab
- `docs/architecture.md`, `docs/ipc-channels.md` und `docs/tools.md`
  aktualisiert

## [Frühere Arbeit]

### Sicherheit
- Ollama-Endpoint-Validierung gegen SSRF (nur http(s) + Loopback/private Hosts)
- API-Key-Redaction in Fehlermeldungen (Bearer, sk-, sk-or-Prefix)
- System-Prompt-Sanitizer gegen Prompt-Injection (`<system>`, `you are now`, …)
- CSP erweitert: `object-src 'none'`, `base-uri 'none'`, `frame-ancestors 'none'`, `form-action 'none'`

### Features
- Auto-Save für Szenen, Quests, Fraktionen (1,5s Debounce, mit Status-Anzeige)
- Optimistische State-Updates in StoryTab (kein voller Reload nach Mutationen)
- Globales Undo (Strg+Z) via Changelog
- Status-Klassen-Fallback für Story-Timeline (unbekannte Werte → `geplant`)

### UX
- `parseCharacter` und Inline-Styles in CharacterTab durch CSS-Klassen ersetzt
- ChatPanel `loadContext` pausiert bei unsichtbarem Tab
- `useSystemTheme` aus SettingsDialog entfernt (App.jsx ist zentraler Owner)
- Magic Number `Math.max(...sessions)` durch Schleife ersetzt (Stack-Sicherheit)

### Bug-Fixes
- `handleGenerateRecap` übergibt jetzt explizite `requestId`
- `useChat`: `cleanupStream()` läuft jetzt vor `setMessages` bei Fehlern
- MapTab: Division durch 0 verhindert
- Tool-Executor: Session-Number-Berechnung sicher gegen leere Arrays

### Tests
- 13 neue Tests für `redactApiKey` und `validateOllamaEndpoint`
- 9 neue Tests für `sanitizeUserContent`
- Insgesamt 47 Tests in 4 Test-Dateien, alle grün

### Doku
- `docs/tools.md` – KI-Tool-Referenz mit Args und Beispielen
- `docs/architecture.md` – Architektur-Diagramm, Datenfluss, Sicherheits-Layer

### Sicherheit
- SQL-Whitelist und Identifier-Validierung in `dbGetAll`/`dbGetById`/Insert/Update/Delete
- `rehype-sanitize` für Markdown-Rendering (XSS-Schutz in `SafeMarkdown`)
- `setTimeout`-Cleanup für KI-Bestätigungen (Race-Condition-Fix)
- Path-Traversal-Schutz für Kampagnen-Pfade
- Content-Security-Policy-Header für den Renderer

### Features
- System-Theme-Detection (`prefers-color-scheme`)
- Globale Volltextsuche mit `Ctrl+F` (9 Entitäten)
- Combat-Persistenz (übersteht App-Restart und Kampagnenwechsel)
- Dice-Log-Persistenz (Tool-Executor protokolliert automatisch)
- Auto-Backup der Kampagnen-DB (alle 30 Min, max. 10 Backups)
- Auto-Save für Notizen (1,5s nach letzter Änderung)
- Auto-Approve-Einstellung in `localStorage` persistiert
- Neue Theme-Option "System"

### UX
- Native `window.confirm`/`prompt` durch stylbare Dialog-Komponente ersetzt
- Tastatur-Aktivierung mit Space-Taste für `role="button"`
- `parseCharacter` und `topSkills` mit `useMemo` memoized
- `useNpcs` berücksichtigt Filter-Änderungen korrekt

### Refactoring
- `__dirname` durch `app.getAppPath()` ersetzt
- Würfel-/HTBAH-Logik in `src/shared/dice.js` zentralisiert
- Magic Strings in `src/shared/constants.js` extrahiert
- Pflicht-Tab-Shortcut nutzt `TABS.length` statt hartcodiertem Wert

### Tests
- vitest eingerichtet (25 Tests, alle grün)
- Tests für `dice.js` (Würfel-Mechanik) und `filemanager.js` (Sanitize, Path-Traversal)

## Frühere Versionen

Die folgenden Commits wurden nachträglich dokumentiert (in chronologischer
Reihenfolge des Commits):

### Sicherheit
- SQL-Whitelist und Identifier-Validierung in `dbGetAll`/`dbGetById`/Insert/Update/Delete
- `rehype-sanitize` für Markdown-Rendering (XSS-Schutz in `SafeMarkdown`)
- `setTimeout`-Cleanup für KI-Bestätigungen (Race-Condition-Fix)
- Path-Traversal-Schutz für Kampagnen-Pfade
- Content-Security-Policy-Header für den Renderer

### Features
- System-Theme-Detection (`prefers-color-scheme`)
- Globale Volltextsuche mit `Ctrl+F` (9 Entitäten)
- Combat-Persistenz (übersteht App-Restart und Kampagnenwechsel)
- Dice-Log-Persistenz (Tool-Executor protokolliert automatisch)
- Auto-Backup der Kampagnen-DB (alle 30 Min, max. 10 Backups)
- Auto-Save für Notizen (1,5s nach letzter Änderung)
- Auto-Approve-Einstellung in `localStorage` persistiert
- Neue Theme-Option "System"

### UX
- Native `window.confirm`/`prompt` durch stylbare Dialog-Komponente ersetzt
- Tastatur-Aktivierung mit Space-Taste für `role="button"`
- `parseCharacter` und `topSkills` mit `useMemo` memoized
- `useNpcs` berücksichtigt Filter-Änderungen korrekt

### Refactoring
- `__dirname` durch `app.getAppPath()` ersetzt
- Würfel-/HTBAH-Logik in `src/shared/dice.js` zentralisiert
- Magic Strings in `src/shared/constants.js` extrahiert
- Pflicht-Tab-Shortcut nutzt `TABS.length` statt hartcodiertem Wert

### Tests
- vitest eingerichtet (25 Tests, alle grün)
- Tests für `dice.js` (Würfel-Mechanik) und `filemanager.js` (Sanitize, Path-Traversal)
