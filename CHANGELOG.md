# Changelog

Alle nennenswerten Änderungen an Schirmwerk.

## [Unreleased]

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

Vor diesem Changelog wurden Änderungen nicht systematisch dokumentiert.
Siehe Git-Historie für Details.
