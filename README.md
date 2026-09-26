# Schirmwerk

Ein digitaler Spielleiterschirm für *How to be a Hero*. Kampagne, Szenen, NSCs,
Würfel und Kampf liegen in einer lokalen Datenbank, und ein KI-Assistent hat
Lesezugriff darauf — er kennt also die Namen deiner Spielercharaktere, den Stand
der aktuellen Szene und den Cliffhanger der letzten Sitzung, ohne dass du sie
erneut eintippst.

Die App läuft offline. Nur der KI-Chat braucht eine Verbindung, und auch die
nicht, wenn du ein lokales Modell über Ollama verwendest.

## Was drin ist

**Kampagne** — Akte, Kapitel und Szenen als Baum oder Timeline, dazu Plot-Hooks,
Quests und Fraktionen. Szenen lassen sich mit Orten und NSCs verknüpfen. Der
Reiter *Beziehungen* zeigt alle Verknüpfungen zwischen Spielercharakteren, NSCs,
Orten, Fraktionen und Szenen als Netz; ein Klick öffnet den Eintrag. Die
Beziehungen der Spielercharaktere („schuldet Bela Geld“) pflegst du am
Charakterbogen.

**Spielwelt-Kalender** — auf Wunsch je Kampagne: Tag, Uhrzeit und Wetter der
Spielwelt, im Dashboard vorgestellt („+4 Std“, „nächster Morgen“), das Wetter
gern aus einer Zufallstabelle. Die Kopfzeile, die Spieleransicht und die KI
kennen die Zeit dann. Quests können eine **Frist** in Spielwelt-Zeit haben; das
Dashboard zeigt die nächste, und wenn du die Zeit darüber hinaus vorstellst,
meldet die App das und bietet einen Chronik-Eintrag an.

**Sitzungen** — Protokoll mit Zusammenfassung, Entscheidungen und Cliffhanger.
Ein Vorbereitungs-Tab zieht daraus zusammen, was für den nächsten Abend zählt.
Nach dem Spielen baut *Aus Protokoll* den Entwurf der nächsten Sitzung aus dem,
was seit der letzten tatsächlich passiert ist — Nummer und Runde inklusive.

**Karte** — beliebig viele Karten je Kampagne (Stadt, Dungeon, Weltkarte), jede
mit eigenen Markern und eigenem Nebel. Welche davon die Spieler sehen, legst du
getrennt fest — so lässt sich der Dungeon vorbereiten, während am Tisch noch die
Stadt liegt. Marker hängen an Orten aus der Datenbank. Kartenbilder werden in die
Kampagne übernommen und reisen mit Export und Sicherung mit. Ein Ort kann eine
**Begegnungstabelle** haben — Vorlagen aus dem Bestiarium mit Anzahl („1W4“),
Häufigkeit und Tageszeit; ein Klick würfelt passend zur Spielwelt-Zeit und
öffnet den Kampf. Auf Wunsch liegt **Nebel des Krieges** über der Karte: je Karte ein- und
ausschaltbar, mit dem Pinsel auf- und wieder zudecken. Die Spielleitung sieht
durch den Nebel hindurch, die Spieleransicht nur das Aufgedeckte — auch Marker
unter dem Nebel bleiben dort verborgen.

**Kampf** — Initiative nach Regelwerk (W10 plus Begabungswert Handeln), LP-Balken, stapelbare
Statuseffekte, Rundenzähler und ein Log, das sich nach Runden filtern lässt. Der
laufende Kampf übersteht einen Neustart; am Ende werden die LP zurückgeschrieben.
Statuseffekte lassen sich befristen („3 Runden“) und laufen beim Rundenwechsel
von selbst ab. Nach dem Kampf verteilst du **Beute** — aus einer Zufallstabelle,
dem Katalog oder frei — per Klick an die Charaktere; Neues landet im Katalog.
Gleiche Gegner („Ork-Späher 1/2/3“) teilen sich auf Wunsch die Initiative,
Schaden und Heilung gehen auf mehrere ausgewählte Teilnehmer auf einmal, die
Reihenfolge lässt sich per Ziehen ändern und ein Zug aufschieben. Würfeln die
Spieler selbst, tippst du ihre Initiative in einem Rutsch ein (Enter springt
weiter) und lässt die App nur die Gegner würfeln. Neben den festen LP-Knöpfen
nimmt ein Feld beliebige Werte („-23“). Nach Regelwerk wird ein Spielercharakter
bewusstlos, wenn er mehr als 60 LP auf einmal verliert oder unter 10 LP fällt —
der Tracker setzt dann „Bewusstlos“ und sagt es an.

**Charaktere nach Regelwerk** — der Assistent verteilt 400 Fähigkeitspunkte auf
Handeln, Wissen und Soziales, verrechnet Vor- und Nachteile und rechnet
Begabungswerte, Geistesblitzpunkte und die fertigen Werte (höchstens 100). Der
Charakterbogen führt die **Geistesblitzpunkte** je Begabung; in der
Gruppenprobe setzt ein Klick einen ein und würfelt eine verpatzte Probe neu
(nicht nach einem kritischen Misserfolg), die Spieleransicht zeigt, was übrig
ist, und „Abend abschließen“ füllt sie wieder auf.

**Gegenstände** — ein Katalog je Abenteuer: Art, Seltenheit, Wert, Anzahl,
Beschreibung, Regelwirkung und optional der Fundort. Filterbar nach Art,
durchsuchbar, und der KI-Assistent kann die Liste lesen und füllen. Gemeint ist
der Bestand des Abenteuers, nicht das Gepäck einzelner Charaktere — deren Inventar
bleibt am Charakterbogen. Beide Seiten sind aber verbunden: der Katalog zeigt, wer
was schon trägt, und händigt einen Gegenstand per Auswahl aus; der Charakterbogen
schlägt beim Eintippen die Gegenstände des Abenteuers vor.

**Gegenstands-Bibliothek** — Vorlagen für Gegenstände über alle Kampagnen,
wie das Bestiarium für Gegner. Gegenstände tragen Schlagworte
(„nahkampf, magisch“), und jede Kampagne legt fest, was es in ihr nicht gibt —
in Fantasy etwa keine Schusswaffen. Ausgeschlossenes blendet die Bibliothek aus,
es lässt sich nicht übernehmen, und die KI schlägt es nicht vor.

**Würfel** — W10 und W100 wie im Regelwerk, dazu ein Formelfeld (`2W10+5`).
W100-Proben werden nach dem Regelwerk ausgewertet: kritischer Erfolg bis 10 %
des Werts, kritischer Misserfolg ab 90 + 10 %; Würfe auf eine Begabung haben
keinen kritischen Erfolgsbereich. Jeder Wurf landet im Log. Eine
**Gruppenprobe** lässt alle Spielercharaktere auf denselben Skill würfeln, jeden
gegen seinen eigenen Wert — ohne passende Fähigkeit auf die Begabung. Dazu **Zufallstabellen** für Beute, Wetter oder Gerüchte:
eine Zeile je Eintrag, ein Klick zieht einen, und das Ergebnis lässt sich den
Spielern zeigen. Der KI-Assistent kann Tabellen lesen, darauf würfeln und neue
anlegen.

**Porträts** — Charaktere, NSCs und Bestiarium-Vorlagen können ein Bild bekommen.
Es wird beim Auswählen auf Porträtgröße verkleinert und liegt danach *in* der
Kampagne, nicht als Verweis auf eine Datei irgendwo: kopierst du die Kampagne,
kommen die Bilder mit. Setzt du eine Vorlage aus dem Bestiarium als Gegner ein,
erbt er ihr Porträt. Unter *Einstellungen → Darstellung* lässt sich einschalten,
dass die Spieleransicht die Bilder der Kämpfenden mitzeigt — standardmäßig aus.

**Bestiarium** — Gegner-Vorlagen, die für alle Abenteuer gelten. Sechs Merkmale
ordnen eine Vorlage ein: Setting (Fantasy, Endzeit, …), Gattung (Mensch, Ork,
Untot, …), Kampfrolle (Anführer, Handlanger, Schütze, …), Umgebung (Wald, Stadt,
Ödland, …), Auftreten (Einzelgänger, Rudel, Horde) und freie Schlagworte. Dazu
kommen Schwierigkeit und eine Volltextsuche. Alle Filter greifen zugleich — so
findest du „einen Anführer und fünf Handlanger für den Wald" in einem Zug.

Jedes Feld ist freier Text mit Vorschlagsliste; die Filterleisten bauen sich aus
dem, was tatsächlich in deinem Bestiarium steht, und wachsen so mit deinen
eigenen Welten und Völkern mit. Einen fertigen Gegner nimmst du aus der Liste ins
Bestiarium auf, eine Vorlage setzt du per Klick in die laufende Kampagne ein.

Für eine ganze Gruppe gibt es den **Encounter-Baukasten**: Vorlagen mit Anzahl
zusammenstellen, einmal bestätigen, und die Gegner landen samt laufender Nummer
in der Kampagne — der Kampf-Tracker öffnet sich gleich mit ihnen als
Teilnehmern. Das Bestiarium wird zusammen mit der Kampagne automatisch
gesichert und lässt sich im Dialog zurückspielen.

**Spieleransicht** — ein zweites Fenster für Beamer oder zweiten Monitor,
umschaltbar über *Spielersicht* in der Kopfzeile. Es zeigt die laufende Szene
gross gesetzt, die Karte mit ihren Markern und bei einem Kampf die
Initiative-Reihenfolge. Was hinter dem Schirm bleibt, bleibt auch dort: die
SL-Notizen einer Szene und die Geheimnisse eines Ortes tauchen nicht auf, und die
LP eines Gegners erscheinen nur als grober Balken statt als Zahl.

Zusätzlich kannst du gezielt etwas herzeigen: an Notizen, Gegenständen und Orten
sitzt ein Knopf **An Spieler zeigen**, der den Inhalt ins zweite Fenster schiebt,
wo er Vorrang vor der laufenden Szene hat. Auch hier bleibt draussen, was hinter
den Schirm gehört — die Geheimnisse eines Ortes und die Notizen zu einem
Gegenstand wandern nicht mit.

**KI-Assistent** — Chat mit Streaming über OpenRouter, OpenCode Zen, Command Code
oder Ollama. Der Assistent
kann die Datenbank lesen und, nach einer Bestätigung im Dialog, auch schreiben:
NSCs und Gegenstände anlegen, LP ändern, Szenen-Status setzen,
Sitzungsprotokolle erstellen, im Bestiarium suchen und Vorlagen daraus einsetzen. Jeder
schreibende Aufruf lässt sich einzeln ablehnen. Der Verlauf gehört zur Kampagne
und ist beim nächsten Start wieder da. Eine laufende Antwort lässt sich jederzeit
abbrechen; bleibt der Anbieter stumm, bricht sie nach 90 Sekunden von selbst ab.
Was die KI mit einer Antwort angelegt oder geändert hat, nimmt ein Knopf an
dieser Antwort **auf einmal zurück**. Namen von Einträgen in den Antworten sind **verlinkt** — auch, was die KI
gerade erst angelegt hat; ein Klick öffnet den Eintrag. Es gibt **zwei getrennte
Verläufe**, *Spielabend* und *Vorbereitung*, damit lange Planungsgespräche am
Tisch nicht den Kontext füllen. Die KI kann im ganzen Regelwerk nachschlagen,
auch in dem Teil, der nicht mehr in den Prompt passt.
Die KI antwortet in der Sprache der Oberfläche.
Der Knopf **Schnell-NSC** an Szenen und Orten lässt die KI einen passenden NSC
improvisieren und — nach Bestätigung — anlegen und mit dem Ort verknüpfen.

**Undo** — Alle Änderungen laufen über ein Changelog. `Strg+Z` macht die letzte
rückgängig, `Strg+Shift+Z` stellt sie wieder her.

**Sicherungen** — automatisch im eingestellten Intervall, die letzten zehn
bleiben liegen. Unter *Kampagne* stehen sie mit Datum zur Auswahl und lassen sich
zurückspielen; vom überschriebenen Stand entsteht dabei vorher eine
Sicherheitskopie.

**Übernehmen und Aufräumen** — unter *Kampagne* lassen sich Zufallstabellen,
Handouts (mit Bild), NSCs (mit Porträt) und Hinweise aus einer anderen Kampagne
kopieren. Dort steht auch, wie gross die Kampagne ist; *Aufräumen* entfernt
ersetzte Bilder, auf die nichts mehr zeigt — auch kein Rückgängig.

**Handouts** — Briefe, Steckbriefe, Bilder mit Text im Log-Tab vorbereiten und am
Abend mit einem Klick ins Spielerfenster schicken (auch von Pinnwand und Palette).

**Verlauf** — an NSCs, Orten, Szenen, Quests und allen anderen Einträgen zeigt
*Verlauf*, was sich wann geändert hat, und ob von Hand oder durch die KI.

**Spotlight** — im Dashboard tippst du an, wer gerade im Mittelpunkt steht; der
Zähler zeigt, wer heute Abend zu kurz kommt.

**Steigerung nach dem Abend** — die Charakter-Übersicht listet je Charakter die
Skills, die seit dem letzten Sitzungsprotokoll geprobt wurden, mit Erfolgen und
kritischen Würfen. Das Grundregelwerk kennt keine Steigerung: du vergibst die Punkte nach
eurer Hausregel, die Werte werden bei 100 gedeckelt.

**Hinweise** — im Story-Tab: was die Gruppe entdecken kann, mit Status
*enthüllt / verborgen*, verknüpft mit Szene und Ort. Die Spielerfassung des
Kompendiums nimmt nur Enthülltes auf; die KI kann Hinweise lesen und enthüllen.

**Grenzen am Tisch** — im Dashboard hältst du Lines (kommt nie vor) und Veils
(passiert nur ausgeblendet) der Gruppe fest; die KI hält sich daran. Die
**X-Karte** (`Strg+X`, Kopfzeile oder Palette) legt sich im Spielerfenster
über alles, bis du sie aufhebst.

**Ansehen** — je Fraktion von -3 (verfeindet) bis +3 (verbündet), im
Fraktions-Editor und als Karte im Dashboard. Wird eine Fraktion feindlich,
meldet die App das; die KI kennt die Werte und kann sie ändern.

**Was bisher geschah** — ein Knopf im Dashboard lässt die KI aus Protokollen,
Chronik und enthüllten Hinweisen eine Zusammenfassung zum Vorlesen schreiben,
ohne was hinter den Schirm gehört, und sie nach deiner Bestätigung im
Spielerfenster zeigen.

**Namensgenerator** — im Würfel-Tab und in der Befehlspalette, offline:
mittelalterlich, elfisch, zwergisch, orkisch, modern deutsch und englisch,
Endzeit. Ein Klick kopiert den Namen.

**Schnellnotiz** — `Strg+N` am Spieltisch: eine Zeile mit Uhrzeit (und
Spielwelt-Zeit), die im nächsten Sitzungsentwurf wieder auftaucht.

**Stimmung** — je Szene Nacht, Feuer, Wasser, Wald, Nebel, Gruft oder Sturm;
das Spielerfenster färbt sich entsprechend, solange die Szene läuft.

**Persönliche Ziele** — am Charakterbogen, mit Fortschritt in Schritten.
Spotlight und Vorbereitung sagen, für wen seit drei Abenden nichts passiert ist.

**Vorbereitung mit Prüfung** — der Vorbereitungs-Reiter findet Widersprüche
in den Daten (Tote in geplanten Szenen, Verweise auf Gelöschtes, abgelaufene
Fristen) und lässt auf Wunsch die KI nach erzählerischen suchen. *Sitzung
vorbereiten* macht aus offenen Fäden, Fristen, lange nicht gesehenen NSCs und
Zielen eine Checkliste mit drei möglichen Einstiegen.

**Abenteuer importieren** — unter *Kampagne*: Text einfügen, PDF/Markdown
wählen oder ein fertiges Abenteuer aus dem [HTBAH-Wiki](https://howtobeahero.de)
laden (offizielle, bestätigte und „wilde“ Abenteuer); die KI zerlegt es Teil für
Teil in Szenen, NSCs, Orte, Hinweise und Plot-Hooks, jeden Eintrag nach deiner
Bestätigung. Die Wiki-Abenteuer stehen unter CC BY-NC-SA 4.0 und werden bei
Bedarf live geladen, nicht mit Schirmwerk ausgeliefert; Quelle und Lizenz gehen
mit in den Import. Die Bilder des Abenteuers erscheinen als Vorschau und lassen
sich einzeln übernehmen: als Handout (mit Quellenangabe), als Karte oder als
Porträt eines NSC — quadratische Bilder mit dem Namen eines NSC werden als
dessen Porträt vorgeschlagen.

**Moral und Patzer** — fällt die Hälfte der Gegner oder ihr Anführer,
schlägt der Kampf-Tracker eine Moral-Probe vor. Ein kritischer Misserfolg bringt eine
Folge passend zur Begabung; eigene Tabellen „Patzer: Handeln“ usw. haben Vorrang.

**Ruhmeshalle** — gestorbene oder abgetretene Charaktere werden verabschiedet
statt gelöscht: Bogen, Porträt, letzte Worte und Taten bleiben, auch im
Kompendium. Wer möchte, holt eine Figur zurück. NSCs haben wie Charaktere
eigene **Beziehungen**, die im Beziehungsnetz erscheinen.

**Kampagnen-Vorlagen** — eine neue Kampagne startet auf Wunsch als Fantasy,
Modern oder Endzeit: mit Zufallstabellen für Wetter, Namen, Gerüchte und
Beute, dem passenden Gegenstands-Filter und — wo es passt — dem Kalender.

**Spielerfenster für den Beamer** — unter *Einstellungen → Darstellung* eigene
Grösse (bis 250 %) und ein Kontrastmodus, getrennt vom Fenster der Spielleitung.

**Abend abschließen** — im Log-Tab oder in der Befehlspalette: Steigerung, Geistesblitze,
Sitzungsprotokoll (mit der Chronik und einer Würfelbilanz des Abends), Spotlight,
ein **Rückblick für die Gruppe** (Markdown oder PDF zum Weiterleiten) und
Sicherung in einem Ablauf.

**Chronik** — im Log-Tab hältst du fest, was in der Spielwelt geschah; mit
laufendem Kalender automatisch zur Spielwelt-Zeit. Die KI kann die Chronik lesen
und ergänzen.

**Pinnwand** — NSCs, Orte, Szenen, Notizen, Zufallstabellen und mehr lassen sich
anheften und stehen dann als Spickzettel neben dem Chat; Tabellen würfelst du
direkt dort.

**Befehlspalette** (`Strg+P`) — Tabs wechseln, Kampf öffnen, `3W6+2` würfeln,
auf einer Tabelle würfeln, eine Karte freigeben, Einträge öffnen oder anheften,
im Regelwerk suchen: alles per Tastatur.

**Kompendium** — unter *Kampagne* die ganze offene Kampagne als lesbares
Dokument: zum Drucken beziehungsweise als PDF oder als Markdown-Datei. Die
*Spielerfassung* lässt alles hinter dem Schirm weg (SL-Notizen, Geheimnisse,
Motive, NSC-Werte, geplante Szenen, Plot-Hooks, Notizen, Zufallstabellen) und
nennt von den Gegenständen nur die, die die Gruppe trägt. NSCs, Orte und
Fraktionen haben einen Schalter **Den Spielern bekannt**: nur Bekanntes kommt in
die Spielerfassung. Neues ist zunächst unbekannt, ein hergezeigter Ort wird
bekannt, und die KI lässt Unbekannte in Texten für die Spieler weg.

Dazu Volltextsuche über alle Inhalte und das Regelwerk (`Strg+F`), Druckexport für Charakterbögen
und eine deutsche sowie englische Oberfläche.

## Aussehen

Unter *Einstellungen → Darstellung* stehen neben dem Standardschema die
gängigen Linux-Paletten zur Wahl: Gruvbox, Nord, Dracula, Solarized,
Catppuccin, Everforest und Tokyo Night. Hell und dunkel bleiben davon getrennt —
jede Palette bringt beide Varianten mit, die Auswahl darüber entscheidet welche
greift.

Technisch setzt eine Palette ausschließlich CSS-Variablen in
[themes.css](src/renderer/styles/themes.css); es gibt keine palettenspezifischen
Regeln im Komponenten-CSS. Ein eigenes Schema ist deshalb ein Block mit neun
Variablen, plus ein Eintrag in der Liste im Einstellungsdialog. Ein Test prüft,
dass jede Palette beide Varianten vollständig definiert und alle Kombinationen
die Kontrastschwellen von WCAG AA einhalten.

## Installation

Vorausgesetzt sind Node.js 18 oder neuer und npm.

```bash
git clone https://github.com/Ninso112/Schirmwerk.git
cd Schirmwerk
npm install
```

`better-sqlite3` wird dabei gegen deine Electron-Version kompiliert. Schlägt das
fehl, hilft meist ein `npx electron-rebuild`.

## Starten

```bash
npm run dev
```

Das startet Vite und Electron zusammen. Der Vite-Port ist fest auf 5173 gesetzt —
der Hauptprozess lädt genau diese Adresse und die Content-Security-Policy lässt
nur sie zu. Ist der Port belegt, bricht Vite bewusst ab, statt auszuweichen.

Weitere Skripte:

```bash
npm test          # Vitest, 136 Tests
npm run lint      # ESLint
npm run build     # Renderer nach dist/renderer bauen
npm run test:e2e  # Playwright-Smoke-Tests im Browser
```

## Paket bauen

```bash
npm run dist      # AppImage und tar.gz nach release/
npm run dist:dir  # nur entpackt, zum Ausprobieren
```

`better-sqlite3` ist nativ und wird dabei gegen die Electron-Version neu
gebaut; es liegt im Paket außerhalb des asar-Archivs. Die `Regelwerk.pdf`
wird bewusst **nicht** mitgeliefert — die App läuft ohne sie und nutzt dann
eine Kurzfassung der Regeln.

## KI einrichten

Unter *Einstellungen → API* wählst du das Backend.

**OpenRouter**, **OpenCode Zen** und **Command Code** brauchen je einen eigenen
Schlüssel: [openrouter.ai](https://openrouter.ai/keys),
[opencode.ai](https://opencode.ai/auth) bzw. [commandcode.ai](https://commandcode.ai/provider).
Jeder Anbieter behält seinen Key, ein Wechsel schickt also nie den falschen mit.
Ersatzweise gelten `OPENROUTER_API_KEY`, `OPENCODE_API_KEY` bzw. `CMD_API_KEY`
aus der Umgebung. OpenCode Zen bedient über die Chat-Completions-API nur einen
Teil seiner Modelle (DeepSeek, GLM, Kimi, MiniMax u.a.), nicht GPT oder Claude.
„Modelle laden" holt die Liste des gewählten Anbieters.

Die Keys werden verschlüsselt abgelegt — über den Schlüsselbund des Systems, wenn einer
verfügbar ist, sonst mit AES-256-GCM gegen ein lokal erzeugtes Geheimnis. In der
Konfigurationsdatei stehen sie nie im Klartext.

**Ollama** braucht keinen Schlüssel, nur eine laufende Instanz. Der Endpoint wird
gegen SSRF geprüft und akzeptiert deshalb nur Loopback- und private Adressen.

Liegt eine `Regelwerk.pdf` im Projektstamm, wird daraus beim Start Text extrahiert
und in den System-Prompt gelegt. Fehlt sie, nutzt der Assistent eine Kurzfassung
der W100-Regeln. Unter *Einstellungen → Prompt* kannst du den ganzen Prompt durch
einen eigenen ersetzen; die verfügbaren Platzhalter stehen dort.

## Wo die Daten liegen

Unterhalb des Electron-Benutzerverzeichnisses, unter Linux also
`~/.config/schirmwerk/`:

```
kampagnen/<name>/kampagne.db   eine SQLite-Datei je Kampagne
backups/                        automatische Backups, alle 30 Minuten
bestiarium.db                   Gegner-Vorlagen, kampagnenübergreifend
config.json                     Einstellungen (API-Schlüssel verschlüsselt)
local_secret.bin                Schlüssel für die AES-Variante, Rechte 600
```

Eine Kampagne ist genau eine Datei — samt Gegenständen, Chat-Verlauf und dem
Pfad zum Kartenbild. Zum Sichern oder Weitergeben reicht es, sie zu kopieren;
*Kampagne → Exportieren* nimmt dir das ab. Die zuletzt geöffnete Kampagne merkt
sich die App und macht beim nächsten Start dort weiter.

## Aufbau

Electron mit getrenntem Haupt- und Renderer-Prozess. Der Renderer hat keinen
Node-Zugriff und redet ausschließlich über die Context Bridge in
`src/main/preload.cjs` mit dem Hauptprozess.

```
src/
  main/          Hauptprozess: IPC, Datenbank, API, KI-Werkzeuge
    database/    eine Datei je Tabelle, _core.js hält Verbindung und CRUD
  renderer/      React-Oberfläche, ein Tab je Bereich
  shared/        von beiden Seiten genutzt: Würfellogik, Werkzeug-Schemata,
                 Konstanten, Übersetzungen
```

Ausführlicher in [docs/architecture.md](docs/architecture.md), die IPC-Kanäle in
[docs/ipc-channels.md](docs/ipc-channels.md), die KI-Werkzeuge in
[docs/tools.md](docs/tools.md).

Zwei Punkte, über die man sonst stolpert: Preload-Skripte lädt Electron immer
als CommonJS, deshalb die Endung `.cjs` trotz `"type": "module"`. Und `pdf-parse`
ist bewusst auf 1.1.1 festgenagelt — Version 2 braucht `DOMMatrix`, `Path2D` und
`ImageData`. Die gibt es nur im Renderer; im Hauptprozess sind sie auch unter
Electron 44 nicht vorhanden.

## Mitarbeit

Siehe [CONTRIBUTING.md](CONTRIBUTING.md). Kurz: `npm run lint` und `npm test`
sollten grün sein, Kommentare erklären das Warum, nicht das Was.

## Lizenz

[GNU General Public License v3.0](LICENSE)
