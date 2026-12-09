# KI-Tool-Referenz

Schirmwerk stellt dem KI-Assistenten 43 Werkzeuge zur Verfügung (alle Anbieter).
Die Schemata sind in `schirmwerk-core/src/tools.rs` als OpenAI-kompatibles
Function-Calling-Array definiert; die Ausführung erfolgt in
`schirmwerk-core/src/tool_executor.rs`.

Schreib-Tools (`WRITE_TOOLS`) erfordern eine explizite Bestätigung des
Spielleiters, bevor sie ausgeführt werden. Lese-Tools laufen automatisch.

## Lese-Tools

### read_all_characters
Listet alle Charaktere mit Name, Beruf und Lebenspunkten.
- **Args:** —
- **Beispiel-Output:** `Alice (Magierin): LP 10/10\nBob (Krieger): LP 8/10`

### read_character
Liest einen Charakter detailliert (Skills, Inventar, Hintergrund, Beziehungen).
- **Args:** `name: string`

### read_all_npcs
Listet alle NPCs mit Rolle, Disposition und LP.

### read_npc
Liest einen NPC detailliert (Angriffe, Fraktion, Besonderheiten).
- **Args:** `name: string`

### read_current_scene
Liest die aktuell aktive Szene (Status `'Aktiv'`).

### read_story_outline
Liest alle Szenen sortiert nach Akt/Kapitel.

### read_all_items

Alle Gegenstände des Abenteuers mit Art, Seltenheit, Anzahl und
Regelwirkung. Keine Parameter.

### read_bestiary

Durchsucht das Bestiarium — die Gegner-Vorlagen, die über alle Abenteuer
gelten. Alle Parameter sind optional und wirken zusammen: `setting`,
`species`, `combat_role`, `environment`, `tag`, `difficulty`, `suche`.

### roll_dice
Würfelt eine Formel (z.B. `3W6+5`).
- **Args:** `formula: string`
- **Unterstützt:** `D` und `W`, Modifier `+/-`

### read_item_library
Durchsucht die Gegenstands-Bibliothek (Vorlagen über alle Kampagnen).
Was der Gegenstands-Filter der Kampagne ausschliesst, fehlt.
- **Args:** `query?: string`

### read_clues
Liest die Hinweise und Geheimnisse mit Status (enthüllt oder verborgen).
- **Args:** —

### read_chronicle
Liest die Chronik der Spielwelt, sortiert nach Spielwelt-Zeit.
- **Args:** —

### search_rules
Durchsucht das ganze Regelwerk aus `Regelwerk.pdf` — auch den Teil, der nicht
mehr in den Prompt passt — und liefert bis zu fünf Stellen.
- **Args:** `query: string`

### roll_group_check
Gruppenprobe: jeder Spielercharakter würfelt W100 gegen seinen eigenen Wert
im genannten Skill; wer ihn nicht hat, würfelt nicht. Jeder Wurf landet im
Würfel-Log.
- **Args:** `skill: string`

### read_random_tables
Listet die Zufallstabellen der Kampagne mit der Zahl ihrer Einträge. Mit
`name` stattdessen die nummerierten Einträge dieser einen Tabelle.
- **Args:** `name?: string`

### roll_random_table
Zieht gleichverteilt einen Eintrag aus einer Zufallstabelle und schreibt
den Wurf (verdeckt) ins Würfel-Log.
- **Args:** `name: string`

### roll_skill_check
Führt eine HTBAH-W100-Probe durch und wertet nach Regelwerk aus (kritisch bis 10 % bzw. ab 90 + 10 % des Werts). Ohne passende Fähigkeit kann `skill` eine Begabung sein (Handeln, Wissen, Soziales) — dann ohne kritischen Erfolg.
- **Args:**
  - `character: string` – Name des Charakters
  - `skill: string` – Name des Skills

## Schreib-Tools (Bestätigung erforderlich)

### reveal_clue
Markiert einen Hinweis als enthüllt; das Datum wird festgehalten.
- **Args:** `title: string`

### add_chronicle_entry
Hält ein Ereignis in der Chronik fest — mit der aktuellen Zeit des
Spielwelt-Kalenders, falls er eingeschaltet ist.
- **Args:** `text: string`

### change_faction_reputation
Ändert das Ansehen der Gruppe bei einer Fraktion. Die Skala geht von -3
(verfeindet) bis +3 (verbündet); ab -2 meldet das Ergebnis Feindschaft.
- **Args:**
  - `name: string` – Name der Fraktion
  - `change: number` – z.B. `-1`

### create_clue
Legt einen Hinweis an, zunächst verborgen. Szene und Ort werden über
ihren Namen verknüpft; was nicht gefunden wird, meldet das Ergebnis.
- **Args:**
  - `title: string`
  - `text?: string`
  - `scene_title?: string`
  - `location_name?: string`

### show_to_players
Legt einen Text ins Spielerfenster, wie „An Spieler zeigen“. Gedacht für
„Was bisher geschah“; der Bestätigungsdialog zeigt den ganzen Text.
- **Args:**
  - `title: string`
  - `text: string` – Markdown

### create_random_table
Legt eine Zufallstabelle an. Leere Einträge fallen weg, höchstens 1000.
- **Args:**
  - `name: string`
  - `entries: string[]` – jeder Eintrag gleich wahrscheinlich

### create_character
- **Args:**
  - `name: string` (Pflicht)
  - `profession?: string`
  - `background?: string`
  - `hp?: number` (default 100, wie im Regelwerk)
  - `skills?: { Wissen?: {}, Soziales?: {}, Handeln?: {} }`

### update_character_hp
- **Args:**
  - `name: string`
  - `change: number` (positiv heilt, negativ schadet)

### update_character_skill
- **Args:**
  - `name: string`
  - `skill: string`
  - `value: number` (1–100)

### add_to_inventory / remove_from_inventory
- **Args:**
  - `character: string`
  - `item: string`

### create_item

Legt einen Gegenstand im Katalog des laufenden Abenteuers an — Fundstücke,
Beute, Belohnungen. Pflicht ist `name`; dazu `category`, `rarity`,
`description`, `effect`, `value`, `quantity`. Art und Seltenheit werden
gegen `ITEM_CATEGORIES` bzw. `ITEM_RARITIES` geprüft und fallen bei einem
erfundenen Wert auf `Ausrüstung` / `Gewöhnlich` zurück: ein freier Wert
wäre über die Filter der Oberfläche nie wieder auffindbar.

Gemeint ist der Bestand des Abenteuers, nicht das Gepäck einer einzelnen
Spielfigur — dafür ist `add_to_inventory` da.

### create_enemy_template

Legt eine Vorlage im Bestiarium an — sie gilt für **alle** Abenteuer, nicht
nur das laufende. Pflicht ist `name`; dazu `setting`, `species`,
`combat_role`, `environment`, `occurrence`, `tags`, `description`, `hp`,
`specials`, `difficulty`. Für einen Gegner nur in dieser Kampagne ist
`create_npc` das richtige Werkzeug.

### spawn_from_template

Setzt eine Vorlage als Gegner in das laufende Abenteuer ein.
`template_name` wird zuerst exakt, dann per Volltextsuche aufgelöst.
`count` (1–20, Standard 1) legt mehrere Exemplare mit laufender Nummer an —
die Grenze liegt bewusst unter der des Encounter-Baukastens.

### create_npc
- **Args:** `name`, `role?`, `description?`, `disposition?`,
  `category?`, `hp?`, `skills?`, `attacks?`

### update_npc / delete_npc
- **Args:** `name`, optional `fields` (Object mit zu ändernden Feldern)

### create_scene
- **Args:** `title`, `description?`, `act?`, `chapter?`

### update_scene_status
- **Args:** `title`, `status` (`Geplant` / `Aktiv` / `Abgeschlossen` / `Übersprungen`)

### add_plot_hook
- **Args:** `description: string`

### resolve_plot_hook
- **Args:** `description` (Substring-Match)

### create_location
- **Args:** `name`, `description?`, `atmosphere?`, `type?`

### create_session_log
- **Args:** `session_number?`, `date?`, `summary?`, `decisions?`, `cliffhanger?`

### add_session_note
- **Args:** `title`, `content?`, `folder?`

### link_npc_to_location
- **Args:** `npc_name`, `location_name`

### generate_recap
Erzeugt eine "Was bisher geschah"-Zusammenfassung der letzten Sessions.
- **Args:** `max_sessions?` (default 5), `style?` (z.B. `Episch`, `NPC-Perspektive`)
- **Hinweis:** Kein direkter Schreibvorgang, sondern Prompt-Bausatz.
