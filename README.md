# Schirmwerk

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](LICENSE)
[![Rust](https://img.shields.io/badge/Rust-eframe%20%2F%20egui-orange.svg)](rust/Cargo.toml)
[![How to be a Hero](https://img.shields.io/badge/System-How%20to%20be%20a%20Hero-6c5ce7.svg)](https://howtobeahero.de)

**Digitaler Spielleiterschirm für *How to be a Hero* (HTBAH).**  
Kampagnen, Charaktere, NSCs, Karten, Würfelproben und Kampf liegen in einer lokalen SQLite-Datenbank — komplett offline nutzbar, optional erweitert um einen KI-Assistenten mit Lesezugriff und bestätigungspflichtigen Schreibwerkzeugen.

---

## Überblick & Funktionen

### Am Spieltisch
- **Würfel & Proben:** W10, W100 und freie Würfelformeln (`2W10+5`) mit Regelwerks-Auswertung (kritischer Erfolg ≤ 10 %, kritischer Misserfolg ≥ 90 + 10 %, keine kritischen Erfolge auf Begabungen), **Gruppenprobe**, **Zufallstabellen**, **Patzer-Vorschlägen** und Offline-**Namensgenerator**.
- **Kampf-Tracker:** Initiative (`1W10 + Handeln`), manuelle Spieler-Initiative oder Gruppen-Initiative, stapelbare und befristete Statuseffekte, Multi-Auswahl für Flächenschaden/-heilung, Bewusstlos-Regeln (`< 10 LP` oder `> 60 LP` Verlust), **Moral-Proben** und anschließende **Beuteverteilung**. Der laufende Kampf übersteht Neustarts; am Kampfende werden nur geänderte LP gespeichert.
- **Charakterbögen:** 400-Punkte-Erschaffungsassistent, Begabungswerte & **Geistesblitzpunkte**, Vor- und Nachteile, Inventar mit Katalog-Vorschlägen, persönliche Ziele, Beziehungen, eingebettete Porträts, Steigerungs-Assistent und **Ruhmeshalle** für verabschiedete Charaktere.
- **Spieleransicht (2. Fenster):** Separates Fenster für Beamer oder Zweitmonitor mit anpassbarer Skalierung (bis 250 %) und Kontrastmodus. Zeigt aktive Szene samt **Stimmung**, aktive Karte mit **Nebel des Krieges** (ohne verborgene Marker), Handouts, grobe Gegner-LP-Balken und eine **X-Karte**-Pause — ohne SL-Geheimnisse preiszugeben.
- **Dashboard & Sicherheit:** Spielwelt-Kalender mit Wetter und Quest-Fristen, **Spotlight-Zähler**, Fraktions-Ansehen (`-3` bis `+3`), **Lines & Veils**, **X-Karte**, **Pinnwand** als Spickzettel und **Abend abschließen** als 6-Schritte-Assistent.

### Welt & Vorbereitung
- **Story & Verknüpfungen:** Akte, Kapitel und Szenen, Plot-Hooks, Quests mit Fristen, Fraktionen, Hinweise (*enthüllt/verborgen*), interaktives **Beziehungsnetz** und Vorbereitungs-/Konsistenzprüfung.
- **Karten & Nebel:** Mehrere Karten pro Kampagne mit eingebetteten Bildern, Cursor-Zoom, Ortsmarkern, **Nebel des Krieges** (Pinsel zum Auf- und Zudecken) sowie ortsgebundenen **Begegnungstabellen** nach Tageszeit.
- **Bestiarium & Gegenstands-Bibliothek:** Kampagnenübergreifende Vorlagen in einer eigenen SQLite-Datenbank inkl. Facetten-Filter, Encounter-Baukasten (mit automatischer Nummerierung und Porträt-Übernahme) sowie kampagnenspezifischem Schlagwort-Filter (z. B. *keine Schusswaffen* in Fantasy).
- **Export, Import & Backups:** Kampagnen-Vorlagen (*Fantasy*, *Modern*, *Endzeit*), Übernahme von Inhalten zwischen Kampagnen, **Kompendium-Export** (SL- und Spielerfassung als Markdown/HTML), Live-Import aus dem [HTBAH-Wiki](https://howtobeahero.de) (inkl. Bildern und Lizenz-/Quellenvermerk), automatische WAL-Backups und vollständiges **Undo/Redo** über ein Changelog.

### KI-Assistent
- **Streaming-Chat** über **OpenRouter**, **OpenCode Zen**, **Command Code** oder lokales **Ollama**.
- Zwei getrennte Verläufe (**Spielabend** und **Vorbereitung**) sowie automatisches Laden von `Regelwerk.pdf` (mit kompakter Regel-Kurzfassung als Fallback).
- **43 Werkzeuge:** Lese- und Würfeltools laufen direkt; alle 25 schreibenden Werkzeuge erfordern vorab eine **Bestätigung im Dialog** und lassen sich pro KI-Antwort gemeinsam rückgängig machen.
- Namen von Kampagnen-Einträgen in KI-Antworten werden automatisch mit einem Klick in den passenden Tab verlinkt.

### Themes & Oberfläche
- **8 Farbschemata** jeweils in **Hell** und **Dunkel**: *Standard*, *Gruvbox*, *Nord*, *Dracula*, *Solarized*, *Catppuccin*, *Everforest* und *Tokyo Night*.
- Deutsch (`de`) und Englisch (`en`) umschaltbar.

---

## Tastenkürzel

| Kürzel | Aktion |
|---|---|
| `Strg+P` | Befehlspalette (Tabs, Würfelformeln, Tabellen, Suche, Pins, Regelwerk) |
| `Strg+F` | Globale Volltextsuche (FTS5 + Bestiarium) |
| `Strg+K` | Kampf-Tracker öffnen |
| `Strg+N` | Schnellnotiz anlegen |
| `Strg+X` | X-Karte im Spielerfenster umschalten |
| `Strg+Z` / `Strg+Shift+Z` | Letzte Änderung rückgängig machen / wiederherstellen |
| `Strg+1` … `Strg+8` | Zwischen den Haupttabs wechseln |

---

## Installation & Start (Rust / eframe)

### Voraussetzungen
- **Rust Toolchain** (Edition 2024, aktuelles `stable`)
- Linux-Systembibliotheken für `eframe` / `rfd` / GTK & Wayland/X11-Header
- Optional: `pdftotext` (aus `poppler-utils`), falls `Regelwerk.pdf` oder PDF-Abenteuer ausgelesen werden sollen

### Kompilieren & Starten

```bash
git clone https://github.com/Ninso112/Schirmwerk.git
cd Schirmwerk/rust
cargo run --release -p schirmwerk
```

Nützliche Start-Optionen:

```bash
# Eigenes Datenverzeichnis nutzen (z. B. zum Ausprobieren)
cargo run -p schirmwerk -- --data-dir /tmp/schirmwerk-test

# Fenster-Screenshot für Smoke-Tests speichern und direkt beenden
cargo run -p schirmwerk -- --screenshot /tmp/schirmwerk.png
```

Tests ausführen:

```bash
cd rust
cargo test --workspace
```

<details>
<summary>Electron/React-Referenzversion (Repository-Stamm)</summary>

Die ursprüngliche Electron-/React-Implementierung liegt weiterhin als Referenz im Projektstamm (Voraussetzung: Node.js ≥ 18):

```bash
npm install
npm run dev      # Vite + Electron zusammen starten
npm test         # Vitest-Testsuite
npm run lint     # ESLint
```

</details>

---

## KI einrichten

Unter **Einstellungen → API & Modell** wählst du das gewünschte Backend:

- **OpenRouter**, **OpenCode Zen** und **Command Code** nutzen jeweils eigene API-Keys ([openrouter.ai](https://openrouter.ai/keys), [opencode.ai](https://opencode.ai/auth), [commandcode.ai](https://commandcode.ai/provider)) oder alternativ Umgebungsvariablen (`OPENROUTER_API_KEY`, `OPENCODE_API_KEY`, `CMD_API_KEY`).
- **API-Keys** werden mit **AES-256-GCM** gegen ein lokal erzeugtes Geheimnis (`local_secret.bin`) verschlüsselt gespeichert und niemals im Klartext protokolliert.
- **Ollama** benötigt keinen Schlüssel; die Adresse wird gegen SSRF geprüft und akzeptiert ausschließlich Loopback- oder private IPv4-Adressen.
- Liegt eine `Regelwerk.pdf` im Arbeitsverzeichnis oder Projektstamm, wird der Text beim Start eingelesen. Unter **Einstellungen → System-Prompt** lässt sich zudem eine eigene Prompt-Vorlage mit Platzhaltern pflegen.

---

## Datenspeicherung

Alle Benutzerdaten liegen standardmäßig unter `~/.config/schirmwerk/` (unter Linux) bzw. dem konfigurierten `--data-dir`:

```text
kampagnen/<name>/kampagne.db   SQLite-Datenbank je Kampagne (inkl. eingebetteter Bilder & Chat)
bestiarium.db                  Kampagnenübergreifendes Bestiarium & Gegenstands-Bibliothek
backups/                       Automatische Online-Backups (max. 10 pro Kampagne)
config.json                    App-Einstellungen und verschlüsselte API-Keys
local_secret.bin               Lokaler AES-256-GCM-Schlüssel (Dateirechte 0600)
```

---

## Projektstruktur

```text
rust/
  schirmwerk-core/   UI-freie Kernlogik: Regeln, W100/Formeln, SQLite + FTS5,
                     Undo/Changelog, Bestiarium, Kompendium, KI-Client & 43 Tools
  schirmwerk/        Desktop-Oberfläche mit eframe/egui (Hauptfenster + Spielersicht)
src/                 Ursprüngliche Electron/React-Codebasis (Referenzspezifikation)
docs/                Architektur- und Werkzeug-Dokumentation
```

---

## Mitwirken

Beiträge sind willkommen — Details stehen in [CONTRIBUTING.md](CONTRIBUTING.md). Für Änderungen am Rust-Workspace sollten `cargo test --workspace` und `cargo build -p schirmwerk` ohne Warnungen durchlaufen.

## Lizenz

Dieses Projekt steht unter der **[GNU General Public License v3.0](LICENSE)**.  
*Regelwerk.pdf* ist nicht Bestandteil des Repositorys. Optional über den Live-Import geladene Abenteuer aus dem [HTBAH-Wiki](https://howtobeahero.de) stehen unter **CC BY-NC-SA 4.0** und behalten ihre Quellen- und Lizenzangaben beim Import bei.
