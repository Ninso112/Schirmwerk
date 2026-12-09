# Architektur

Schirmwerk ist als reiner Rust-Workspace mit zwei Crates aufgebaut:
UI-freie Fach- und Datenbanklogik in `schirmwerk-core` sowie die native
Desktop-Oberfläche mit `eframe`/`egui` in `schirmwerk`.

## Workspace-Aufbau

```text
Cargo.toml
├── schirmwerk-core/           UI-freie Kernlogik & Persistenz
│   ├── locales/{de,en}.toml   Übersetzungen
│   └── src/
│       ├── dice.rs, regelwerk.rs, combat.rs, moral.rs, patzer.rs, steigerung.rs
│       ├── bestiary.rs, beziehungsnetz.rs, fog.rs, kalender.rs, ziele.rs, …
│       ├── db/                SQLite + FTS5 (KampagneDb, BestiaryDb, Changelog, Suche, Backups)
│       ├── ki_client.rs       OpenAI-kompatibler SSE-Client + Ollama
│       ├── system_prompt.rs   Prompt-Bau + Prompt-Injection-Sanitizer
│       ├── tools.rs           43 Tool-Schemas + WRITE_TOOLS-Schutzliste
│       └── tool_executor.rs   Ausführung aller Werkzeuge gegen KampagneDb/BestiaryDb
└── schirmwerk/                eframe/egui-Desktop-Anwendung
    └── src/
        ├── main.rs            CLI (--data-dir, --screenshot) & App-Start
        ├── app.rs             Fenster-Gerüst, Navigation, Hotkeys, Auto-Backup
        ├── chat_panel.rs      Streaming-KI-Chat & Tool-Bestätigungs-Warteschlange
        ├── player_window.rs   Zweiter Viewport (Beamer/Spieleransicht)
        ├── pinnwand.rs        Spickzettel-Seitenleiste
        ├── theme.rs           8 Farbschemata × Hell/Dunkel
        ├── tabs/              Dashboard, Story, Würfel, Charaktere, Gegner, Items, Karte, Log
        └── dialogs/           Kampagnen & Werkzeuge, Kampf, Suche, Palette, Einstellungen, Abendabschluss
```

## Datenhaltung & Persistenz

- **WAL-Mode** und Foreign Keys in SQLite (`rusqlite` mit `bundled` inkl. FTS5).
- **Kampagnen:** Eine Datei `kampagne.db` pro Kampagne unter `~/.config/schirmwerk/kampagnen/<name>/` (eingebettete Bilder, Porträts, Karten/Nebel, Chatverläufe).
- **Bestiarium & Gegenstände:** Kampagnenübergreifende Vorlagen in `bestiarium.db`.
- **Changelog & Undo:** Jede Änderung speichert Vorher-/Nachher-Zustand und Quelle (`hand`, `ki:<request_id>`). Sowohl einzelne Aktionen (`Strg+Z`/`Strg+Shift+Z`) als auch ganze KI-Antworten lassen sich gezielt zurücknehmen.
- **Auto-Backup:** Online-SQLite-Backups im eingestellten Intervall nach `backups/` (max. 10 pro Kampagne).

## Spielerfenster & Geheimhaltung

Die Spieleransicht läuft als eigener `eframe`-Viewport (`show_viewport_immediate`).
Ausgaben für Spielende (Spielerfenster und Kompendium-Spielerfassung) filtern konsequent:
- keine SL-Notizen, Ortsgeheimnisse, Fraktionsgeheimnisse oder Motivations-Notizen;
- nur `bekannt = true` markierte NSCs, Orte und Fraktionen sowie nur enthüllte Hinweise;
- auf Karten nur aufgedeckte Orte innerhalb des nicht vernebelten Bereichs;
- im Kampf nur grobe LP-Zustandsbalken statt exakter Gegner-LP.

## Sicherheits-Mechanismen

- **Schreibschutz für KI-Tools:** Alle mutierenden Werkzeuge liegen in `WRITE_TOOLS` und pausieren den Chat in einer sequentiellen Bestätigungs-Warteschlange.
- **SQL-Sicherheit:** Ausschließlich gebundene Parameter sowie Tabellen-/Spalten-Whitelists für dynamische Updates und Changelog-Undo.
- **Pfad-Sicherheit:** `pfad_sicherheit::sanitize_name` und `ensure_within`.
- **SSRF-Schutz:** `ki_client::validate_ollama_endpoint` erlaubt nur `http`/`https` auf Loopback oder private IPv4-Netze.
- **Geheimnis-Schutz:** API-Keys liegen AES-256-GCM-verschlüsselt in `config.json` und werden aus Fehlermeldungen geschwärzt.
