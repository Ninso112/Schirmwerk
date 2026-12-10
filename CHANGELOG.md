# Changelog

Alle nennenswerten Änderungen an Schirmwerk.

## [Unreleased]

## [0.2.0] - 2026-12-10

### Neu
- **Volltextsuche (FTS5) für JSON-Felder:** Die globale Suche indexiert nun auch
  Charakter-Fähigkeiten (`skills`), Inventar (`inventory`), NSC-Fähigkeiten und
  -Angriffe (`attacks`), Notiz-/Gegenstands-Schlagworte (`tags`) sowie
  Bestiariums-Skills/-Angriffe — inkl. idempotenter FTS5-Migration bestehender
  Kampagnen-Datenbanken und lesbarer Treffer-Ausschnitte ohne rohes JSON.
- **Unit-Tests für `schirmwerk`:** Erste Oberflächentests für Spielerfenster
  (`lese_player_handout`, `hp_stufe`), Farbpaletten, Hotkey-Zuordnung, Tab-i18n
  und Such-Sprungziele.
- **Release-Workflow:** Baut neben Linux x86_64 und Windows x86_64 nun auch
  macOS (Apple Silicon) und prüft Clippy vor dem Build.

### Geändert
- **Übersetzungen (de/en):** Gesamte Oberfläche (Haupt-Tabs, Sub-Tabs,
  Spielerfenster, Einstellungsdialog, Befehlspalette, Kampf-Tracker, Chat-Begrüßung
  und Schnell-Prompts) durchgehend auf `t(...)`/`t_params(...)` umgestellt;
  alter `Math.random()`-Hinweis in den Sprachdateien bereinigt.
- **UI-Feinschliff & Layout-Fixes:** Zweizeilige Kopfleiste verhindert Überlappung
  mit aktivem Spielwelt-Kalender; Charakter-Übersichtskarten vertikal gerendert
  mit begrenzter Breite statt Überlauf; rechte Spalte im Würfel-Tab (Gruppenprobe,
  Namensgenerator) umbrechend; fehlende Emoji-/Pfeil-Glyphen (`□`) durch sauber
  dargestellte Zeichen ersetzt; optionale `--tab`-CLI-Option für Screenshot-Checks.
- **Code-Qualität & CI:** Alle Clippy-Warnungen im Workspace behoben und
  `cargo clippy --workspace --all-targets -- -D warnings` in CI aufgenommen.

## [0.1.0] - 2026-12-09

### Neu
- **Reiner Rust-Workspace (`schirmwerk-core` + `schirmwerk`):** Kompletter
  Neuaufbau auf `eframe`/`egui` 0.38 und `rusqlite` 0.43 (SQLite + FTS5 +
  Online-Backups, AES-256-GCM-Key-Verschlüsselung, 43 KI-Werkzeuge mit
  Bestätigungs-Warteschlange, zweites Spielerfenster als eigener Viewport).
  Die frühere Electron-App wurde entfernt.
- **Release-Workflow:** Automatische Release-Builds für Linux x86_64 und
  Windows x86_64 inkl. `SHA256SUMS.txt` beim Tag-Push (`v*`).
- **Den Spielern bekannt** an NSCs, Orten und Fraktionen (Spalte `bekannt`):
  die Spielerfassung des Kompendiums zeigt nur Bekanntes. Neue Einträge sind
  unbekannt; was es beim Update schon gab, bleibt bekannt. „An Spieler zeigen“
  an einem Ort macht ihn bekannt. `read_all_npcs`/`read_npc` markieren
  Unbekannte, `update_npc` kann `bekannt` setzen, „Was bisher geschah“ lässt
  sie weg.

### Neu
- **Fertige Abenteuer aus dem HTBAH-Wiki** im Abenteuer-Import: „Aus dem
  HTBAH-Wiki…“ listet die offiziellen, bestätigten und „wilden“ Abenteuer von
  howtobeahero.de; das gewählte wird geladen und geht wie ein eigener Text an
  die KI. Die Inhalte stehen unter CC BY-NC-SA 4.0 und werden live geladen statt
  mitgeliefert; Quelle und Lizenz stehen im Importtext.
- **Bilder der Wiki-Abenteuer**: Vorschau aller Bilder des gewählten
  Abenteuers (ohne Wiki-Symbole); jedes lässt sich als Handout (mit
  Quellenangabe), als Karte oder als Porträt eines NSC übernehmen. Ein
  quadratisches Bild mit dem Namen eines NSC wird als dessen Porträt
  vorgeschlagen. Die Download-Adresse ermittelt der Hauptprozess selbst und
  lädt nur von howtobeahero.de.

### Geändert
- Die Spielerkarte zeigt nur noch Marker von Orten, die „den Spielern bekannt“
  sind; ein geheimes Versteck verriet sich sonst samt Namen. „An Spieler
  zeigen“ am Ort macht ihn bekannt.

### Geändert: alles nach dem Grundregelwerk (Regelwerk.pdf)
- `update_character_hp` nennt die Folgen nach Regelwerk (bewusstlos unter
  10 LP oder bei mehr als 60 LP Verlust auf einmal, tot bei 0), wie der
  Kampf-Tracker. `create_character` deckelt Fähigkeiten bei 100.
- **Kritische Würfe** wie auf Seite 20: kritischer Erfolg bis 10 % des Werts,
  kritischer Misserfolg ab 90 + 10 % bis 100 (kaufmännisch gerundet). Ein
  Pasch ist nichts Besonderes mehr; „Gold-/Schwarzzahl“ heissen jetzt
  kritischer Erfolg/Misserfolg.
- **Würfe auf Begabungen** haben keinen kritischen Erfolgsbereich. Ohne
  passende Fähigkeit würfeln `roll_skill_check`, `roll_group_check` und die
  Gruppenprobe auf den Begabungswert (Handeln, Wissen, Soziales); im
  Würfel-Tab gibt es dafür den Schalter „Wurf auf eine Begabung“.
- **Initiative** = 1W10 + Begabungswert Handeln (4.1). Vorher ein eigener
  „Initiative“-Skill oder der beste Handeln-Skill / 10. NSCs nehmen einen
  Wert „Handeln“ aus ihren Skills, sonst wie bisher den besten Skill / 10.
- Würfel-Tab: Sofortwürfe nur noch W10 und W100 (das Regelwerk kennt keine
  anderen); andere Würfel gehen weiter über das Formelfeld.
- Statuseffekte im Kampf beschreiben keine erfundenen Regeln mehr
  („1W4 Schaden je Zug“); die Folgen legt die Spielleitung fest.
- KI: Kurzfassung und Verhaltensregeln im Systemprompt nennen die Regeln des
  Regelwerks (kritische Bereiche, Begabungsproben, Geistesblitz, LP,
  Initiative, Parade, Schaden) statt der Pasch-Regel.

### Behoben (Fehlersuche)
- **KI-Rückfrage: automatische Genehmigung liess sich nicht mehr abschalten.**
  Das Häkchen stand nur im Rückfrage-Dialog — und der erschien danach nie
  wieder. Zudem galt es über jeden Neustart hinweg, obwohl das nur „Als
  Standard“ verspricht. Jetzt gilt es bis zum Neustart; solange es an ist,
  steht unten links „Die KI schreibt ohne Rückfrage — Wieder fragen“.
- KI-Rückfrage: liefen Spielabend- und Vorbereitungs-Chat zugleich,
  überschrieb die zweite Rückfrage die erste; die blieb unbeantwortet und
  wurde nach zwei Minuten abgelehnt. Jetzt eine Warteschlange.
- Dashboard: nach jeder KI-Änderung oder Strg+Z verschwand es kurz hinter
  „Lade…“ und baute sich neu auf — halb getipptes Wetter war danach weg.
- Druck-Export eines Charakters: das Alter fehlte (Zahlen wurden beim
  Maskieren verschluckt); die LP gingen unmaskiert ins HTML.
- **Sicherheit: Spielerfenster ohne Navigationsschutz.** Ein Link in einem
  Handout-Text (Wiki-Abenteuer, `show_to_players`) leitete das
  Spielerfenster beim Anklicken auf die fremde Seite um — und die bekam über
  das Preload-Skript Zugriff auf alle IPC-Kanäle, bis zum Löschen einer
  Kampagne. Beide Fenster teilen jetzt denselben Schutz; externe Links gehen
  in den Browser. Zugleich enger: erlaubt ist nur die eigene Oberfläche, nicht
  jede lokale Datei (`src/main/navigation.js`).
- Preload: Listener bekommen nicht mehr das rohe IPC-Event (dessen `sender`
  ist der volle `ipcRenderer`), sondern nur die Nutzdaten — Punkt der
  Electron-Sicherheitscheckliste.
- **Bilder der falschen Kampagne**: Karten- und Handoutbilder heissen je
  Kampagne „bild:1“, „bild:2“ …; der Bild-Cache merkte sie nur nach dieser
  Nummer. Nach einem Kampagnenwechsel zeigten Karte, Handouts und das
  Spielerfenster Bilder der vorigen Kampagne. Ebenso die Porträts im
  Spielerfenster — dort kam auch ein neu gewähltes Porträt erst nach dem
  Neuöffnen an. Das Spielerfenster erfährt jetzt vom Kampagnenwechsel.
- **Beute überschrieb Inventare**: die Verteilung nach dem Kampf rechnete mit
  den Inventaren vom Öffnen des Kampf-Trackers. Was die KI oder die
  Spielleitung während des Kampfes hineinlegte, war danach weg. Ebenso zählte
  der Geistesblitz der Gruppenprobe vom Stand beim Öffnen der Karte hoch, und
  Steigerung sowie „Gegenstand geben“ nutzten ebenfalls alte Daten.
- **Nebel malen ruckelte**: bei jeder Mausbewegung wurde der ganze Nebel neu
  gezeichnet — bei 5000 Pinseltupfern 62 ms, bei 20 000 fast eine Viertel-
  sekunde je Bewegung. Während eines Strichs kommen jetzt nur die neuen
  Tupfer dazu (unter 5 ms, pixelgleich, im Browser geprüft).
- **Beziehungsnetz schneller**: das Layout rechnete je Schritt jedes
  Knotenpaar über Map-Zugriffe und `Math.hypot` — bei 300 Einträgen fror die
  Oberfläche eine halbe Sekunde ein, bei 600 zwei. Jetzt Zahlen-Arrays:
  300 Knoten 544 → 40 ms, 600 Knoten 2066 → 155 ms.
- **Schneller**: Indizes auf dem Änderungsprotokoll und dem Chat-Verlauf.
  Den Verlauf zu laden zählte je KI-Antwort das ganze Protokoll durch — bei
  einer grossen Kampagne (~24 000 Änderungen) 220 ms bei jedem Start und
  Wechsel, jetzt 4 ms. Der Verlauf eines Eintrags: 1,2 → 0,06 ms.
- Sitzungsprotokoll-Entwurf: falsche Mehrzahl („Szenee“, „NSCe“, „Queste“),
  Plot-Hooks fehlten ganz (falscher Schlüssel, kein Name), per „KI-Änderungen
  zurücknehmen“ verworfene Einträge standen trotzdem drin, und es wurden nur
  die letzten 200 Änderungen gelesen — nach einem Abenteuer-Import fehlte der
  Anfang des Abends. Jetzt bis zu 1000.
- Änderungsprotokoll: das KI-Abzeichen erschien nie (geprüft wurde auf `ai`,
  gespeichert wird `ki:…`); Handouts standen als roher Typname da; schon
  zurückgenommene KI-Änderungen liessen sich noch einmal „zurücknehmen“.
- Strg+Z übersprang schon zurückgenommene KI-Änderungen nicht und schien
  dann wirkungslos.
- **Die KI kannte die Regel zu kritischen Würfen nicht**: vom Regelwerk kamen
  nur die ersten 18 000 Zeichen in den Systemprompt (überschrieben mit
  „vollständig“); „Kritische Würfe“ steht bei Zeichen 20 634. Jetzt kommt das
  ganze Regelwerk hinein und die Kernregeln immer vorneweg.
- Ollama: eine Adresse mit „/v1“ (so in vielen Anleitungen) ergab „…/v1/v1“,
  Chat und Modellliste scheiterten. Das angehängte „/v1“ wird entfernt.
- Gegenstands-Bibliothek: „%“ und „_“ in der Suche wirkten als Platzhalter
  („50%“ fand alles).
- Spielerfassung des Kompendiums: ein bekannter NSC nannte seine unbekannte
  Fraktion („Wirt · Kult“), und Beziehungen der Charaktere nannten unbekannte
  NSCs, Orte und Fraktionen beim Namen.
- Kampf-Tracker: eine Verstärkung aus dem Encounter-Baukasten verschwand, wenn
  ein laufender Kampf wiederhergestellt wurde (beides lief parallel).
- Wiki-Abenteuer: scheitert nur die Bilderliste, kommt der Text trotzdem.
- **Charakter- und NSC-Bogen überschrieben Änderungen von aussen**: der
  Auto-Save schrieb immer den ganzen Bogen. Senkte die KI im Chat die LP,
  während der Bogen offen war, stellte die nächste Eingabe (etwa in den
  Notizen) die alten LP wieder her; ebenso wurde ein Undo zurückgedreht.
  Die Bögen schreiben jetzt nur die geänderten Felder und übernehmen neue
  Werte von aussen, ohne laufende Eingaben zu verwerfen.
- Editoren für Szenen, Quests, Fraktionen, Hinweise, Sitzungen und Orte:
  lud die Liste neu (KI-Änderung, Undo), verwarf das alle ungespeicherten
  Eingaben — bei Orten, die keinen Auto-Save haben, alles seit dem letzten
  Speichern. Jetzt wird zusammengeführt, und gespeichert wird nur Geändertes.
- Steigerung: ein erfolgreicher Geistesblitz-Neuwurf zählte nicht als Erfolg.
- Encounter zweimal eingesetzt ergab doppelte Namen („Ork 1“ zweimal); die KI
  traf per Name dann womöglich den falschen. Die Nummerierung setzt jetzt
  an den vorhandenen NSCs fort.
- „Aus Kampagne übernehmen“: NSCs aus einer älteren Kampagne, die seit dem
  Update nicht geöffnet wurde, liessen sich nicht kopieren („no column named
  portrait_path“). Übernahme und „Zurückholen“ aus der Ruhmeshalle nehmen nur
  noch Spalten mit, die es in der Kampagne gibt.
- Eine Bestiarium-Sicherung wurde vor dem Zurückspielen nicht geprüft; eine
  kaputte oder fremde Datei machte das Bestiarium unbrauchbar.
- Die Zeiten in der Änderungsliste gingen 1–2 Stunden nach (UTC als Ortszeit gelesen).
- **Undo setzte zu viel zurück**: „Rückgängig“ einer Änderung stellte die
  ganze Zeile von damals wieder her. „KI-Änderungen zurücknehmen“ warf so
  auch spätere Handarbeit am selben Eintrag weg. Undo und Redo fassen jetzt
  nur die Spalten an, die die Änderung wirklich umgestellt hat.
- **Sicherungen fremder Kampagnen**: die Backup-Liste von „Hafen“ enthielt
  auch die Sicherungen von „Hafen-2“. Das Aufräumen auf zehn Sicherungen
  löschte sie, und „Wiederherstellen“ konnte fremde Daten einspielen.
- KI-Antworten, die lange nur Werkzeug-Argumente oder Denkschritte streamen,
  liefen nach 90 Sekunden in die Zeitüberschreitung, obwohl Daten flossen.
- „An Spieler zeigen“ an einem Ort: die Ortsliste blieb auf „unbekannt“, und
  ein späteres Speichern schrieb das zurück.
- `update_npc` machte NSCs auch mit `"false"`, `"0"` oder `"nein"` bekannt; der
  Systemprompt markiert der Gruppe unbekannte NSCs jetzt ebenfalls, sonst
  konnte „Was bisher geschah“ sie nicht weglassen. Aus einer anderen Kampagne
  übernommene NSCs starten unbekannt.
- Einstellungen: zwei gleichzeitige Speichervorgänge (etwa Kampagnenwechsel
  während „Speichern“) teilten sich die Zwischendatei; einer scheiterte mit
  ENOENT. Sie laufen jetzt nacheinander.
- `create_session_log` und `create_character` speicherten Nummer bzw. LP der KI
  als Text, wenn sie so ankamen.
- **„Abend abschließen“ konnte die Sitzung nie speichern**: der Entwurf trug
  ein Hilfsfeld (`ausProtokoll`) mit, und das Anlegen scheiterte an „no column
  named ausProtokoll“. Sitzungen nehmen jetzt nur noch ihre eigenen Spalten an.
- Ein Auto-Save, der nach dem Löschen eines Eintrags noch nachzog, schrieb
  eine Änderung an etwas Gelöschtes ins Protokoll; Strg+Z traf dann diese
  statt des Löschens. `dbUpdate` protokolliert nur noch, was es trifft.
- Ruhmeshalle: „Zurückholen“ und dann Strg+Z löschte den Charakter, dessen
  Halleneintrag schon weg war — die Figur war verloren. Abschied und Rückkehr
  laufen jetzt am Undo-Protokoll vorbei; zurückgeholt wird unter der alten
  ID, sodass Beziehungen, Pinnwand und Verlauf wieder stimmen.
- Werte in `campaign_meta` (Grenzen am Tisch, Kalender, Pinnwand, Spotlight,
  Gegenstands-Filter): eine zweite Stelle konnte bis zum Ende des Speicherns
  ihren alten Stand zurückschreiben — z.B. gingen frisch getippte Lines
  verloren, wenn sofort danach Strg+X kam. Der neue Wert wird jetzt sofort
  an alle Stellen verteilt.
- Ein KI-Auftrag, der auf den Verlauf „Vorbereitung“ wartete, wurde später
  unerwartet abgeschickt, wenn man vorher von Hand zurückschaltete.
- `create_npc`/`update_npc` übernehmen nur gültige Haltung, Kategorie und LP
  (vorher landete z.B. „viel“ in der LP-Spalte).
- Kompendium: Einträge ohne Namen verloren seit dem Rückblick ihre
  Überschrift „—“.
- Geistesblitz-Neuwurf mit Schwarzzahl zeigt jetzt auch eine Patzerfolge.
- Das Zurückspielen des Bestiariums sagt dazu, dass es die
  Gegenstands-Bibliothek mit umfasst.
- Ein Sprung zu einem Gegenstand (Suche, Pinnwand, Chat-Link) blieb in der
  offenen Bibliothek hängen, statt den Gegenstand im Katalog zu zeigen.
- Was die KI anlegte oder änderte, erschien im offenen Tab erst nach einem
  Tabwechsel. Jetzt laden Tabs, Dashboard (samt Karten) und Prüfung neu.
- SSRF-Schutz des Ollama-Endpoints: Namen wie „10.angreifer.de“ galten als
  private Adresse. Private Bereiche nur noch als echte IPv4-Adresse.
- Ein angefangener Abenteuer-Import schickte nach einem Kampagnenwechsel die
  restlichen Teile in die neue Kampagne.
- Englische Oberfläche: Überschriften der Vorbereitung, „(unbenannt)“ und die
  Gesinnung in der Fraktionsliste standen noch auf Deutsch.
- `config.json` wird atomar ersetzt (temporäre Datei, dann umbenennen) und
  nur für den eigenen Nutzer lesbar angelegt. Ein Absturz beim Speichern
  liess vorher eine halbe Datei zurück — beim nächsten Start waren alle
  Einstellungen und API-Keys weg.
- Die Spielerfassung des Kompendiums listete den ganzen Gegenstands-Katalog,
  also auch noch versteckte Beute. Jetzt nur, was die Gruppe trägt.

### Neu (neunte Runde)
- **Moral der Gegner**: fällt die Hälfte der Gegner oder ihr Anführer
  (Rolle „Anführer“, „Hauptmann“ …), schlägt der Kampf-Tracker eine
  Moral-Probe vor (W100 gegen 50, ohne Anführer 30, anpassbar).
- **Patzerfolgen** bei Schwarzzahlen: Würfel-Tab, Gruppenprobe und die
  KI-Werkzeuge ziehen eine Folge passend zur Begabung; eine Zufallstabelle
  „Patzer: Handeln“ (Wissen, Soziales) ersetzt die eingebauten.
- **Beziehungen zwischen NSCs** (Spalte `npcs.relationships`): am NSC-Bogen,
  im Beziehungsnetz, in `read_npc` und im Kompendium (nur SL-Fassung).
- **Ruhmeshalle**: Charaktere verabschieden statt löschen — Schnappschuss
  des Bogens, Porträt, letzte Worte, Taten; zurückholbar, im Kompendium
  (`hall:*`, Tabelle `hall_of_fame`).
- **Rückblick für die Gruppe** in „Abend abschließen“: eigener Text,
  Cliffhanger, enthüllte Hinweise, Chronik und bewegte Ziele als Markdown
  oder zum Drucken.
- **Kampagnen-Vorlagen** Fantasy, Modern, Endzeit: Zufallstabellen,
  Gegenstands-Filter und Kalender (`campaign:create` mit Vorlage).
- **Gegenstands-Bibliothek** über alle Kampagnen (im Bestiarium,
  `itemLibrary:*`), **Schlagworte** an Gegenständen und ein
  **Gegenstands-Filter** je Kampagne: was ausgeschlossen ist, blendet die
  Bibliothek aus, lässt sich nicht übernehmen und legt auch die KI nicht an
  (`read_item_library`, `create_item` mit `tags`, Prompt `{{item_filter}}`).
- **Spielerfenster**: eigene Grösse (100–250 %) und Kontrastmodus.

### Neu (achte Runde)
- **Schnellnotiz** (`Strg+N`, einstellbar, auch in der Palette): eine Zeile
  mit Uhrzeit und Spielwelt-Zeit, Ordner „Schnellnotizen“; der nächste
  Sitzungsentwurf übernimmt ihren Text.
- **Stimmung je Szene** (Nacht, Feuer, Wasser, Wald, Nebel, Gruft, Sturm)
  tönt das Spielerfenster, solange die Szene aktiv ist (Spalte `mood`).
- **Abenteuer importieren** (Kampagne-Dialog, Palette): Text oder PDF/
  Markdown (`adventure:open`), in Teilen an die KI im Verlauf
  „Vorbereitung“; neues Werkzeug `create_clue`.
- **Prüfung** in der Vorbereitung: Tote in offenen Szenen, Verweise auf
  Gelöschtes, enthüllte Hinweise vor ihrer Szene, abgelaufene Fristen;
  dazu „KI nach Widersprüchen suchen lassen“.
- **Persönliche Ziele** je Spielercharakter mit Fortschritt in Schritten
  (Spalte `ziele`); Spotlight und Vorbereitung melden Ziele ohne
  Fortschritt seit drei Abenden, die KI kennt die Ziele.
- **Sitzung vorbereiten (KI)**: Cliffhanger, offene Fäden, Fristen, lange
  nicht gesehene NSCs, Ziele und Befunde als Checkliste plus drei Einstiege.
- KI-Aufträge können den Chat-Verlauf wechseln; sie warten, bis dessen
  Protokoll geladen ist.

### Neu (siebte Runde)
- **Grenzen am Tisch**: Lines & Veils je Kampagne im Dashboard; die KI
  bekommt sie als verbindlichen Abschnitt in den Prompt (`{{safety}}`).
  **X-Karte** per Strg+X (ausserhalb von Eingabefeldern, einstellbar),
  Kopfzeile, Dashboard oder Palette — das Spielerfenster zeigt sie über allem.
- **Ansehen bei Fraktionen** von -3 bis +3, im Fraktions-Editor, als
  Dashboard-Karte und im Prompt (`{{factions}}`); Warnung, sobald eine
  Fraktion feindlich wird. Neues Werkzeug `change_faction_reputation`.
- **Was bisher geschah für die Spieler**: die KI fasst Protokolle, Chronik
  und enthüllte Hinweise zusammen, lässt aus, was hinter den Schirm gehört,
  und zeigt das Ergebnis nach Bestätigung im Spielerfenster
  (`show_to_players`). Im Dashboard, im Log-Tab und in der Palette.
- **Namensgenerator** offline im Würfel-Tab und in der Palette: sieben
  Kulturen, ein Klick kopiert den Namen.

### Behoben
- Das Dashboard schnitt Karteninhalt ab (Cliffhanger, Spotlight ab dem
  zweiten Charakter), weil die Reihen auf zwei feste Höhen verteilt waren.

### Neu (sechste Runde)
- **Charaktererschaffung nach Regelwerk**: 400 Fähigkeitspunkte, Begabungs-
  werte (Summe ÷ 10), Geistesblitzpunkte (Begabungswert ÷ 10), Obergrenze
  100, Vor-/Nachteile verrechnen Punkte, Verzicht auf den Begabungsbonus.
  Das Beispiel im Regelwerk verrechnet sich bei Medienmarketing (55 + 17 ist
  72, nicht 67) — die App rechnet richtig.
- **Geistesblitzpunkte** am Charakterbogen, als Neuwurf in der Gruppenprobe,
  in der Spieleransicht und als Schritt in „Abend abschließen“.
- **Schwere Verwundung**: mehr als 60 LP auf einmal oder unter 10 LP macht
  Spielercharaktere bewusstlos, 0 LP heisst tot; freies LP-Feld je Teilnehmer.
- **Spieler-Initiative eintippen**: Enter springt weiter, „Nur Gegner würfeln“.
- **Erinnerung beim Aktivieren** einer Szene (Dialog, auch im Ergebnis von
  `update_scene_status`).
- **Inhalte aus einer anderen Kampagne übernehmen** und **Kampagne aufräumen**
  (`campaign:listFrom`, `campaign:copyFrom`, `campaign:stats`, `campaign:cleanup`).
- Neue Charaktere starten wie im Regelwerk mit 100 LP (vorher 10).

### Neu (fünfte Runde)
- **Bilder in der Kampagne**: Karten- und Handout-Bilder liegen als Data-URL
  in der Kampagne (Tabelle `images`) und reisen mit Export und Sicherung;
  vorhandene Dateipfade werden beim Öffnen eingebettet.
- **KI antwortet in der Sprache der Oberfläche** (Standard-Prompt).
- **Hinweis-Tracker** im Story-Tab, mit Enthüllungsdatum; `read_clues`,
  `reveal_clue`; Spielerfassung nur mit Enthülltem.
- **Abend abschließen**: Steigerung, Protokoll mit Chronik und
  Würfelbilanz, Spotlight, Sicherung.
- **Kampf**: Gruppen-Initiative für gleiche Gegner, „Alle würfeln“,
  Schaden/Heilung auf mehrere, Umsortieren per Ziehen, Zug aufschieben.
- **Begegnungstabellen je Ort**, gewichtet und nach Tageszeit.
- Behoben: Eine kaputte zuletzt geöffnete Kampagne liess die App beim
  Start nicht hochkommen — sie startet jetzt mit `default`.

### Behoben (Fehlersuche)
- **KI-Antworten schrieben nach einem Kampagnenwechsel in die neue
  Kampagne**: laufende Anfragen werden beim Wechsel jetzt abgebrochen.
- **Eine späte Zustimmung zu einem KI-Werkzeug schrieb trotz Abbruch**, und
  die Rückfrage blockierte das Abbrechen bis zu zwei Minuten. Der Abbruch
  beendet jetzt auch die Rückfrage und schliesst ihren Dialog.
- **`generate_recap` übergab die Sitzungen rückwärts** (neueste zuerst).
- **Letzte Eingaben gingen beim Tab- oder Reiterwechsel verloren**: der
  Auto-Save (Szenen, Quests, Fraktionen, Notizen, Handouts) verwarf beim
  Abbauen den noch wartenden Speichervorgang. Er speichert ihn jetzt sofort.
- **Charakter- und NSC-Bogen verloren beim Tab-Wechsel alles
  Ungespeicherte** — beide haben jetzt ebenfalls Auto-Save, ohne nach
  „Speichern“ doppelt zu schreiben.
- **Eine kaputte Kampagnendatei legte die App lahm**: beim Öffnen wurde
  die laufende Kampagne zuerst geschlossen. Jetzt bleibt sie offen, bis
  die neue sicher geöffnet ist. Import und Wiederherstellung prüfen
  vorher, ob die Datei eine Schirmwerk-Kampagne ist.
- **„Neue Kampagne“ mit vergebenem Namen öffnete still die bestehende.**
- **NSCs bekamen nie einen Initiative-Bonus**: ihre Skills liegen flach
  vor, gesucht wurde nur in Kategorien.
- **KI-Werkzeug `update_character_skill`** legte bei anderer Schreibweise
  einen zweiten Skill an und übernahm Werte ungeprüft (jetzt 0–100).
- **KI-Werkzeug `link_npc_to_location`** liess den NSC beim Umzug auch am
  alten Ort stehen.
- **Alte Einträge fehlten in der Suche und liessen sich nicht speichern**
  („database disk image is malformed“): der Volltextindex wurde für
  Einträge, die älter als die Volltextsuche sind, nie aufgebaut —
  `count(*)` auf einer FTS5-Tabelle mit externem Inhalt zählt die
  Inhaltstabelle. Der Index wird jetzt bei jedem Start per `rebuild` aus
  den Daten aufgebaut, was auch einen verdorbenen Index repariert. Ein
  Upgrade-Test öffnet eine Kampagne im alten Stand.
- **Gescheitertes Speichern blieb ohne Meldung** — in allen Listen-Editoren
  (auch beim Auto-Save und Löschen), im Charakterbogen, in der
  Vorbereitung, bei Sicherungen, Porträts und neuen Karten.
- **„Recap generieren“ erschien nie im Chat**: die Anfrage lief am
  Chatfenster vorbei; jetzt geht sie über den Chat.
- **Chat-Links zerschnitten URLs**, in denen ein Name vorkam.
- **Mehrzeilige Bestätigungen** (z.B. mehrere verstrichene Fristen)
  standen in einer Zeile.
- Nebel-Canvas wurde bei jedem Klick auf der Karte komplett neu gezeichnet.

### Neu
- **KI-Antwort als Ganzes zurücknehmen**: Werkzeug-Aufrufe schreiben ihre
  Changelog-Einträge mit `source = 'ki:<Anfrage-ID>'`; ein Knopf an der
  Antwort nimmt alles davon auf einmal zurück.
- **Verlauf je Eintrag** mit Feldänderungen, von Hand oder durch die KI.
- **Spotlight-Zähler** im Dashboard und in der Befehlspalette.
- **Beute nach dem Kampf** verteilen; fehlende Gegenstände landen im Katalog.
- **Fristen in Spielwelt-Zeit** für Quests, mit Meldung beim Überschreiten,
  Chronik-Eintrag und Anzeige im Dashboard und im KI-Kontext.
- **Handout-Bibliothek** im Log-Tab (anheftbar, in der Palette).
- **Steigerung nach dem Abend**: geprobte Skills je Charakter, Punkte nach
  Hausregel, gedeckelt bei 100.
- **Links im KI-Chat**: Namen von Einträgen (auch gerade angelegte) sind
  verlinkt und öffnen den Eintrag.
- **Getrennte KI-Verläufe** für Spielabend und Vorbereitung.
- **Gruppenprobe** im Würfel-Tab und als KI-Werkzeug `roll_group_check`.
- **Regelwerk-Suche** über den ganzen PDF-Text — in der Volltextsuche und
  als KI-Werkzeug `search_rules` (der Prompt enthält nur den Anfang).
- **Chronik der Spielwelt** (Log-Tab), mit Spielwelt-Zeit; KI-Werkzeuge
  `read_chronicle` und `add_chronicle_entry`; im Kompendium.
- **Pinnwand** mit angehefteten Einträgen neben dem Chat.
- **Befehlspalette** (`Strg+P`, umbelegbar).
- **Mehrere Karten je Kampagne**, jede mit eigenen Markern und eigenem
  Nebel; welche die Spieler sehen, wird getrennt freigegeben. Die bisherige
  Einzelkarte wird beim ersten Start samt Nebel und Markern übernommen.
- **Beziehungen der Spielercharaktere** am Charakterbogen (zu NSCs,
  anderen Charakteren, Fraktionen, Orten) — im Beziehungsnetz, im
  Kompendium und für die KI (`read_character`).
- **Spielwelt-Kalender** (opt-in je Kampagne): Tag, Uhrzeit, Wetter; in
  Kopfzeile, Spieleransicht und KI-Kontext (Platzhalter `{{world_time}}`).
- **Befristete Statuseffekte** im Kampf, die beim Rundenwechsel ablaufen.
- **Zufallstabellen** im Würfel-Tab (Beute, Wetter, Gerüchte …), je
  Kampagne gespeichert, mit Undo. KI-Werkzeuge `read_random_tables`,
  `roll_random_table` und `create_random_table`.
- **Schnell-NSC** an Szenen und Orten: beauftragt die KI mit einem
  improvisierten NSC samt Verknüpfung zum Ort.
- **Nebel des Krieges** auf der Karte, je Karte ein- und ausschaltbar. Die
  Spieleransicht zeigt nur Aufgedecktes und blendet Marker darunter aus.
- **Beziehungsnetz** im Story-Tab: NSCs, Orte, Fraktionen und Szenen mit
  ihren Verknüpfungen; ein Klick springt zum Eintrag.
- **Kompendium-Export** der offenen Kampagne als Druck/PDF oder Markdown,
  wahlweise als Spielerfassung ohne Geheimnisse.
- **OpenCode Zen und Command Code als KI-Anbieter** neben OpenRouter und
  Ollama. Jeder Anbieter hat seinen eigenen, verschlüsselt gespeicherten
  Key; der bisherige Key wird als OpenRouter-Key übernommen.
- **„Modelle laden" für alle Anbieter**, nicht nur Ollama. Das Modell ist
  jetzt ein Textfeld mit Vorschlägen statt einer festen Auswahl.

### Behoben
- **Ein gespeichertes Modell ausserhalb der festen Liste wurde falsch
  angezeigt**: das Auswahlfeld zeigte den ersten Eintrag, gespeichert war
  ein anderer.
- **„Speichern fehlgeschlagen" zeigte `{msg}` statt der Fehlermeldung.**
- **Helle Farbschemata: blasser, kaum lesbarer Text** in Würfel-Tab,
  Chat, Einstellungen, Story, Log, Karte und Kampf — 23 Stellen hatten
  fest eingebautes Beinahe-Weiss statt der Textfarbe des Schemas.
- **Bestätigungs- und Eingabedialog mit festen deutschen Knöpfen**
  („Abbrechen“, „Bestätigen“, „OK“) und fester Leerzustand der Charaktere.
- **`combat-input` hatte keinen Stil** (Eingabefelder im Buff-Editor).
- **Hotkey-Einstellungen nur auf Deutsch** und die Standardbelegung an
  vier Stellen gepflegt; jetzt übersetzbar und aus einer Quelle.
- **Notizen: „Bearbeiten“/„Vorschau“ fest auf Deutsch.**
- **Statuseffekte liessen sich nicht mehr abschalten**: der Stapel blieb
  bei 2 hängen, weil die Einträge statt der Stapelzahl gezählt wurden.
- **Dashboard, Vorbereitung und Suche ohne Hintergrund und Rahmen**: sie
  nutzten CSS-Variablen, die es nicht gab. Ein Test prüft das jetzt.
- **Im Kampagnendialog stand „Karte laden“ statt „Laden“.**
- **Kampf-Symbole kaum sichtbar** (keine Textfarbe gesetzt).
- **Die kleinen Knöpfe im Würfel-Log waren so gross wie die Würfel**: die
  Klasse `dice-button--small` war in Gebrauch, aber nie definiert.
- Letzte fest eingebaute Texte im API-Reiter übersetzbar gemacht.

### Behoben (zehnter Durchgang, Editoren)
- **Änderungen an einer Sitzung gingen beim Speichern verloren.**
  `SessionsView` änderte nur seine lokale Kopie, `LogTab` speicherte den
  unveränderten Stand.
- **Eine Sitzung aus dem Protokoll-Entwurf liess sich nie speichern.** Der
  Entwurf trug das Anzeigefeld `ausProtokoll` mit, `sessions:create`
  scheiterte an der unbekannten Spalte.
- **„Abbrechen" schloss den Quest-Editor nicht.**
- **Jedes manuelle Speichern schrieb ein zweites Mal** (Szenen, Quests,
  Fraktionen): das Speichern aktualisierte die Liste, die Liste setzte den
  Editor neu, und der Auto-Save schrieb 1,5 s später dasselbe noch einmal —
  samt zweitem Changelog-Eintrag. Der Auto-Save schreibt jetzt nur, wenn
  der Editor tatsächlich vom gespeicherten Stand abweicht.
- **Nach einem Auto-Save zeigte die Liste den alten Titel**, bis man
  manuell speicherte.
- **Der Reiter „Vorbereitung" zeigte zusätzlich die Notizen-Ansicht.**
- **Der Recap fasste die fünf ältesten statt der fünf letzten Sitzungen
  zusammen** (`slice(-5)` auf einer Liste, die neueste zuerst liefert).

- **„Abbrechen" schloss auch den Orts-Editor nicht** — gleiche Ursache wie
  bei Quests. Orte und Gegenstände laufen jetzt ebenfalls über
  `useEintragBearbeiten` (weiterhin ohne Auto-Save).
- **Charakterbogen und Gegnerliste blinkten nach jedem Speichern kurz auf
  „Lade…"**; der Charakterbogen wurde dabei sogar abgebaut. Der
  Ladehinweis erscheint jetzt nur noch beim ersten Laden.
- Ein fehlender Charaktername meldete sich per blockierendem `alert()`
  statt als Hinweis.

- **Nach einem Kampagnenwechsel zeigte der offene Tab die alte Kampagne
  weiter** — ebenso nach dem Zurückspielen eines Backups. Ein offener
  Editor schrieb dann per Auto-Save einen Datensatz der alten Kampagne
  unter derselben ID in die neue. Der Tab wird jetzt bei jedem
  Datenbankwechsel neu aufgebaut.
- **Strg+Z ging nur einen Schritt zurück.** Jedes weitere Strg+Z nahm
  wieder den neuesten Eintrag, der schon zurückgenommen war. Redo
  (Strg+Shift+Z) rief nur noch einmal Undo auf und tat damit nichts. Neu
  ist `changelog:redo`, das den Nachher-Zustand wieder anwendet; die
  Redo-Kette endet, sobald zwischendurch etwas Neues geändert wurde.
- **`rollFormula` wertete nur den letzten Modifikator aus** („3W6+5-2"
  ergab −2) und lieferte für Unsinn stillschweigend 0 — das KI-Werkzeug
  `roll_dice` meldete dann „= 0". Ungültige Formeln werden jetzt
  abgelehnt, ebenso abgezogene Würfel („W20-W4"), die bisher addiert
  wurden.
- Beim Kampfende werden nur noch geänderte LP zurückgeschrieben, statt
  für jeden Teilnehmer einen Changelog-Eintrag anzulegen.

- **Die gespeicherte Schriftgrösse galt erst, wenn man den
  Einstellungsdialog öffnete**, und **geänderte Hotkeys erst nach einem
  Neustart**. App liest die Darstellung jetzt beim Start und nach jedem
  Schliessen des Dialogs; eine verworfene Vorschau (Palette, Schrift)
  springt dabei auf den gespeicherten Stand zurück.
- Nach „Zurücksetzen" blieb das alte Backup-Intervall aktiv. Speichern und
  Zurücksetzen planen das Backup jetzt selbst neu; der Kanal
  `settings:rescheduleBackup` entfällt.
- **„Nächste Szene" in Dashboard und Vorbereitung** bevorzugt jetzt die
  laufende Szene; vorher verdrängte eine weiter vorn liegende geplante sie.
  Beide Ansichten teilen sich das Laden (`utils/ueberblick.js`).
- Vorbereitungs-Notizen wurden ohne Rückfrage gelöscht.

- **Eine andere Kampagne zu löschen schaltete die offene auf `default`
  um**, und scheiterte das Löschen, blieb die Datenbank geschlossen.
  Geschlossen und gewechselt wird jetzt nur beim Löschen der offenen.
- **Der Import überschrieb eine gleichnamige Kampagne** — auch die gerade
  offene, unter der laufenden Verbindung. Er weicht jetzt auf „Name 2",
  „Name 3" … aus.
- **Der KI-Chat schickte den gesamten gespeicherten Verlauf mit** (bis zu
  500 Nachrichten), jede Anfrage wurde über einen Spielabend teurer. Jetzt
  sieht das Modell die letzten 40 (`MAX_VERLAUF_NACHRICHTEN`).
- Gelöschte Bestiarium-Vorlagen liessen ihr Porträt in der Datei zurück.

- **Rund 50 Texte standen fest auf Deutsch im Code** — Editor-Titel,
  Auto-Save-Hinweis, Zähler in den Seitenleisten, Statusmeldungen in
  Einstellungen und Kampagnendialog, Hotkey- und Freigabe-Dialog. In der
  englischen Oberfläche erschienen sie weiter deutsch. Für die meisten
  gab es den Schlüssel sogar schon, er wurde nur nicht benutzt.
- **Die Änderungshistorie zeigte bei Plot-Hooks und Gegenständen den
  rohen Schlüsselnamen** statt des Typs: der Schlüssel wurde aus dem
  Datensatztyp zusammengesetzt (`changelogEntityPlot_hook`), für `item`
  gab es keinen. Jetzt eine feste Zuordnung. Einträge vom Typ „Erstellt"
  haben dort jetzt auch einen Rückgängig-Knopf.
- „Kampagne gelöscht. Aktiv: default." stimmte nur, wenn die offene
  Kampagne gelöscht wurde.
- 175 ungenutzte Schlüssel aus beiden Wörterbüchern entfernt (770 → 621),
  darunter viele Doppelungen wie `btnSave`/`save` oder `errPrefix`/
  `errorPrefix`.

- 12 CSS-Regeln für Klassen entfernt, die kein Element mehr trägt (u.a.
  `.map-upload-btn`, `.search-modal-icon`, `.npc-input.is-required`).

### Aufgeräumt (zehnter Durchgang, Editoren)
- Szenen, Quests, Fraktionen, Sitzungen und Notizen teilen sich den Hook
  `useEintragBearbeiten` (Auswahl, Bearbeitungsstand, Speichern,
  Auto-Save, Löschen). Vorher hatte jeder Tab das Gerüst von Hand und
  jede View eine zweite, lokale Kopie des Bearbeitungsstands — die Quelle
  der Fehler oben. Der Editor-Kopf der drei Story-Views ist die Komponente
  `EditorKopf`. Zusammen rund 480 Zeilen weniger.
- Sitzungen haben weiterhin keinen Auto-Save; sie werden per Knopf
  abgeschlossen.

### Neu (zehnter Durchgang)
- **Die Reihenfolge von Quests, Fraktionen und Plot-Hooks wird gespeichert.**
  Drag-and-Drop war dort bisher reine Anzeige — nach dem Neuladen war die
  Reihenfolge weg. Die drei Tabellen haben jetzt `sort_order` (bestehende
  Dateien bekommen die Spalte beim Start per `ADD COLUMN`; dabei geht
  nichts verloren, deshalb ohne Sicherung davor). Eine Verschiebung
  speichert die ganze Liste in einem Aufruf (`*:reorder`), ohne
  Changelog-Eintrag. Neue Einträge landen hinten. Nie verschobene Quests
  sortieren weiter nach Priorität, Fraktionen neu nach Name (vorher gar
  nicht sortiert).
- `QuestsView` führte eine eigene, zweite Reihenfolge im lokalen State;
  die ist entfallen.
- **Die Szenen-Timeline ist wieder erreichbar.** Beim Auslagern von
  `ScenesView` (27.08.) ging der Umschalter Baum/Timeline verloren; die
  Timeline und ihr Drag-and-Drop waren seitdem unerreichbar. Die Timeline
  zeigt jetzt auch die gespeicherte Reihenfolge — vorher sortierte sie nur
  nach Akt und Kapitel, eine verschobene Szene blieb also stehen. Das
  Verschieben speichert wie bei den anderen Listen in einem Aufruf
  (`story:reorder`) statt ein Update samt Changelog-Eintrag je Szene;
  neue Szenen landen hinten.

### Neu (zehnter Durchgang, Suche)
- **Ein Suchtreffer öffnet jetzt den gefundenen Eintrag.** Vorher
  wechselte ein Klick nur den Tab, und man musste den Eintrag dort noch
  einmal heraussuchen. Charaktere, Gegner, Szenen, Quests, Fraktionen,
  Orte, Sitzungen, Notizen und Gegenstände öffnen sich im Editor bzw.
  Bogen (samt Unterreiter; bei Notizen werden Ordner- und Suchfilter
  zurückgesetzt), Plot-Hooks zeigen die Szenenansicht, Bestiarium-Treffer
  öffnen das Bestiarium. Gemeinsamer Hook `useSprungziel`.
- Die Suche verwirft Antworten auf veraltete Suchbegriffe; eine langsamere
  ältere Antwort überschrieb sonst die aktuellen Treffer.

- **Die Karte zoomt um den Mauszeiger**, nicht mehr um die linke obere
  Ecke — die Karte lief vorher unter dem Cursor weg. Der Rad-Listener ist
  jetzt nicht-passiv; unter React war `preventDefault()` wirkungslos und
  warnte bei jedem Schritt. Texte der Kartenleiste übersetzbar.
- Der Suchdialog wird nur eingehängt, solange er offen ist, und beginnt
  damit jedes Mal leer (statt per Effekt zurückgesetzt zu werden).

### Behoben (zehnter Durchgang)
- **Jede KI-Antwort wurde zweimal angefordert.** Der Chat-Loop fragte
  erst ohne Stream an, um Tool-Calls zu erkennen, verwarf die fertige
  Antwort und holte sie gestreamt ein zweites Mal — doppelte Kosten und
  doppelte Wartezeit. Jetzt wird jede Runde gestreamt; der Stream liefert
  die Tool-Calls ohnehin mit.
- **Backups und Export sicherten nicht den jüngsten Stand.** Die offene
  Kampagne (und das Bestiarium) wurden per `copyFile` kopiert; unter WAL
  fehlte alles seit dem letzten Checkpoint. Beide laufen jetzt über die
  Backup-API der offenen Verbindung.
- **Das eingestellte Auto-Backup-Intervall wirkte nie.** Gelesen wurde es
  aus `getSettings()`, das nur `api.*` liefert — es blieben immer 30
  Minuten, auch „0 = aus" griff nicht.
- **KI-Änderungen an Szenen, Plot-Hooks, Orten und NSC-Verknüpfungen waren
  nicht rückgängig zu machen.** Diese Werkzeuge schrieben per Roh-SQL am
  Changelog vorbei. Auch das Auflösen eines Plot-Hooks aus der Oberfläche
  liess sich nicht zurücknehmen (kein Vorher-Zustand gespeichert).
- **Datensatz und Changelog-Eintrag werden gemeinsam geschrieben** (eine
  Transaktion) — es gibt keine Änderung mehr ohne Undo-Eintrag.
- **Das Spielerfenster lud alle 30 Sekunden grundlos neu**: `context:build`
  fehlte in der Liste der nur lesenden Kanäle.
- Die Dev-CSP nahm Port 5173 fest an, statt `SCHIRMWERK_VITE_PORT` zu folgen.
- **Die Chromium-Sandbox war in jeder Version abgeschaltet.** `main.js`
  hängte unbedingt `no-sandbox` an (dazu das wirkungslose `disable-sandbox`).
  Jetzt nur noch, wenn das System keine unprivilegierten User-Namespaces
  erlaubt — dort startet Electron mit Sandbox gar nicht erst. `npm run dev`
  übergibt `--no-sandbox` weiterhin selbst.

### Aufgeräumt (zehnter Durchgang)
- Ungenutzt und entfernt: die neun `*:getById`-Kanäle samt DB-Funktionen,
  `app:getVersion`, die Preload-Brücken `app`, `settings`, `send`, `once`,
  `listSettings`, `listSpecies`, `getTemplate`, `PORTRAIT_SCHEMA`,
  `getContextInfo`, `exportSession`, `setDb`, der Stub `database.js`,
  `scripts/dev.js` und das versehentlich eingecheckte `build/config.gypi`.
- Die FTS-Spalten stehen nur noch in `_core.js` (`FTS_SPALTEN`), die Suche
  leitet sich davon ab statt eine zweite Liste zu pflegen.
- Doppelte Fehlerbehandlung in `api.js`, dreifaches Config-Schreiben und
  eine Entschlüsselungs-Verzweigung ohne Wirkung in `settings.js`, doppelte
  Parameter-Auflösung für Chat und Verbindungstest zusammengelegt.

### Aufgeräumt (neunter Durchgang)
- **Drei Testdateien liessen bei jedem Lauf ein Verzeichnis in `/tmp`
  liegen.** Die Pfade enthalten `Date.now()` bzw. die Prozess-ID, es
  entstand also jedes Mal ein *neues* statt eines wiederverwendeten —
  nach einigen Dutzend Läufen lagen über dreissig davon herum.
  `filemanager.test.js` hatte zwar ein `afterAll`, das räumte aber nur
  die Testkampagne weg, nicht die Wurzel und nicht den `backups`-Ordner.
  Betroffen waren ausserdem `settings.test.js` und `bestiary.test.js`.
  Nach drei Unit-Läufen und einem e2e-Lauf bleibt jetzt nichts zurück.

### Geändert (neunter Durchgang)
- **`npcs.portrait_path` und `locations.parent_location_id` sind aus dem
  Schema entfernt** — mit Sicherung davor. Beim ersten Start nach dem
  Update prüft `initDatabase()`, ob die Spalten noch da sind; wenn ja,
  schreibt es eine Kopie der Kampagne in den Backup-Ordner und lässt dann
  `ALTER TABLE … DROP COLUMN` laufen.

  Die Sicherung entsteht per `VACUUM INTO` statt als Dateikopie: sie läuft
  auf der offenen Verbindung, zieht den WAL-Inhalt mit und schreibt eine in
  sich stimmige Datei. Ein blosses Kopieren der `.db` liesse alles im WAL
  Stehende zurück.

  **Scheitert die Sicherung, bleiben die Spalten stehen.** Der Fehlerfall
  ist genau der, in dem man das Netz braucht — dann lieber eine Datei mit
  zwei toten Spalten als gelöschte Daten ohne Kopie. Der Start bricht
  deswegen nicht ab; beim nächsten Mal wird es erneut versucht.

  Sicherungen vor Migrationen tragen `vor-migration` im Namen. Sie
  erscheinen in der Backup-Liste und sind über die Oberfläche
  zurückspielbar, werden von `pruneBackups` aber nie gelöscht und zählen
  nicht gegen die letzten zehn.

  An einer echten alten Datei in der echten App geprüft: Spalten weg,
  NSC- und Ortsdaten unverändert, Volltextsuche und ihre Trigger heil, und
  in der Sicherung stehen die alten Werte (`portrait_path` und
  `parent_location_id`) noch drin.
- `portrait_path` bleibt in `NUR_KAMPAGNE` (`shared/bestiary.js`)
  eingetragen, obwohl die Spalte weg ist: die Migration darf scheitern,
  und in dem Fall trüge ein NSC das Feld noch — in einer Bestiariums-
  Vorlage hat es nichts verloren.

### Aufgeräumt (achter Durchgang)
- **`uiStrings.js` von 1814 auf 151 Zeilen.** Zu drei Vierteln bestand die
  Datei aus den beiden Wörterbüchern; die eigentliche Logik ging darin
  unter. Die Sprachen liegen jetzt in `shared/locales/de.js` und `en.js`,
  `uiStrings.js` behält nur noch Locale-Verwaltung, `t()` und `enumKey()`.
  Nachgewiesen verlustfrei: 770 Schlüssel je Sprache, keiner fehlt, keiner
  kam dazu, keiner hat sich geändert, Reihenfolge identisch.

  Zwei Tests lasen die Wörterbücher per Regex aus dem *Quelltext* und
  fielen dadurch um. Sie importieren die Sprachdateien jetzt direkt — das
  hing vorher an der Einrückung. Neu dazu: ein Test, der beide Dateien
  deckungsgleich hält, denn getrennte Dateien kann man auseinanderlaufen
  lassen.
- **Zwei `settings:get`-Abfragen in `App.jsx` zu einer zusammengelegt.**
  Beide Effekte holten dasselbe Objekt, einer Palette und Thema, der
  andere die Hotkeys.
- **Die beiden ungenutzten Datenbank-Spalten bleiben stehen** — sie sind
  jetzt aber im Schema erklärt statt kommentarlos herumzuliegen.
  `npcs.portrait_path` ist überholt, seit die Porträts als Data-URL in
  ihrer eigenen Tabelle liegen; ältere Kampagnen können dort aber noch
  echte Pfade halten, und ein `DROP COLUMN` wäre unwiederbringlich.
  `locations.parent_location_id` ist die Grundlage für verschachtelte
  Orte und in `ALLOWED_WHERE_COLUMNS` schon als Filter zugelassen — wer
  das Feature baut, braucht keine Migration. Der einzige tote
  Schreibzugriff (`portrait_path: ''` als Formularvorgabe in `EnemyTab`)
  ist entfallen.

### Neu (achter Durchgang)
- **Das Bestiarium ist über Strg+F auffindbar.** Die Volltextsuche kannte
  nur die Kampagnen-Datenbank; die Vorlagen liegen aber in `bestiarium.db`
  mit eigener Verbindung. Man fand also jeden NSC, aber keine einzige
  Vorlage. Gesucht wird jetzt über Name, Beschreibung, Besonderheiten,
  Art und Schlagworte; Treffer erscheinen als *Bestiarium* und führen
  beim Anklicken in den Gegner-Reiter.

  Per `LIKE` statt FTS5, wie schon bei `plot_hooks`, `sessions` und
  `factions`: ein eigener Index samt Triggern lohnt für eine Handvoll
  Vorlagen nicht.

  Dabei nachgezogen: `globalSearch` brach bisher komplett ab, sobald keine
  Kampagne offen war. Das Bestiarium gilt kampagnenübergreifend und wird
  jetzt unabhängig davon durchsucht.

### Behoben (achter Durchgang)
- **Ein offenes Spielerfenster bekam einen Wechsel von Farbschema oder
  Palette nie mit.** Die Ansicht las die Darstellung genau einmal beim
  Öffnen, und der Hauptprozess schickte ihr überhaupt nichts zu. Wer
  mitten in der Sitzung umstellte, musste das Fenster schliessen und neu
  öffnen. Die Darstellung wird jetzt bei jeder Aktualisierung mitgelesen.

### Geändert (achter Durchgang)
- **Spieleransicht wird angestossen, statt zu fragen.** Sie holte ihren
  Stand alle zwei Sekunden über fünf IPC-Kanäle — rund 150 SQLite-Abfragen
  pro Minute im Leerlauf, und Änderungen erschienen mit bis zu zwei
  Sekunden Verzug. Jetzt schickt der Hauptprozess `spieler:aktualisieren`,
  sobald ein schreibender Kanal durchgelaufen ist; der Takt bleibt als Netz
  bei 15 Sekunden.

  Der bisherige Kommentar begründete das Abfragen damit, dass die
  Schreibpfade über zwei Dutzend Handler verteilt sind und ein vergessener
  Broadcast still zu einem veralteten Bild führen würde. Der Einwand ist
  berechtigt, deshalb wird nichts von Hand verdrahtet: `registerIpcHandlers()`
  legt sich einmalig um `ipcMain.handle` und benachrichtigt nach **jedem**
  Handler, dessen Kanal nicht in `NUR_LESENDE_KANAELE` steht — und setzt
  `ipcMain.handle` danach wieder auf das Original zurück.

  Dass die Liste die *lesenden* Kanäle führt und nicht die schreibenden,
  ist der eigentliche Entwurf: ein neuer Kanal, den niemand einträgt,
  erzeugt ein überflüssiges Neuladen statt ein veraltetes Bild vor der
  Gruppe. Der Fehler fällt damit auf die harmlose Seite.

  Im echten Electron nachgeprüft: ein Schreibzugriff im Hauptfenster
  erzeugt genau eine Benachrichtigung und das Handout erscheint drüben,
  zwei Lesezugriffe erzeugen keine.
- Der Doku-Test prüfte bisher nur die `invoke`-Kanäle. Broadcasts vom
  Haupt- zum Renderer-Prozess konnten deshalb undokumentiert bleiben —
  `spieler:aktualisieren` ist genau so zuerst durchgerutscht. Jetzt sind
  beide Richtungen abgedeckt.

### Geändert (siebter Durchgang)
- **Electron von 28.3.3 auf 44.2.0 angehoben.** Electron 28 hat sein
  Support-Ende seit rund zwei Jahren hinter sich; das darin steckende
  Chromium bekam keine Sicherheits-Patches mehr. Mitgezogen:
  `better-sqlite3` 11 → 13 und `electron-builder` 25 → 26.
- **`npmRebuild: false`** in der Paket-Konfiguration. Ab v13 liefert
  `better-sqlite3` N-API-Prebuilds, die über Node- *und* Electron-Versionen
  hinweg ABI-stabil sind — ein Rebuild ist damit überflüssig. Er war sogar
  aktiv schädlich: das `node-abi` in `electron-builder` kennt nur Electron
  bis Version 40, der Build brach mit *"Could not detect abi"* ab. Aus
  demselben Grund ist `@electron/rebuild` als eigene Abhängigkeit
  entfallen; `electron-builder` bringt es ohnehin mit.
- **`--no-sandbox` bleibt bewusst drin.** Naheliegend wäre gewesen, die
  Flags mit der neuen Version fallenzulassen. Nachgemessen am
  Renderer-Prozess (`/proc/<pid>/status`) meldet der aber `Seccomp: 0` —
  mit *und* ohne die Flags, weil `chrome-sandbox` nicht setuid-root ist.
  Ein Entfernen hätte hier nichts gebracht und den Start auf anderen
  Systemen gefährden können.

### Behoben (siebter Durchgang)
- **`Regelwerk.pdf` fehlte in der ausgelieferten App.** Die Datei stand
  nicht in der `files`-Liste, also lag sie nicht im asar — und
  `PDF_PATH` zeigt genau dorthin. Die App startete normal, aber die KI
  arbeitete ohne Regelwerk. Zu sehen war das nur an einer Warnzeile im
  Log, die niemand liest. In der neu gebauten AppImage nachgeprüft:
  *"Regelwerk geladen: 18000 Zeichen aus 21 Seiten"*.
- **Veraltete Begründung bei `pdf-parse`.** Der Kommentar nannte zwei
  Gründe für die Sperre auf 1.1.1, davon ist einer weggefallen:
  `process.getBuiltinModule` gibt es unter Node 24 sehr wohl. Die
  DOM-APIs `DOMMatrix`/`Path2D`/`ImageData` fehlen im Hauptprozess aber
  weiterhin (nachgemessen), die Sperre bleibt also — nur aus dem einen
  verbliebenen Grund. Eine stehengebliebene Falschbegründung ist der
  sicherste Weg zu einer späteren Fehlentscheidung.

### Behoben (sechster Durchgang)
- **`saveSettings` ersetzte den ganzen `ui`-Block, statt ihn
  zusammenzuführen.** Ein Aufruf mit nur einem Teilfeld löschte damit
  alles andere — Hotkeys, Backup-Intervall, Palette. Der
  Einstellungs-Dialog schickt zwar immer das komplette Objekt, aber
  darauf darf die Funktion sich nicht verlassen: beim Prüfen der
  Porträt-Option ist mir daran eine echte Konfiguration zerlegt worden.
  Jetzt wird gemerged, Hotkeys einzeln

### Neu
- **Porträts in der Spieleransicht**, abschaltbar unter
  *Einstellungen → Darstellung*. Standardmässig **aus**: was die Gruppe
  zu sehen bekommt, soll eine Entscheidung sein und nicht daraus folgen,
  dass jemand ein Bild hinterlegt hat. Teilnehmende ohne Bild bekommen
  einen Platzhalter, damit die Namen in einer Flucht bleiben. Die
  Ansicht holt fehlende Bilder gesammelt über `portrait:getMany` und
  merkt sich auch die Nicht-Treffer — sonst fragte sie im
  Zwei-Sekunden-Takt nach Bildern, die es nicht gibt
- **Porträtbilder** für Charaktere, NSCs und Bestiarium-Vorlagen. Das Bild
  wird beim Auswählen mit Electrons `nativeImage` auf 320 px Höhe gebracht
  — ohne zusätzliche Abhängigkeit — und als PNG oder JPEG abgelegt, je
  nachdem was kleiner ausfällt. Eine Vorlage vererbt ihr Porträt an den
  Gegner, der aus ihr entsteht; das gilt für „Einsetzen", den
  Encounter-Baukasten und `spawn_from_template`.

  Die Bilder liegen **in der Datenbank**, nicht als Dateipfad: die App
  verspricht, dass eine Kampagne genau eine Datei ist. Mit Pfaden wären
  die Porträts nach einem Export weg. Damit die Listen davon nichts
  merken, liegen sie in einer eigenen Tabelle, die nur beim Öffnen eines
  Bogens gelesen wird — gemessen: eine Charakterliste mit hinterlegtem
  Porträt bleibt bei 251 Zeichen und enthält kein Base64.

  Der Typ wird gegen eine Whitelist geprüft, die Data-URL beim Schreiben
  und beim Lesen: der Wert landet direkt in einem `img src`.

### Behoben (fünfter Durchgang)
- **Die gepackte App zeigte ein leeres Fenster.** Vite erzeugt
  Asset-Pfade standardmässig absolut (`/assets/…`); die gepackte App lädt
  ihre `index.html` aber per `loadFile()` über `file://`, wo das auf das
  Wurzelverzeichnis der Platte zeigt. Das Fenster öffnete sich, blieb
  aber leer. Im Dev-Server fiel es nicht auf, weil der von `/`
  ausliefert. Neu: `base: './'` — und ein Test, der sowohl die
  Konfiguration als auch das gebaute `index.html` prüft
- Der Gegner-Tab lud nach jedem Speichern zweimal komplett neu: `useNpcs`
  lädt in `createNpc`/`updateNpc` bereits nach, die Komponente rief
  danach noch einmal `reload()`
- Die Fensterposition `x/y` ist entfernt. Unter einem kachelnden
  Compositor wurde sie ohnehin ignoriert, unter einem schwebenden zwang
  sie das Fenster in eine feste Ecke, statt es dem Fenstermanager zu
  überlassen. Die Größenangabe bleibt

### Geändert
- Bibliotheken liegen jetzt in eigenen Bündeln. Für die Ladezeit einer
  lokalen App ändert das nichts, aber die Build-Ausgabe wird ehrlich: aus
  „616 kB" werden 257 kB eigener Code, 185 kB React und 171 kB
  Markdown-Stack

### Neu
- **Gegenstands-Katalog und Charakter-Inventar sind verbunden.** Im
  Katalog steht bei jedem Gegenstand, wer ihn schon trägt, und eine
  Auswahl händigt ihn einer Spielfigur aus. Umgekehrt schlägt der
  Charakterbogen beim Eintippen die Gegenstände des Abenteuers vor und
  markiert Einträge, die es im Katalog gibt. Beide Seiten bleiben, was
  sie sind — verbunden wird über den Namen, nicht über eine ID: ein
  Umbau hiesse, ein gewachsenes Format zu migrieren und die
  KI-Werkzeuge mitzuziehen. Frei eingetippte Einträge bleiben erlaubt,
  und der Katalog wird beim Aushändigen nicht verändert
- **Sitzungsprotokoll aus dem Änderungsprotokoll.** Ein Knopf im Log-Tab
  baut den Entwurf einer neuen Sitzung aus dem, was seit der letzten
  passiert ist: angelegte NSCs, geänderte Szenen, neue Gegenstände.
  Nummer und Runde werden fortgeschrieben, Entscheidungen und
  Cliffhanger bleiben leer — die weiss nur die Spielleitung. Die Grenze
  läuft über die ID des Changelog-Eintrags der letzten Sitzung, nicht
  über den Zeitstempel: SQLite löst nur auf Sekunden auf, und alles in
  derselben Sekunde fiele sonst unter den Tisch
- **Die KI kann Gegenstände anlegen.** `create_item` füllt den Katalog des
  laufenden Abenteuers — Fundstücke, Beute, Belohnungen. Bisher waren
  Gegenstände die einzige Sorte, die die KI lesen, aber nicht schreiben
  konnte. Art und Seltenheit werden gegen die bekannten Werte geprüft und
  fallen sonst auf `Ausrüstung`/`Gewöhnlich` zurück: ein erfundener Wert
  wäre über die Filter der Oberfläche nie wieder auffindbar. Wie alle
  schreibenden Werkzeuge bestätigungspflichtig
- **Der Chat lässt sich abbrechen, und er wartet nicht mehr ewig.** Während
  einer laufenden Antwort tritt ein Abbrechen-Knopf an die Stelle des
  Senden-Knopfs; bereits gestreamter Text bleibt stehen und wird als
  abgebrochen markiert. Dazu ein Zeitlimit von 90 Sekunden — als
  Leerlauf-Limit, das bei jedem Textstück neu startet, damit eine lange
  Antwort nicht abgeschnitten wird. Vorher wartete die App bei einem
  stummen Anbieter unbegrenzt und es half nur ein Neustart. Der `signal`
  lag bereits bis zum `fetch` durch, es fehlten nur Wachhund und Schalter
- **Encounter-Baukasten.** Im Bestiarium lassen sich Vorlagen mit Anzahl
  zusammenstellen — „1× Anführer, 5× Handlanger" — und auf einen Schlag
  als Gegner anlegen. Mehrere Exemplare derselben Vorlage bekommen eine
  laufende Nummer, sonst wären sie im Kampf nicht auseinanderzuhalten.
  Der Kampf-Tracker öffnet sich anschliessend mit der Gruppe bereits als
  Teilnehmern. Genau dafür gibt es Kampfrolle und Auftreten
- **„An Spieler zeigen".** Notizen, Gegenstände und Orte lassen sich
  gezielt ins Spieler-Fenster schieben, wo sie Vorrang vor der laufenden
  Szene haben. Was hinter dem Schirm gehört, bleibt draussen: die
  Geheimnisse eines Ortes und die Notizen zu einem Gegenstand wandern
  nicht mit. Ein Knopf in der Kopfzeile erscheint, solange etwas gezeigt
  wird, und stellt das Fenster wieder auf die Szene zurück
- **Die KI kennt jetzt das Bestiarium.** `read_bestiary` durchsucht es mit
  allen Filtern, `create_enemy_template` legt eine Vorlage an,
  `spawn_from_template` setzt sie als Gegner ins laufende Abenteuer ein.
  Die beiden schreibenden Werkzeuge sind bestätigungspflichtig, und
  `spawn_from_template` ist auf 20 Exemplare gedeckelt
- **Bestiarium: Gegner-Vorlagen für alle Abenteuer.** Sechs unabhängige
  Merkmale ordnen eine Vorlage ein — Setting (Fantasy, Endzeit, …),
  Gattung (Mensch, Ork, Untot, …), Kampfrolle (Anführer, Handlanger,
  Schütze, …), Umgebung (Wald, Stadt, Ödland, …), Auftreten (Einzelgänger,
  Rudel, Horde) und freie Schlagworte; dazu Schwierigkeit und
  Volltextsuche. Alle Filter greifen zugleich, denn die Merkmale sind
  voneinander unabhängig: ein Mensch kommt in jedem Setting vor, ein Ork
  in Fantasy wie in der Endzeit. Jedes Feld ist freier Text mit
  Vorschlägen, die Filterleisten bauen sich aus den tatsächlich vergebenen
  Werten — eigene Welten und Völker brauchen keine Code-Änderung, und
  Werte ohne einen einzigen Eintrag erscheinen gar nicht erst. Ein Gegner
  lässt sich aus der Liste heraus als Vorlage sichern, eine Vorlage per
  Klick in die laufende Kampagne einsetzen
- **Spieleransicht als zweites Fenster** für Beamer oder zweiten Monitor.
  Zeigt die laufende Szene gross gesetzt, die Karte mit Markern und die
  Initiative-Reihenfolge eines laufenden Kampfes. Spielleitungsseitiges
  bleibt draussen: `dm_notes` und `secrets` tauchen nie auf, und Gegner-LP
  erscheinen als grober Balken statt als Zahl. Beide Fenster laden dasselbe
  Bundle, der Hash `#spieler` schaltet den Renderer um
- **Der KI-Chat-Verlauf wird pro Kampagne gespeichert.** Bisher begann jeder
  App-Start bei der Willkommensnachricht — der über einen Spielabend
  aufgebaute Gesprächskontext war weg. Geschrieben wird im Hauptprozess,
  damit die Antwort auch dann ankommt, wenn das Fenster währenddessen
  geschlossen wird. Ältere Einträge fallen bei 500 hinten raus, ein Knopf
  im Chat leert den Verlauf
- **Sicherungen lassen sich in der App einsehen und zurückspielen.** Die
  Handler dafür gab es seit jeher, aber keinen einzigen Aufruf im Renderer;
  einen Wiederherstellungs-Pfad gab es überhaupt nicht. Vor dem
  Überschreiben entsteht automatisch eine Sicherheitskopie des aktuellen
  Stands

### Geändert
- **Sync-Pakete entfernt.** `sync:export`/`sync:import` gab es seit langem,
  aber keinen einzigen Aufruf im Renderer — sie waren über die Oberfläche
  nie erreichbar. Inhaltlich überschnitten sie sich mit dem
  Kampagnen-Export, den es gibt und der funktioniert. Toter Code, der
  aussah, als könnte er etwas
- Die alte Tabelle `enemy_templates` lag pro Kampagne und wurde seit dem
  ersten Datenbank-Commit von keiner Zeile Code berührt. Ein Bestiarium
  gehört über die Kampagnen — die Vorlagen liegen jetzt in einer eigenen
  Datei `bestiarium.db` neben `config.json`. Die alte Tabelle wird beim
  Start entfernt, sofern sie leer ist

### Behoben (vierter Durchgang)
- **Das Bestiarium hatte kein Backup.** Es liegt ausserhalb jeder Kampagne
  und war deshalb von keiner Sicherung erfasst: die Kampagne wurde alle 30
  Minuten gesichert, die über Jahre gewachsene Gegnersammlung nie. Es
  läuft jetzt im Auto-Backup mit, lässt sich im Dialog von Hand sichern
  und zurückspielen. Die Dateien heissen `bestiarium.global-<zeit>.db` —
  der Punkt kann in keinem Kampagnennamen vorkommen, damit sich die
  Bestände beim Aufräumen nicht gegenseitig löschen

### Behoben (dritter Durchgang)
- `createBackup` konnte eine bestehende Sicherung kommentarlos
  überschreiben: der Zeitstempel im Dateinamen löst nur auf Sekunden auf.
  Beim Zurückspielen traf das die Sicherheitskopie und die zurückzuspielende
  Datei — der alte Stand wurde vernichtet statt gerettet. Der Test dafür
  hat den Fehler beim Schreiben aufgedeckt
- Der Doku-Test liess neue IPC-Kanäle durch, sobald deren Präfix schon
  dokumentiert war; `chat:history`, `chat:clearHistory` und
  `backups:restore` wären ungeprüft durchgerutscht. Er verlangt jetzt jeden
  Kanal beim Namen

### Behoben (zweiter Durchgang)
- **Jeder Kampagnenwechsel riss die ganze Oberfläche ab.** Die Listener für
  `campaign:switched` lasen den Namen aus dem ersten Argument — dort steht
  bei Electron aber das Event-Objekt. Es landete im State, React warf beim
  Rendern „Objects are not valid as a React child" und die App fiel in die
  ErrorBoundary. Betraf Wechseln, Anlegen, Importieren und Löschen
- Die geöffnete Kampagne überlebte kein Beenden: der Start öffnete immer
  `default`. Sie wird jetzt in den Einstellungen gemerkt und beim Start
  wiederhergestellt (mit Rückfall auf `default`, wenn das Verzeichnis fehlt)
- Der Kopfbereich zeigte bis zum ersten Wechsel `default`, egal welche
  Kampagne offen war; im Kampagnendialog war keine als aktiv markiert. Neuer
  Kanal `campaign:getActive`
- Ein hochgeladenes Kartenbild lag nur im State von `MapTab` und war nach
  jedem Tab-Wechsel weg. Der Pfad steht jetzt in der Kampagnen-DB und wird
  mit ihr exportiert
- Kartenmarker waren unsichtbar und der Protokoll-Knopf im Chat leer: beim
  Entfernen der Emoji blieben beide Elemente ohne Inhalt zurück
- Marker landeten im gezoomten Zustand an der falschen Stelle — in der
  Umrechnung kürzte sich der Zoom weg (`/zoom` geteilt durch `w/zoom`)
- Gegenstände waren über die Volltextsuche nicht auffindbar: `items_fts`
  wurde angelegt und von Triggern gepflegt, aber nie abgefragt
- Der Runden-Regler im Kampf-Log filterte fast nichts, weil die Runde per
  Regex aus dem Anzeigetext gelesen wurde. Einträge ohne das Wort „Runde"
  galten alle als Runde 1
- Rundenwechsel schrieben im Dev-Modus doppelt ins Kampf-Log: `setCombatLog`
  lief innerhalb des `setRound`-Updaters
- Strg+Z in einem Eingabefeld machte die letzte Datenbank-Änderung
  rückgängig statt der Texteingabe
- Ein Suchtreffer ohne zugeordneten Tab navigierte auf `undefined` und
  leerte den Inhaltsbereich

### Übersetzungen
- Rund 30 Schlüssel hatten als englische Fassung ihren eigenen Namen in
  einem Wort („diceRollButton" → „Dicerollbutton"); der komplette
  Würfel-Tab war davon betroffen
- Kampf-Tracker, Kopfzeile, Chat, Dashboard, Karte, Kampagnendialog und
  Einstellungen enthielten rund 60 fest verdrahtete deutsche Texte
- Kampf-Statuseffekte werden über `enumKey` übersetzt, ihre in der
  Datenbank gespeicherten Werte bleiben unangetastet
- `killPoints` war ein Duplikat von `combatEnd` unter irreführendem Namen

### Tests
- Neue Regressionstests: Kampagnenwechsel ohne Absturz, sichtbare
  Kartenmarker, wiederhergestelltes Kartenbild, Persistenz der aktiven
  Kampagne, Volltextsuche deckt jede FTS-Tabelle ab, keine Key-Namen als
  englische Übersetzung (146 Unit-, 21 e2e-Tests)
- Der Electron-Stub der e2e-Tests bildet jetzt die echte
  `(event, ...args)`-Signatur ab — Fehler wie der oben gingen vorher durch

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
