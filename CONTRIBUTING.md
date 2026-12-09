# Contributing zu Schirmwerk

Danke, dass du zu Schirmwerk beitragen möchtest! Diese Datei sammelt
Richtlinien für Issues, Pull Requests und Coding-Style.

## Setup

```bash
git clone https://github.com/Ninso112/Schirmwerk.git
cd Schirmwerk
cargo run -p schirmwerk
```

Optional im Projektstamm für erweiterte Regel-Suchen im KI-Assistenten:

```bash
cp "Regelwerk.pdf" ./Regelwerk.pdf
```

## Tests & Prüfung

```bash
cargo check --workspace --all-targets
cargo test --workspace
cargo build -p schirmwerk
```

Neue Spiellogik und Datenbankfunktionen gehören in `schirmwerk-core` (UI-frei)
samt Unit- bzw. SQLite-Tests.

## Coding-Style & Architektur

- **Workspace-Trennung**: Regeln, Datenbank, Prompts und KI-Tools liegen
  UI-frei in `schirmwerk-core`; die `eframe`/`egui`-Oberfläche liegt in `schirmwerk`
- **Sprache**: UI-Texte über `t("key")` aus `schirmwerk-core/locales/{de,en}.toml`,
  Kommentare und Fachlogik auf Deutsch (erklären das *Warum*, nicht das *Was*)
- **Zentrale Konstanten**: Status, Dispositionen und Kategorien in
  `schirmwerk-core/src/constants.rs`
- **Würfel-Logik**: zentral in `schirmwerk-core/src/dice.rs`
- **Datenbankzugriffe**: gekapselt in `schirmwerk-core/src/db/` mit Parametern (`params!`)

## Sicherheit

Schirmwerk speichert sensible Daten (API-Keys, Kampagnen-Inhalte). Beiträge
sollten folgende Punkte beachten:

- Alle SQL-Queries nur über gebundene Parameter (`?1`, `?2`, …) und Whitelists
- Pfade aus User-Input über `pfad_sicherheit::sanitize_name` + `ensure_within`
- Ollama-Endpoints nur gegen Loopback oder private IPv4-Netze (`validate_ollama_endpoint`)
- API-Keys werden mit AES-256-GCM verschlüsselt und vor Logs/Fehlermeldungen geschwärzt
- Schreibende KI-Werkzeuge müssen in `WRITE_TOOLS` gelistet bleiben

## Commit-Richtlinien

- Eine logische Änderung pro Commit
- Imperativ im Präsens ("Füge X hinzu", nicht "Added")
- Erste Zeile ≤ 72 Zeichen, dann Leerzeile, dann Body
- Keine Co-Author-Trailer, keine KI-/Agent-Verweise

## Pull Requests

1. Branch vom `main` abzweigen
2. `cargo test --workspace` und `cargo build -p schirmwerk` ohne Warnungen
3. Beschreibung: was, warum, wie getestet
4. Screenshots bei UI-Änderungen
