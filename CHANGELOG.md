# Changelog

Alle nennenswerten Änderungen an Schirmwerk.

## [Unreleased]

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
