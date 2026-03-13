# Schirmwerk

> Der digitale SL-Schirm für **How to be a Hero** — Kampagnen verwalten, Würfel werfen, Welten bauen, KI an deiner Seite.

---

![Electron](https://img.shields.io/badge/Electron-28-47848F?style=flat-square&logo=electron&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-better--sqlite3-003B57?style=flat-square&logo=sqlite&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-ES2024-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![CSS](https://img.shields.io/badge/CSS-Vanilla-1572B6?style=flat-square&logo=css3&logoColor=white)
![License](https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square&logo=gnu&logoColor=white)

---

## Features

- **KI-Assistent** — Kontextsensitiver Chat via OpenRouter API (OpenAI-kompatibel, Streaming) und lokalen Modellen via Ollama
- **Kampagnen-Management** — Akte, Szenen, Plot-Hooks und Timeline in einer strukturierten Übersicht
- **Session-Log** — Sitzungsprotokoll mit Notizen und automatischer "Was bisher geschah"-Zusammenfassung durch die KI
- **Karte** — Zoom/Pan-Karte mit Markern und Orts-Datenbank
- **Kampf-Tracker** — Initiative, LP-Balken und Statuseffekte mit Datenbank-Persistierung
- **Würfel** — W4 bis W100, Formel-Eingabe (NdM±X)
- **Charaktere & NSCs** — CRUD mit Portrait-Upload
- **Einstellungen** — API-Keys, System-Prompt-Anpassung, Dark/Light Mode, Schriftgröße

## Tech Stack

| Bereich | Technologie |
|---|---|
| Framework | Electron 28 + React 19 |
| Build | Vite 6 + `@vitejs/plugin-react-swc` |
| Datenbank | better-sqlite3 (WAL, Foreign Keys) |
| KI | OpenRouter API / Ollama (SSE Streaming) |
| PDF | pdf-parse (HTBAH-Regelwerk) |
| Markdown | react-markdown + remark-gfm |
| Styling | Vanilla CSS (Dark + Light Mode) |
| Verschlüsselung | Electron safeStorage + AES-256-GCM |

## Voraussetzungen

- [Node.js](https://nodejs.org/) ≥ 18
- [npm](https://www.npmjs.com/) ≥ 9
- Optional: [Ollama](https://ollama.ai/) für lokale KI-Modelle

## Installation

```bash
git clone https://github.com/Ninso112/Schirmwerk.git
cd Schirmwerk
npm install
```

## Entwicklung

```bash
npm run dev      # Vite Dev-Server starten
npm start        # Electron-App starten
npm run lint     # ESLint ausführen
```

## Build

```bash
npm run build    # Produktions-Build
```

## Projektstruktur

```
Schirmwerk/
├── src/
│   ├── main/
│   │   ├── main.js          # Electron Hauptprozess + IPC-Handler
│   │   ├── api.js           # OpenRouter/Ollama API Client
│   │   ├── database.js      # SQLite Datenbankschicht + Migrations
│   │   ├── settings.js      # Einstellungen + Verschlüsselung
│   │   ├── systemPrompt.js  # System-Prompt-Builder (PDF + Custom)
│   │   ├── toolExecutor.js  # KI Tool-Use Dispatcher
│   │   ├── preload.js       # Context Bridge (sicheres IPC)
│   │   └── ...
│   ├── renderer/
│   │   ├── components/
│   │   │   ├── App.jsx           # Hauptlayout + Tab-Routing
│   │   │   ├── ChatPanel.jsx     # KI-Chat mit Streaming + Quick-Prompts
│   │   │   ├── StoryTab.jsx      # Akt/Szenen-Baum + Plot-Hooks
│   │   │   ├── LogTab.jsx        # Session-Log + Notizen
│   │   │   ├── MapTab.jsx        # Karte + Orts-Datenbank
│   │   │   ├── CombatTracker.jsx # Kampf-Modal
│   │   │   ├── DiceTab.jsx       # Würfel-Rechner
│   │   │   └── SettingsDialog.jsx
│   │   ├── hooks/
│   │   │   ├── useChat.js        # Chat-State-Management
│   │   │   └── useToast.js       # Toast-Notifications
│   │   └── styles/
│   │       └── global.css        # Gesamtes Styling (~1750 Zeilen)
│   └── shared/
│       └── tools.js              # KI Tool-Definitionen (JSON Schema)
├── data/kampagnen/               # Kampagnen-Daten
├── Regelwerk.pdf                 # HTBAH-Regelwerk
└── package.json
```

## KI Tool-Use

Der KI-Assistent kann direkt auf die SQLite-Datenbank zugreifen — lesen und (nach Bestätigung) schreiben:

- Szenen, Plot-Hooks und Orte anlegen/bearbeiten
- Session-Logs erstellen und Notizen hinzufügen
- NSCs mit Orten verknüpfen
- Zusammenfassungen generieren

Schreibende Aktionen erfordern eine explizite Bestätigung im Dialog.

## Lizenz

Dieses Projekt steht unter der [GNU General Public License v3.0](LICENSE).
