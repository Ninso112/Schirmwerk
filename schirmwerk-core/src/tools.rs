//! KI-Werkzeug-Definitionen (OpenAI-Function-Calling-Schema), Schreib-Schutzliste
//! (`WRITE_TOOLS`) und menschenlesbare Rückfrage-Beschreibungen.

use serde_json::{json, Value};

use crate::constants::{ITEM_CATEGORIES, ITEM_RARITIES, TEMPLATE_DIFFICULTIES};

/// Alle Werkzeuge, die vor der Ausführung vom Spielleiter bestätigt werden müssen.
pub const WRITE_TOOLS: &[&str] = &[
    "create_item",
    "add_chronicle_entry",
    "reveal_clue",
    "change_faction_reputation",
    "show_to_players",
    "create_clue",
    "create_random_table",
    "create_enemy_template",
    "spawn_from_template",
    "create_character",
    "update_character_hp",
    "update_character_skill",
    "add_to_inventory",
    "remove_from_inventory",
    "create_npc",
    "update_npc",
    "delete_npc",
    "create_scene",
    "update_scene_status",
    "add_plot_hook",
    "resolve_plot_hook",
    "create_location",
    "create_session_log",
    "add_session_note",
    "link_npc_to_location",
];

pub fn is_write_tool(name: &str) -> bool {
    WRITE_TOOLS.contains(&name)
}

fn tool_def(name: &str, description: &str, parameters: Value) -> Value {
    json!({
        "type": "function",
        "function": {
            "name": name,
            "description": description,
            "parameters": parameters,
        }
    })
}

/// Alle 27 Tool-Schemas im OpenRouter/OpenAI-Format.
pub fn tools_schema() -> Vec<Value> {
    vec![
        // --- LESE- & WÜRFEL-TOOLS (kein Bestätigungsdialog) ---
        tool_def(
            "read_all_characters",
            "Gibt alle Spielercharaktere zurück.",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "read_character",
            "Gibt einen Spielercharakter anhand seines Namens zurück.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des Charakters" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "read_all_npcs",
            "Gibt alle NPCs und Gegner zurück.",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "read_npc",
            "Gibt einen NPC anhand seines Namens zurück.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des NPCs" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "read_current_scene",
            "Gibt die aktuell aktive Szene zurück.",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "read_story_outline",
            "Gibt alle Szenen der Story als Übersicht zurück.",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "read_all_items",
            "Gibt alle Gegenstände des Abenteuers zurück (Art, Seltenheit, Wirkung).",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "create_item",
            "Legt einen Gegenstand im Katalog des laufenden Abenteuers an — Fundstücke, Beute, Belohnungen. Gemeint ist der Bestand des Abenteuers, nicht das Gepäck einer einzelnen Spielfigur; dafür ist add_to_inventory zuständig.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string" },
                    "category": { "type": "string", "enum": ITEM_CATEGORIES },
                    "rarity": { "type": "string", "enum": ITEM_RARITIES },
                    "description": { "type": "string", "description": "Wie der Gegenstand aussieht" },
                    "effect": { "type": "string", "description": "Regelwirkung, falls es eine gibt" },
                    "value": { "type": "string", "description": "Wert als Text, z.B. \"40 Goldstücke\"" },
                    "quantity": { "type": "number", "description": "Anzahl (Standard 1)" },
                    "tags": { "type": "array", "items": { "type": "string" }, "description": "Schlagworte, z.B. [\"nahkampf\", \"magisch\"]" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "read_item_library",
            "Durchsucht die Gegenstands-Bibliothek (Vorlagen über alle Kampagnen). Liefert nur, was der Gegenstands-Filter dieser Kampagne zulässt.",
            json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Suchbegriff in Name, Beschreibung oder Schlagworten (leer = alles)" }
                },
                "required": []
            }),
        ),
        tool_def(
            "read_bestiary",
            "Durchsucht das Bestiarium — die Gegner-Vorlagen, die über alle Abenteuer gelten. Alle Angaben sind optional und wirken zusammen.",
            json!({
                "type": "object",
                "properties": {
                    "setting": { "type": "string", "description": "z.B. Fantasy, Endzeit, Gegenwart" },
                    "species": { "type": "string", "description": "Gattung, z.B. Mensch, Ork, Untot" },
                    "combat_role": { "type": "string", "description": "z.B. Anführer, Handlanger, Schütze" },
                    "environment": { "type": "string", "description": "z.B. Wald, Stadt, Ödland" },
                    "tag": { "type": "string", "description": "Ein einzelnes Schlagwort, z.B. fliegt" },
                    "difficulty": { "type": "string", "enum": TEMPLATE_DIFFICULTIES },
                    "suche": { "type": "string", "description": "Freitext über Name, Beschreibung und Besonderheiten" }
                },
                "required": []
            }),
        ),
        tool_def(
            "create_enemy_template",
            "Legt eine Gegner-Vorlage im Bestiarium an. Sie gilt für alle Abenteuer, nicht nur für das laufende. Für einen Gegner nur in dieser Kampagne: create_npc.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string" },
                    "setting": { "type": "string", "description": "z.B. Fantasy, Endzeit" },
                    "species": { "type": "string", "description": "Gattung, z.B. Ork, Untot" },
                    "combat_role": { "type": "string", "description": "z.B. Anführer, Handlanger" },
                    "environment": { "type": "string", "description": "z.B. Wald, Ödland" },
                    "occurrence": { "type": "string", "description": "z.B. Einzelgänger, Rudel, \"3–6\"" },
                    "tags": { "type": "string", "description": "Schlagworte mit Komma getrennt" },
                    "description": { "type": "string" },
                    "hp": { "type": "number", "description": "Lebenspunkte" },
                    "specials": { "type": "string", "description": "Besonderheiten und Regelwirkungen" },
                    "difficulty": { "type": "string", "enum": TEMPLATE_DIFFICULTIES }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "spawn_from_template",
            "Setzt eine Vorlage aus dem Bestiarium als Gegner in das laufende Abenteuer ein. Mehrere Exemplare bekommen eine laufende Nummer.",
            json!({
                "type": "object",
                "properties": {
                    "template_name": { "type": "string", "description": "Name der Vorlage im Bestiarium" },
                    "count": { "type": "number", "description": "Wie viele Exemplare (1–20, Standard 1)" }
                },
                "required": ["template_name"]
            }),
        ),
        tool_def(
            "roll_dice",
            "Würfelt eine Würfelformel, z.B. \"3W6+5\" oder \"W100\". W = Würfel.",
            json!({
                "type": "object",
                "properties": {
                    "formula": { "type": "string", "description": "Würfelformel z.B. \"2W6+3\", \"W100\", \"3W20\"" }
                },
                "required": ["formula"]
            }),
        ),
        tool_def(
            "read_clues",
            "Liest die Hinweise und Geheimnisse der Kampagne mit Status (enthüllt oder noch verborgen).",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "read_chronicle",
            "Liest die Chronik der Spielwelt: was wann geschah, in Spielwelt-Zeit sortiert.",
            json!({ "type": "object", "properties": {}, "required": [] }),
        ),
        tool_def(
            "search_rules",
            "Durchsucht das ganze HTBAH-Regelwerk (auch Teile, die nicht im Prompt stehen) und liefert die passenden Stellen.",
            json!({
                "type": "object",
                "properties": {
                    "query": { "type": "string", "description": "Suchwörter, z.B. \"Fernkampf Deckung\"" }
                },
                "required": ["query"]
            }),
        ),
        tool_def(
            "roll_group_check",
            "Gruppenprobe: alle Spielercharaktere würfeln W100 auf denselben Skill, jeder gegen seinen eigenen Wert.",
            json!({
                "type": "object",
                "properties": {
                    "skill": { "type": "string", "description": "Name des Skills, z.B. \"Wahrnehmung\" — oder eine Begabung (Handeln, Wissen, Soziales), wenn keine Fähigkeit passt" }
                },
                "required": ["skill"]
            }),
        ),
        tool_def(
            "read_random_tables",
            "Listet die Zufallstabellen der Kampagne (Beute, Wetter, Gerüchte …). Mit name die Einträge einer Tabelle.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Optional: Name der Tabelle, deren Einträge du sehen willst" }
                },
                "required": []
            }),
        ),
        tool_def(
            "roll_random_table",
            "Würfelt auf einer Zufallstabelle der Kampagne und liefert den gezogenen Eintrag.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name der Tabelle" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "reveal_clue",
            "Markiert einen Hinweis als enthüllt — die Spieler wissen jetzt davon.",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Titel des Hinweises" }
                },
                "required": ["title"]
            }),
        ),
        tool_def(
            "create_clue",
            "Legt einen Hinweis an, den die Gruppe entdecken kann (zunächst verborgen), optional an Szene und Ort.",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Kurzer Titel, z.B. \"Blutiger Handschuh\"" },
                    "text": { "type": "string", "description": "Was die Gruppe erfährt" },
                    "scene_title": { "type": "string", "description": "Titel der Szene, in der er zu finden ist (optional)" },
                    "location_name": { "type": "string", "description": "Name des Ortes (optional)" }
                },
                "required": ["title"]
            }),
        ),
        tool_def(
            "change_faction_reputation",
            "Ändert das Ansehen der Gruppe bei einer Fraktion (Skala -3 verfeindet bis +3 verbündet).",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name der Fraktion" },
                    "change": { "type": "number", "description": "Änderung, z.B. -1 oder +2" }
                },
                "required": ["name", "change"]
            }),
        ),
        tool_def(
            "show_to_players",
            "Zeigt einen Text im Spielerfenster (Beamer), z.B. eine \"Was bisher geschah\"-Zusammenfassung. Nur, was die Gruppe wissen darf — keine SL-Notizen, Geheimnisse oder verborgenen Hinweise.",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Überschrift" },
                    "text": { "type": "string", "description": "Inhalt (Markdown)" }
                },
                "required": ["title", "text"]
            }),
        ),
        tool_def(
            "add_chronicle_entry",
            "Hält ein Ereignis in der Chronik der Spielwelt fest, zur aktuellen Spielwelt-Zeit (falls der Kalender läuft).",
            json!({
                "type": "object",
                "properties": {
                    "text": { "type": "string", "description": "Was geschah, in einem Satz" }
                },
                "required": ["text"]
            }),
        ),
        tool_def(
            "create_random_table",
            "Legt eine Zufallstabelle an, z.B. \"Gerüchte in Hafenstadt\". Jeder Eintrag ist gleich wahrscheinlich; wer einen Eintrag häufiger will, führt ihn mehrfach auf.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name der Tabelle" },
                    "entries": { "type": "array", "items": { "type": "string" }, "description": "Die Einträge, je ein Text" }
                },
                "required": ["name", "entries"]
            }),
        ),
        tool_def(
            "roll_skill_check",
            "Führt eine W100-Probe für einen Charakter auf einen Skill durch.",
            json!({
                "type": "object",
                "properties": {
                    "character": { "type": "string", "description": "Name des Charakters" },
                    "skill": { "type": "string", "description": "Name des Skills (z.B. \"Klettern\") — oder eine Begabung (Handeln, Wissen, Soziales), wenn keine Fähigkeit passt" }
                },
                "required": ["character", "skill"]
            }),
        ),
        // --- SCHREIB-TOOLS (Bestätigungsdialog erforderlich) ---
        tool_def(
            "create_character",
            "Erstellt einen neuen Spielercharakter.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des Charakters" },
                    "profession": { "type": "string", "description": "Beruf" },
                    "background": { "type": "string", "description": "Hintergrundgeschichte" },
                    "hp": { "type": "number", "description": "Maximale Lebenspunkte (Regelwerk: 100)" },
                    "skills": { "type": "object", "description": "Skills als { \"Wissen\": { \"SkillName\": Wert }, \"Soziales\": {}, \"Handeln\": {} }" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "update_character_hp",
            "Ändert die aktuellen Lebenspunkte eines Charakters um einen Wert (negativ = Schaden).",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des Charakters" },
                    "change": { "type": "number", "description": "LP-Änderung (z.B. -10 für 10 Schaden, +5 für Heilung)" }
                },
                "required": ["name", "change"]
            }),
        ),
        tool_def(
            "update_character_skill",
            "Setzt den Wert eines Skill eines Charakters.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des Charakters" },
                    "skill": { "type": "string", "description": "Name des Skills" },
                    "value": { "type": "number", "description": "Neuer Skill-Wert (0–100)" }
                },
                "required": ["name", "skill", "value"]
            }),
        ),
        tool_def(
            "add_to_inventory",
            "Fügt einen Gegenstand zum Inventar eines Charakters hinzu.",
            json!({
                "type": "object",
                "properties": {
                    "character": { "type": "string", "description": "Name des Charakters" },
                    "item": { "type": "string", "description": "Name des Gegenstands" }
                },
                "required": ["character", "item"]
            }),
        ),
        tool_def(
            "remove_from_inventory",
            "Entfernt EIN Exemplar eines Gegenstands aus dem Inventar eines Charakters. Bei mehreren gleichen bleibt der Rest liegen.",
            json!({
                "type": "object",
                "properties": {
                    "character": { "type": "string", "description": "Name des Charakters" },
                    "item": { "type": "string", "description": "Name des Gegenstands; ein exakter Treffer geht einem Teilstring vor" }
                },
                "required": ["character", "item"]
            }),
        ),
        tool_def(
            "create_npc",
            "Erstellt einen neuen NPC oder Gegner.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des NPCs" },
                    "role": { "type": "string", "description": "Rolle (z.B. \"Händlerin\", \"Bandit\")" },
                    "description": { "type": "string", "description": "Beschreibung" },
                    "disposition": { "type": "string", "enum": ["Freundlich", "Neutral", "Feindlich", "Unbekannt"], "description": "Einstellung gegenüber den Spielern" },
                    "category": { "type": "string", "enum": ["Story-NPC", "Gegner", "Statist"], "description": "Kategorie des NPCs" },
                    "hp": { "type": "number", "description": "Maximale Lebenspunkte" },
                    "skills": { "type": "object", "description": "Skills als { \"SkillName\": Wert }" },
                    "attacks": {
                        "type": "array",
                        "items": {
                            "type": "object",
                            "properties": {
                                "name": { "type": "string" },
                                "formula": { "type": "string", "description": "Schadenswürfel z.B. 2W6+3" }
                            }
                        },
                        "description": "Liste von Angriffen"
                    }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "update_npc",
            "Aktualisiert Felder eines NPCs.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des NPCs" },
                    "fields": { "type": "object", "description": "Felder die geändert werden sollen: hp_current, hp_max, disposition, notes, bekannt (1 = der Gruppe bekannt), etc." }
                },
                "required": ["name", "fields"]
            }),
        ),
        tool_def(
            "delete_npc",
            "Löscht einen NPC aus der Datenbank.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des NPCs" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "create_scene",
            "Erstellt eine neue Szene in der Story.",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Titel der Szene" },
                    "description": { "type": "string", "description": "Beschreibung" },
                    "act": { "type": "number", "description": "Akt-Nummer (Default: 1)" },
                    "chapter": { "type": "number", "description": "Kapitel-Nummer (Default: 1)" }
                },
                "required": ["title"]
            }),
        ),
        tool_def(
            "update_scene_status",
            "Ändert den Status einer Szene (Geplant / Aktiv / Abgeschlossen).",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Titel der Szene" },
                    "status": { "type": "string", "enum": ["Geplant", "Aktiv", "Abgeschlossen"] }
                },
                "required": ["title", "status"]
            }),
        ),
        tool_def(
            "add_plot_hook",
            "Fügt einen offenen Handlungsfaden (Plot-Hook) hinzu.",
            json!({
                "type": "object",
                "properties": {
                    "description": { "type": "string", "description": "Beschreibung des Plot-Hooks" }
                },
                "required": ["description"]
            }),
        ),
        tool_def(
            "resolve_plot_hook",
            "Markiert einen Plot-Hook als aufgelöst.",
            json!({
                "type": "object",
                "properties": {
                    "description": { "type": "string", "description": "Beschreibung des Plot-Hooks (Teilstring reicht)" }
                },
                "required": ["description"]
            }),
        ),
        tool_def(
            "create_location",
            "Erstellt einen neuen Ort in der Datenbank.",
            json!({
                "type": "object",
                "properties": {
                    "name": { "type": "string", "description": "Name des Ortes" },
                    "description": { "type": "string", "description": "Beschreibung" },
                    "type": { "type": "string", "description": "Typ z.B. Stadt, Dungeon, Wildnis, Gebäude" },
                    "atmosphere": { "type": "string", "description": "Atmosphäre-Text für Spieler" }
                },
                "required": ["name"]
            }),
        ),
        tool_def(
            "create_session_log",
            "Erstellt einen Session-Log-Eintrag nach einer Spielsitzung.",
            json!({
                "type": "object",
                "properties": {
                    "session_number": { "type": "number", "description": "Session-Nummer" },
                    "date": { "type": "string", "description": "Datum im Format YYYY-MM-DD" },
                    "summary": { "type": "string", "description": "Zusammenfassung der Session" },
                    "decisions": { "type": "string", "description": "Wichtige Entscheidungen der Spieler" },
                    "cliffhanger": { "type": "string", "description": "Cliffhanger am Ende der Session" }
                },
                "required": ["session_number", "summary"]
            }),
        ),
        tool_def(
            "add_session_note",
            "Fügt eine Notiz zur aktuellen Kampagne hinzu.",
            json!({
                "type": "object",
                "properties": {
                    "title": { "type": "string", "description": "Titel der Notiz" },
                    "content": { "type": "string", "description": "Inhalt der Notiz (Markdown)" },
                    "folder": { "type": "string", "description": "Ordner für die Notiz (Default: Allgemein)" }
                },
                "required": ["title", "content"]
            }),
        ),
        tool_def(
            "link_npc_to_location",
            "Verknüpft einen NPC mit einem Ort.",
            json!({
                "type": "object",
                "properties": {
                    "npc_name": { "type": "string", "description": "Name des NPCs" },
                    "location_name": { "type": "string", "description": "Name des Ortes" }
                },
                "required": ["npc_name", "location_name"]
            }),
        ),
        tool_def(
            "generate_recap",
            "Generiert eine \"Was bisher geschah\"-Zusammenfassung der letzten Sessions.",
            json!({
                "type": "object",
                "properties": {
                    "style": { "type": "string", "enum": ["Neutral", "Episch", "NPC-Perspektive"], "description": "Stil der Zusammenfassung" },
                    "max_sessions": { "type": "number", "description": "Maximale Anzahl Sessions (Default: 5)" }
                },
                "required": []
            }),
        ),
    ]
}

fn s_arg<'a>(args: &'a Value, key: &str) -> &'a str {
    args.get(key).and_then(Value::as_str).unwrap_or("")
}

fn n_arg(args: &Value, key: &str) -> Option<f64> {
    args.get(key).and_then(Value::as_f64)
}

/// Menschenlesbare Beschreibung eines Tool-Aufrufs für den Bestätigungsdialog.
pub fn tool_human_description(name: &str, args: &Value) -> String {
    match name {
        "create_character" => format!("Charakter \"{}\" erstellen", s_arg(args, "name")),
        "update_character_hp" => {
            let change = n_arg(args, "change").unwrap_or(0.0).round() as i64;
            let vorzeichen = if change > 0 { "+" } else { "" };
            format!(
                "LP von \"{}\" um {vorzeichen}{change} ändern",
                s_arg(args, "name")
            )
        }
        "update_character_skill" => {
            let val = n_arg(args, "value").unwrap_or(0.0).round() as i64;
            format!(
                "Skill \"{}\" von \"{}\" auf {val} setzen",
                s_arg(args, "skill"),
                s_arg(args, "name")
            )
        }
        "add_to_inventory" => format!(
            "\"{}\" zu Inventar von \"{}\" hinzufügen",
            s_arg(args, "item"),
            s_arg(args, "character")
        ),
        "remove_from_inventory" => format!(
            "\"{}\" aus Inventar von \"{}\" entfernen",
            s_arg(args, "item"),
            s_arg(args, "character")
        ),
        "create_npc" => format!("NPC \"{}\" erstellen", s_arg(args, "name")),
        "create_item" => {
            let menge = n_arg(args, "quantity").unwrap_or(1.0).round().max(1.0) as i64;
            let suffix = if menge > 1 {
                format!(" ({menge}x)")
            } else {
                String::new()
            };
            format!("Gegenstand \"{}\"{suffix} im Katalog anlegen", s_arg(args, "name"))
        }
        "reveal_clue" => format!("Hinweis \"{}\" als enthüllt markieren", s_arg(args, "title")),
        "change_faction_reputation" => {
            let n = n_arg(args, "change").unwrap_or(0.0).round() as i64;
            let vorzeichen = if n > 0 { "+" } else { "" };
            format!(
                "Ansehen bei \"{}\" um {vorzeichen}{n} ändern",
                s_arg(args, "name")
            )
        }
        "create_clue" => {
            let scene = s_arg(args, "scene_title");
            let suffix = if scene.is_empty() {
                String::new()
            } else {
                format!(" (Szene \"{scene}\")")
            };
            format!("Hinweis \"{}\" anlegen{suffix}", s_arg(args, "title"))
        }
        "show_to_players" => format!("Den Spielern zeigen: \"{}\"", s_arg(args, "title")),
        "add_chronicle_entry" => {
            let kurz: String = s_arg(args, "text").chars().take(80).collect();
            format!("In der Chronik festhalten: \"{kurz}\"")
        }
        "create_random_table" => {
            let anzahl = args
                .get("entries")
                .and_then(Value::as_array)
                .map_or(0, Vec::len);
            format!(
                "Zufallstabelle \"{}\" mit {anzahl} Einträgen anlegen",
                s_arg(args, "name")
            )
        }
        "create_enemy_template" => format!(
            "Vorlage \"{}\" ins Bestiarium aufnehmen (gilt für alle Abenteuer)",
            s_arg(args, "name")
        ),
        "spawn_from_template" => {
            let anzahl = n_arg(args, "count").unwrap_or(1.0).round().max(1.0) as i64;
            format!(
                "{anzahl}x \"{}\" aus dem Bestiarium einsetzen",
                s_arg(args, "template_name")
            )
        }
        "update_npc" => format!(
            "NPC \"{}\" aktualisieren: {}",
            s_arg(args, "name"),
            args.get("fields").unwrap_or(&Value::Null)
        ),
        "delete_npc" => format!("NPC \"{}\" löschen", s_arg(args, "name")),
        "create_scene" => format!("Szene \"{}\" erstellen", s_arg(args, "title")),
        "update_scene_status" => format!(
            "Status von Szene \"{}\" auf \"{}\" setzen",
            s_arg(args, "title"),
            s_arg(args, "status")
        ),
        "add_plot_hook" => {
            let kurz: String = s_arg(args, "description").chars().take(60).collect();
            format!("Plot-Hook hinzufügen: \"{kurz}...\"")
        }
        "resolve_plot_hook" => {
            let kurz: String = s_arg(args, "description").chars().take(60).collect();
            format!("Plot-Hook auflösen: \"{kurz}...\"")
        }
        "create_location" => format!("Ort \"{}\" erstellen", s_arg(args, "name")),
        "create_session_log" => {
            let nr = n_arg(args, "session_number").unwrap_or(0.0).round() as i64;
            format!("Session #{nr} speichern")
        }
        "add_session_note" => format!("Notiz \"{}\" erstellen", s_arg(args, "title")),
        "link_npc_to_location" => format!(
            "NPC \"{}\" mit Ort \"{}\" verknüpfen",
            s_arg(args, "npc_name"),
            s_arg(args, "location_name")
        ),
        "generate_recap" => {
            let stil = match s_arg(args, "style") {
                "" => "Neutral",
                s => s,
            };
            format!("Zusammenfassung im Stil \"{stil}\" generieren")
        }
        _ => format!("{name}({args})"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn alle_schemas_gueltig_und_write_tools_vollstaendig() {
        let schemas = tools_schema();
        assert_eq!(schemas.len(), 43);
        let namen: HashSet<&str> = schemas
            .iter()
            .filter_map(|v| v["function"]["name"].as_str())
            .collect();
        assert_eq!(namen.len(), 43);

        for wt in WRITE_TOOLS {
            assert!(namen.contains(wt), "WRITE_TOOLS enthält unbekanntes Tool {wt}");
            assert!(is_write_tool(wt));
        }
        assert!(!is_write_tool("read_all_characters"));
        assert!(!is_write_tool("roll_dice"));
        assert!(!is_write_tool("generate_recap"));
    }

    #[test]
    fn beschreibt_aufrufe_lesbar() {
        assert_eq!(
            tool_human_description("update_character_hp", &json!({ "name": "Bela", "change": -10 })),
            "LP von \"Bela\" um -10 ändern"
        );
        assert_eq!(
            tool_human_description("spawn_from_template", &json!({ "template_name": "Ork", "count": 3 })),
            "3x \"Ork\" aus dem Bestiarium einsetzen"
        );
    }
}
