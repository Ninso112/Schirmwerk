# IPC-Channel-Referenz

Schirmwerk nutzt Electron IPC für die Kommunikation zwischen Renderer
(React) und Main (Node.js). Diese Datei listet alle verfügbaren Kanäle
auf. Konvention: `<domäne>:<aktion>`.

Alle Handler sind in `src/main/main.js` (`registerIpcHandlers()`)
registriert. Auf der Renderer-Seite erreichbar via
`window.electron.ipc.invoke(channel, ...args)`.

## Settings

| Channel                       | Richtung   | Payload                              | Rückgabe                  |
|-------------------------------|------------|--------------------------------------|---------------------------|
| `settings:get`                | R → M      | —                                    | PublicSettings            |
| `settings:set`                | R → M      | `SettingsInput`                      | gespeicherte Settings     |
| `settings:testConnection`     | R → M      | `{ apiKey?, model?, temperature?, maxTokens?, apiBackend?, ollamaEndpoint? }` | `{ ok, latencyMs, model, preview }` |
| `settings:getModels`          | R → M      | `{ apiBackend?, apiKey?, ollamaEndpoint? }` | `string[]` (Modell-IDs) |
| `settings:reset`              | R → M      | —                                    | PublicSettings (API-Key bleibt) |

## Kampagnen

| Channel              | Richtung   | Payload           | Rückgabe                          |
|----------------------|------------|-------------------|-----------------------------------|
| `campaign:list`      | R → M      | —                 | `string[]` (Kampagnen-Namen)      |
| `campaign:getActive` | R → M      | —                 | `string` (offene Kampagne)        |
| `campaign:create`    | R → M      | `name: string, vorlage?: 'fantasy'\|'modern'\|'endzeit'` | `string` (sanitized Name); die Vorlage füllt Tabellen, Gegenstands-Filter und Kalender |
| `campaign:switch`    | R → M      | `name: string`    | `string`                          |
| `campaign:export`    | R → M      | `name: string`    | `{ ok, canceled?, path? }`        |
| `campaign:import`    | R → M      | —                 | `{ ok, canceled?, name? }`        |
| `campaign:delete`    | R → M      | `name: string`    | `{ ok }`                          |
| `campaign:stats`     | R → M      | —                 | `{ groesse, bilder, bilderBytes, verwaist, verwaistBytes }` (offene Kampagne) |
| `campaign:cleanup`   | R → M      | —                 | `{ entfernt, frei }` — löscht Bilder ohne Verweis (auch keinen im Änderungsprotokoll), dann VACUUM |
| `campaign:listFrom`  | R → M      | `{ quelle, typ }` | `{ id, titel }[]` aus einer anderen Kampagne (nur lesend); `typ`: `random_tables`, `handouts`, `npcs`, `clues` |
| `campaign:copyFrom`  | R → M      | `{ quelle, typ, ids }` | `number` (übernommene Einträge; mit Bild bzw. Porträt, ohne Orts-/Szenenverweise) |

Events: `campaign:switched` (M → R, payload: `name`)

## Charaktere

| Channel                    | Richtung | Payload                | Rückgabe        |
|----------------------------|----------|------------------------|-----------------|
| `characters:getAll`        | R → M    | —                      | `Character[]`   |
| `characters:create`        | R → M    | `CharacterInput`       | `number` (neue ID) |
| `characters:update`        | R → M    | `{ id, data }`         | `number` (changes) |
| `characters:delete`        | R → M    | `id: number`           | —               |
| `hall:getAll`              | R → M    | —                      | Ruhmeshalle, neueste zuerst (`charakter` als Objekt) |
| `hall:farewell`            | R → M    | `{ id, data: { art: 'tot'\|'ruhestand', datum?, letzte_worte?, taten? } }` | ID des Eintrags — der Charakter wandert samt Porträt in die Halle |
| `hall:update`              | R → M    | `{ id, data }`         | Anzahl geänderter Zeilen |
| `hall:delete`              | R → M    | `id: number`           | Anzahl gelöschter Zeilen |
| `hall:restore`             | R → M    | `id: number`           | Charakter-ID (die alte, sofern frei) |
| `itemLibrary:list`         | R → M    | `{ suche?, gefiltert? }` | Vorlagen der Gegenstands-Bibliothek; mit `gefiltert` ohne das, was der Gegenstands-Filter der Kampagne ausschliesst |
| `itemLibrary:create`       | R → M    | `{ name, category?, rarity?, value?, description?, effect?, tags? }` | ID der Vorlage |
| `itemLibrary:update`       | R → M    | `{ id, data }`         | Anzahl geänderter Zeilen |
| `itemLibrary:delete`       | R → M    | `id: number`           | Anzahl gelöschter Zeilen |

## NPCs

| Channel          | Richtung | Payload      | Rückgabe      |
|------------------|----------|--------------|---------------|
| `npcs:getAll`    | R → M    | `filters?`   | `Npc[]`       |
| `npcs:create`    | R → M    | `NpcInput`   | `number`      |
| `npcs:update`    | R → M    | `{ id, data }` | `number`    |
| `npcs:delete`    | R → M    | `id`         | —             |

## Story (Szenen, Plot-Hooks)

| Channel              | Richtung | Payload        | Rückgabe          |
|----------------------|----------|----------------|-------------------|
| `story:getAll`       | R → M    | `filters?`     | `Scene[]`         |
| `story:create`       | R → M    | `SceneInput`   | `number`          |
| `story:update`       | R → M    | `{ id, data }` | `number`          |
| `story:delete`       | R → M    | `id`           | —                 |
| `story:reorder`      | R → M    | `id[]`         | —                 |
| `plotHooks:getAll`   | R → M    | `filters?`     | `PlotHook[]`      |
| `plotHooks:create`   | R → M    | `PlotHookInput` | `number`         |
| `plotHooks:resolve`  | R → M    | `id`           | —                 |
| `plotHooks:delete`   | R → M    | `id`           | —                 |
| `plotHooks:reorder`  | R → M    | `id[]`         | —                 |

## Locations, Sessions, Notes, Quests, Factions, Items, Zufallstabellen, Karten, Chronik, Handouts, Hinweise

Folgen dem gleichen `<domäne>:{getAll, create, update, delete}`-
Schema wie oben. Die Kanäle heißen `locations:`, `sessions:`, `notes:`,
`quests:`, `factions:`, `items:`, `randomTables:`, `maps:`, `chronicle:`, `handouts:` und `clues:`.
`clues:*` führt Hinweise (`title`, `text`, `revealed`, `linked_scene_id`, `linked_location_id`, `notes`); `revealed_at` setzt der Hauptprozess, wenn sich `revealed` ändert. Orte tragen `encounters` (Begegnungstabelle, JSON).
`handouts:*` verwaltet vorbereitete Handouts (`title`, `text`, `image_path`) mit Changelog.
Quests tragen optional `deadline_minutes` (Frist in Spielwelt-Zeit).
`randomTables:*` speichert `entries` als Liste von Texten.

`maps:*` verwaltet die Karten einer Kampagne (`name`, `image_path`, `fog` als
JSON des Nebels) ohne Changelog. `maps:getAll` liefert sie ohne Filter;
`maps:delete` entfernt auch die Marker der Orte auf dieser Karte. Welche
Karte das Spielerfenster zeigt, steht in `meta:get('activeMapId')`. Orte
verweisen über `map_id` auf ihre Karte.

`chronicle:*` hält Ereignisse der Spielwelt fest (`text`, `world_minutes` als
Zeit des Spielwelt-Kalenders oder `null`); `chronicle:getAll` sortiert nach
Spielwelt-Zeit, Einträge ohne Zeit hinten.

## Bilder

| Channel         | Richtung | Payload                         | Rückgabe |
|-----------------|----------|---------------------------------|----------|
| `images:choose` | R → M    | `{ zweck: 'karte' \| 'handout' }` | `{ ok, ref: 'bild:<id>', name }` oder `{ ok: false, canceled? , error? }` |
| `images:get`    | R → M    | `ref: 'bild:<id>'`              | Data-URL oder `null` |

Karten- und Handout-Bilder liegen als Data-URL in der Kampagne (Tabelle
`images`), damit Export und Sicherung sie mitnehmen. Ältere Dateipfade werden
beim Öffnen einer Kampagne eingebettet, sofern die Datei noch existiert.

## Regelwerk

| Channel        | Richtung | Payload         | Rückgabe |
|----------------|----------|-----------------|----------|
| `rules:search` | R → M    | `query: string` | `{ verfuegbar, treffer: [{ ausschnitt, position }] }` |

Durchsucht den vollständigen Text aus `Regelwerk.pdf` (der System-Prompt
bekommt nur den Anfang). `verfuegbar` ist `false`, wenn kein PDF geladen ist.

`story:reorder`, `quests:reorder`, `factions:reorder` und `plotHooks:reorder` nehmen die IDs
in der per Drag-and-Drop gesetzten Reihenfolge und schreiben `sort_order`
(ohne Changelog-Eintrag — Verschieben ist keine inhaltliche Änderung).
Neue Einträge landen hinten.

`items:getAll` nimmt optional Filter (`category`, `rarity`, `name`,
`location_id`) und liefert nach Seltenheit absteigend, bei Gleichstand
nach Namen.

## Context & Changelog

| Channel             | Richtung | Payload      | Rückgabe       |
|---------------------|----------|--------------|----------------|
| `context:build`     | R → M    | —            | `Context`      |
| `changelog:getAll`  | R → M    | `limit?`     | `ChangelogEntry[]` (neueste zuerst; Standard 200, höchstens 1000) |
| `changelog:undo`    | R → M    | `id`         | `{ ok, message? }` |
| `changelog:redo`    | R → M    | `id`         | `{ ok, message? }` |
| `changelog:forEntry` | R → M   | `{ table, id }` | `ChangelogEntry[]` (neueste zuerst) — Verlauf eines Eintrags; `table` wie die Suchtreffer-Typen |
| `changelog:undoRequest` | R → M | `requestId` | `{ ok, anzahl, fehler }` — nimmt alle Änderungen einer KI-Antwort zurück |

Werkzeug-Aufrufe der KI schreiben ihre Changelog-Einträge mit `source = 'ki:<requestId>'`;
nach dem Zurücknehmen wird daraus `ki:<requestId>:zurueck`. `chat:history` liefert je
Nachricht `request_id` und `aenderungen` (noch zurücknehmbare Änderungen), ebenso das
Ergebnis von `chat:sendMessage`.

## KI-Chat

| Channel             | Richtung | Payload                              | Rückgabe                  |
|---------------------|----------|--------------------------------------|---------------------------|
| `chat:sendMessage`  | R → M    | `MessagesInput`                      | `{ requestId, content }`  |
| `chat:abort`        | R → M    | `requestId`                          | `{ ok }`                  |
| `chat:history`      | R → M    | —                                    | `ChatMessage[]` (max. 500)|
| `chat:clearHistory` | R → M    | —                                    | `{ ok }`                  |

Events: `chat:streamChunk` (M → R, payload: `{ requestId, delta?, done?, error?, aborted? }`)

`chat:abort` bricht eine laufende Anfrage ab; der Hauptprozess hält dafür je
`requestId` einen `AbortController`. Zusätzlich wacht ein Zeitlimit
(`CHAT_TIMEOUT_MS`, 90 s). Es ist ein **Leerlauf**-Limit: die Uhr wird bei
jedem Textstück zurückgesetzt, eine lange Antwort darf also beliebig lange
dauern, solange sie fliesst. Ein Abbruch — ob durch den Nutzer oder das
Zeitlimit — wird nicht wiederholt; sonst wartete man nach dem Abbrechen noch
einmal so lange.

## Tool-Bestätigungen

| Channel                    | Richtung | Payload              | Rückgabe |
|----------------------------|----------|----------------------|----------|
| `tool:confirmRequest` (M→R) | Event  | `{ requestId, toolName, toolArgs, isWrite, humanDescription }` | — |
| `tool:confirmCancel` (M→R) | Event  | `{ requestId }` — die Anfrage wurde abgebrochen, der Dialog schliesst sich | — |
| `tool:confirmResponse` (R→M) | —     | `{ requestId, approved: boolean }` | — |

## Volltextsuche

| Channel          | Richtung | Payload     | Rückgabe                |
|------------------|----------|-------------|-------------------------|
| `search:global`  | R → M    | `query`     | `SearchResult[]` (max. 50) |

Durchsucht **zwei** Datenbanken und führt die Treffer in einer Liste
zusammen: die Kampagnen-Datenbank (FTS5 wo vorhanden, sonst `LIKE`) und
das globale Bestiarium in `bestiarium.db` (`LIKE`, eigene Verbindung).
Vorlagen erscheinen als `type: 'enemy_templates'` mit dem Label
*Bestiarium*; `TYPE_TABS` in `SearchModal.jsx` schickt einen Klick darauf
in den Gegner-Reiter.

Das Bestiarium wird auch dann durchsucht, wenn **keine** Kampagne offen
ist — es gilt kampagnenübergreifend und hängt nicht an `getDb()`.

## Combat

| Channel          | Richtung | Payload     | Rückgabe            |
|------------------|----------|-------------|---------------------|
| `combat:load`    | R → M    | —           | `CombatState \| null` |
| `combat:save`    | R → M    | `CombatState` | `{ ok }`          |
| `combat:clear`   | R → M    | —           | `{ ok }`            |

## Kampagnen-Metadaten

Kleinigkeiten, die in keine Fachtabelle gehören und mit der Kampagne
exportiert werden sollen. Der Schlüssel wird gegen eine Whitelist geprüft
(`META_KEYS` in `src/main/database/meta.js`).

| Channel      | Richtung | Payload             | Rückgabe          |
|--------------|----------|---------------------|-------------------|
| `meta:get`   | R → M    | `key: string`       | `string \| null`  |
| `meta:set`   | R → M    | `{ key, value }`    | `string`          |

## Dice-Log

| Channel           | Richtung | Payload      | Rückgabe          |
|-------------------|----------|--------------|-------------------|
| `diceLog:append`  | R → M    | `DiceLogEntry` | `{ ok, id }`     |
| `diceLog:list`    | R → M    | `{ limit?, character? }` | `DiceLogEntry[]` |
| `diceLog:clear`   | R → M    | —            | `{ ok }`          |

## Backups

| Channel           | Richtung | Payload              | Rückgabe                      |
|-------------------|----------|----------------------|-------------------------------|
| `backups:create`  | R → M    | `campaignName`       | `{ ok, path }`                |
| `backups:list`    | R → M    | `campaignName?`      | `BackupInfo[]`                |
| `backups:prune`   | R → M    | `campaignName, keep` | `{ ok, removed }`             |
| `backups:restore` | R → M    | `{ name, path }`     | `{ ok, safety }` / `{ ok: false, error }` |

`backups:restore` schliesst die Datenbank, legt eine Sicherheitskopie des
aktuellen Stands an, ersetzt die Datei und öffnet die Kampagne neu. Der
Pfad muss im Backup-Ordner liegen; alles andere wird abgewiesen.

**Sicherungen vor Migrationen** tragen `vor-migration` im Namen
(`Ravenna-vor-migration-2026-09-06T20-36-52.db`). `backups:list` liefert
sie wie jede andere, sie sind also über die Oberfläche zurückspielbar —
`backups:prune` lässt sie aber liegen und zählt sie nicht gegen das
Kontingent. Eine Schema-Änderung ist unumkehrbar; ihre Sicherung darf
nicht nach zehn Auto-Backups verschwinden.

## Dialog

| Channel           | Richtung | Payload           | Rückgabe       |
|-------------------|----------|-------------------|----------------|
| `dialog:openFile` | R → M    | `{ title?, filters? }` | `string \| null` (Pfad) |
| `adventure:open` | R → M    | — | `{ name, text } \| null` — Dateidialog (PDF, Markdown, Text) und ausgelesener Text für den Abenteuer-Import |
| `wiki:adventures` | R → M    | — | `Array<{ titel, art }>` — fertige Abenteuer aus dem HTBAH-Wiki (`art`: offiziell, bestaetigt, wild) |
| `wiki:adventure` | R → M    | `titel` | `{ titel, text, quelle, lizenz, bilder }` — ein Abenteuer als Text samt seinen Bildern (`{ name, breite, hoehe, seite }`); die Adresse (howtobeahero.de) steht im Hauptprozess fest |
| `wiki:imagePreview` | R → M    | `name` | Data-URL — kleine Vorschau eines Wiki-Bildes |
| `wiki:imageImport` | R → M    | `{ name, ziel, npcId?, abenteuer? }` | `{ ok, id? }` — Wiki-Bild als Handout (`ziel: 'handout'`, mit Quellenangabe), Karte (`'karte'`) oder NSC-Porträt (`'portrait'`) in die Kampagne |

## Globale Events (M → R)

| Event                 | Payload                  | Bedeutung                              |
|-----------------------|--------------------------|----------------------------------------|
| `app:openSettings`    | —                        | Menü/Kürzel: Einstellungen öffnen      |
| `campaign:new`        | —                        | Menü: Neue Kampagne                    |
| `campaign:open`       | —                        | Menü: Kampagne öffnen                  |
| `campaign:switched`   | `name: string`           | DB wurde auf andere Kampagne umgestellt |
| `spieler:aktualisieren` | `grund: string` (Kanalname) | Spielerfenster soll seinen Stand neu holen |

## Sicherheits-Hinweise

- Alle SQL-Operationen gehen durch `database/_core.js` mit Whitelist (kein
  direkter SQL-String aus User-Input)
- Markdown-Rendering via `SafeMarkdown` (rehype-sanitize aktiv)
- Kampagnen-Pfade über `sanitizeName` + `ensureWithin` validiert
- `setTimeout` für Bestätigungen mit `clearTimeout` aufgelöst

## Spieler-Fenster

Zweites Fenster für Beamer oder zweiten Monitor. Es lädt dasselbe Bundle
mit dem Hash `#spieler`; der Renderer schaltet daraufhin auf `PlayerView`
um. Die Ansicht holt ihre Daten über die normalen Lese-Kanäle — angestossen
durch `spieler:aktualisieren`, zusätzlich alle 15 Sekunden als Netz.

Der Anstoss entsteht **zentral**: `registerIpcHandlers()` legt sich einmalig
um `ipcMain.handle` und benachrichtigt das Spielerfenster nach jedem
Handler, dessen Kanal nicht in `NUR_LESENDE_KANAELE` steht. Die Liste führt
also die *lesenden* Kanäle, nicht die schreibenden — ein neuer Kanal, den
niemand einträgt, löst dadurch ein überflüssiges Neuladen aus statt ein
veraltetes Bild stehenzulassen. Nach der Registrierung wird `ipcMain.handle`
wieder auf das Original zurückgesetzt.

| Channel          | Richtung | Payload | Rückgabe                     |
|------------------|----------|---------|------------------------------|
| `player:isOpen`  | R → M    | —       | `boolean`                    |
| `player:toggle`  | R → M    | —       | `boolean` (Zustand danach)   |

Events: `player:state` (M → R, payload: `boolean`) — meldet dem
Spielleitungs-Fenster, wenn das Spieler-Fenster über seinen eigenen
Schliessknopf verschwindet. Und `spieler:aktualisieren` (M → R) in die
Gegenrichtung, siehe oben.

## Bestiarium

Gegner-Vorlagen gelten kampagnenübergreifend und liegen deshalb in einer
eigenen Datei (`bestiarium.db` neben `config.json`), nicht in der
Kampagnen-Datenbank. Das Modul hält dafür eine eigene Verbindung: `_core.js`
schliesst seine Instanz bei jedem Kampagnenwechsel.

Sechs unabhängige Merkmale filtern die Liste, alle greifen gleichzeitig:

| Feld          | Beispiele                          |
|---------------|------------------------------------|
| `setting`     | Fantasy, Endzeit, Gegenwart        |
| `species`     | Mensch, Ork, Untot, Konstrukt      |
| `combat_role` | Anführer, Handlanger, Schütze      |
| `environment` | Wald, Stadt, Untergrund, Ödland    |
| `occurrence`  | Einzelgänger, Rudel, Horde, „3–6"  |
| `tags`        | fliegt, feuerimmun (frei, mehrere) |

Alle sind freier Text. `bestiary:facets` liefert die tatsächlich vergebenen
Werte samt Anzahl, aus denen die Oberfläche ihre Filterleisten baut — Werte
ohne einen einzigen Eintrag erscheinen gar nicht erst.

Schlagworte liegen als `,fliegt,untot,` in einer Spalte; die umschliessenden
Kommas sorgen dafür, dass ein Filter auf `fliegt` nicht auf `entfliegt` passt.

Sicherungen des Bestiariums laufen mit dem Auto-Backup der Kampagne mit und
liegen im selben Ordner unter dem Namen `bestiarium.global-<zeit>.db`. Der
Punkt darin ist Absicht: `sanitizeName` entfernt ihn aus Kampagnennamen, eine
Kampagne kann diesen Namen also nicht tragen und die Bestände vermischen sich
nicht beim Aufräumen.

Ältere `bestiarium.db`-Dateien bekommen fehlende Spalten beim Öffnen per
`ALTER TABLE` nachgerüstet. Die Indizes laufen bewusst erst danach: im selben
`exec()` würde ein `CREATE INDEX` auf eine noch fehlende Spalte werfen.

| Channel             | Richtung | Payload                                        | Rückgabe                        |
|---------------------|----------|------------------------------------------------|---------------------------------|
| `bestiary:list`     | R → M    | `{ setting?, species?, combatRole?, environment?, occurrence?, tag?, difficulty?, suche? }` | `Template[]` |
| `bestiary:facets`   | R → M    | —                                              | `{ settings[], species[], combatRoles[], environments[], occurrences[], tags[] }` |
| `bestiary:get`      | R → M    | `id`                                           | `Template \| null`              |
| `bestiary:create`   | R → M    | `Template`                                     | `number` (neue ID)              |
| `bestiary:update`   | R → M    | `{ id, data }`                                 | `number`                        |
| `bestiary:delete`   | R → M    | `id`                                           | `{ ok }`                        |
| `bestiary:backups`  | R → M    | —                                              | `BackupInfo[]`                  |
| `bestiary:backupNow`| R → M    | —                                              | `{ ok, path }`                  |
| `bestiary:restoreBackup` | R → M | `backupPath`                                | `{ ok, safety }`                |

`'Alle'` und Leerwerte in den Filtern bedeuten "nicht filtern". Die Suche
läuft als LIKE über Name, Beschreibung, Besonderheiten und Schlagworte;
`%` und `_` werden escapt, damit sie wörtlich gelten.

## Porträtbilder

Bilder für Charaktere, NSCs und Bestiarium-Vorlagen. Sie liegen als
Data-URL in einer eigenen Tabelle `portraits` — in der Kampagnen-Datenbank
für `character` und `npc`, im Bestiarium für `template`.

**Warum in der Datenbank und nicht als Dateipfad:** die App verspricht, dass
eine Kampagne genau eine Datei ist. Mit Pfaden wären die Porträts nach einem
Export weg, und man sähe leere Rahmen ohne zu wissen warum.

**Warum eine eigene Tabelle:** die Listenansichten laden alle Datensätze auf
einmal. Läge das Bild als Spalte in `characters`, ginge bei jedem Öffnen
eines Tabs ein Base64-Blob je Zeile durch die IPC-Brücke. So wird ein Bild
nur gelesen, wenn ein Bogen aufgeschlagen wird.

Beim Import verkleinert `nativeImage` das Bild auf `PORTRAIT_HOEHE` (320 px)
und wählt zwischen PNG und JPEG das kleinere Ergebnis. Quelldateien über
20 MB werden abgewiesen.

| Channel            | Richtung | Payload                                  | Rückgabe                        |
|--------------------|----------|------------------------------------------|---------------------------------|
| `portrait:get`     | R → M    | `{ type, id }`                           | `string \| null` (Data-URL)     |
| `portrait:choose`  | R → M    | `{ type, id }`                           | `{ ok, dataUrl, bytes }` / `{ ok: false, canceled\|error }` |
| `portrait:getMany` | R → M    | `[{ type, id }, …]`                      | `{ "typ:id": dataUrl, … }`      |
| `portrait:copy`    | R → M    | `{ fromType, fromId, toType, toId }`     | `{ ok }`                        |
| `portrait:delete`  | R → M    | `{ type, id }`                           | `{ ok }`                        |

`type` wird gegen `PORTRAIT_TYPEN` geprüft, die Data-URL beim Schreiben **und**
beim Lesen gegen `istBildDataUrl` — der Wert landet direkt in einem `img src`,
und die Datenbank könnte von Hand bearbeitet worden sein.

`portrait:getMany` gibt es für die Spieleransicht: sie fragt im
Zwei-Sekunden-Takt ab und hätte sonst je Kampfteilnehmer einen eigenen
Aufruf. Sie merkt sich auch die Nicht-Treffer, damit nicht dauernd nach
Bildern gefragt wird, die es nicht gibt.

Ob die Spieleransicht Porträts überhaupt zeigt, entscheidet
`ui.playerPortraits` in den Einstellungen — standardmässig aus.

`portrait:copy` läuft, wenn aus einer Vorlage ein Gegner wird: einzeln über
„Einsetzen", gruppenweise über den Encounter-Baukasten und über das
KI-Werkzeug `spawn_from_template`.

