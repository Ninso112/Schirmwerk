# Contributing zu Schirmwerk

Danke, dass du zu Schirmwerk beitragen möchtest! Diese Datei sammelt
Richtlinien für Issues, Pull Requests und Coding-Style.

## Setup

```bash
# Voraussetzungen: Node 20/22/24, npm
git clone https://github.com/Ninso112/Schirmwerk.git
cd Schirmwerk
npm install --include=dev
npm run dev        # Vite Dev-Server
npm start          # Electron mit der App
```

Vor dem ersten Commit:

```bash
cp "Regelwerk.pdf" ./Regelwerk.pdf   # optional, für KI-Prompts
```

## Tests

```bash
npm test              # alle Tests einmal
npm run test:watch    # Tests bei Änderungen
npm run test:coverage # mit Coverage-Report
```

Bitte lege für neue Funktionen passende Tests an. Die wichtigsten Pfade
sind aktuell:

- `src/shared/dice.js` (Würfel-Mechanik, HTBAH-Auswertung)
- `src/main/filemanager.js` (Path-Sanitization, Backups)
- `src/main/database/` (SQL-Whitelist, globale Suche)

## Coding-Style

- **ESLint** mit `eslint.config.js` (flat config) – `npm run lint`
- **Prettier** für Formatierung (siehe `.prettierrc`)
- **Sprache**: Code-Identifier auf Englisch, Kommentare und Texte auf Deutsch
- **Magic Strings** (Status, Dispositionen, Skill-Kategorien) in
  `src/shared/constants.js` definieren, nicht im Code verteilen
- **Würfel-Logik** nur in `src/shared/dice.js`, nicht duplizieren
- **DB-Zugriffe** über die Helfer in `src/main/database/`, nicht direkt SQL

## Sicherheit

Schirmwerk speichert sensible Daten (API-Keys, Kampagnen-Inhalte). Beiträge
sollten folgende Punkte beachten:

- Keine `eval()`, `Function()` oder dynamische SQL-String-Konstruktion
- Alle User-Eingaben in SQL über Parameter (`?`-Platzhalter)
- Markdown-Rendering immer über `SafeMarkdown` (mit `rehype-sanitize`)
- Pfade aus User-Input immer über `sanitizeName` + `ensureWithin`
- Keine sensiblen Daten in `console.log`/`console.error`

## Commit-Richtlinien

- Eine logische Änderung pro Commit
- Imperativ im Präsens ("Füge X hinzu", nicht "Added")
- Erste Zeile ≤ 72 Zeichen, dann Leerzeile, dann Body
- Keine Co-Author-Trailer, keine KI-/Agent-Verweise

## Pull Requests

1. Branch vom `main` abzweigen
2. Tests grün, Lint grün
3. Beschreibung: was, warum, wie getestet
4. Screenshots bei UI-Änderungen
