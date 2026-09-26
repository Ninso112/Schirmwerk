import { TEMPLATE_DIFFICULTIES, ITEM_CATEGORIES, ITEM_RARITIES } from './constants.js';

// src/shared/tools.js

// Alle Tool-Schemas im OpenRouter/OpenAI-Format
export const TOOLS = [
  // --- LESE-TOOLS (kein Bestätigungsdialog) ---
  {
    type: 'function',
    function: {
      name: 'read_all_characters',
      description: 'Gibt alle Spielercharaktere zurück.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_character',
      description: 'Gibt einen Spielercharakter anhand seines Namens zurück.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des Charakters' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_all_npcs',
      description: 'Gibt alle NPCs und Gegner zurück.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_npc',
      description: 'Gibt einen NPC anhand seines Namens zurück.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des NPCs' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_current_scene',
      description: 'Gibt die aktuell aktive Szene zurück.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_story_outline',
      description: 'Gibt alle Szenen der Story als Übersicht zurück.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_all_items',
      description: 'Gibt alle Gegenstände des Abenteuers zurück (Art, Seltenheit, Wirkung).',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_item',
      description: 'Legt einen Gegenstand im Katalog des laufenden Abenteuers an — Fundstücke, '
        + 'Beute, Belohnungen. Gemeint ist der Bestand des Abenteuers, nicht das Gepäck '
        + 'einer einzelnen Spielfigur; dafür ist add_to_inventory zuständig.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          category: { type: 'string', enum: [...ITEM_CATEGORIES] },
          rarity: { type: 'string', enum: [...ITEM_RARITIES] },
          description: { type: 'string', description: 'Wie der Gegenstand aussieht' },
          effect: { type: 'string', description: 'Regelwirkung, falls es eine gibt' },
          value: { type: 'string', description: 'Wert als Text, z.B. "40 Goldstücke"' },
          quantity: { type: 'number', description: 'Anzahl (Standard 1)' },
          tags: { type: 'array', items: { type: 'string' }, description: 'Schlagworte, z.B. ["nahkampf", "magisch"]' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_item_library',
      description: 'Durchsucht die Gegenstands-Bibliothek (Vorlagen über alle Kampagnen). Liefert nur, was der Gegenstands-Filter dieser Kampagne zulässt.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Suchbegriff in Name, Beschreibung oder Schlagworten (leer = alles)' } },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_bestiary',
      description: 'Durchsucht das Bestiarium — die Gegner-Vorlagen, die über alle Abenteuer gelten. '
        + 'Alle Angaben sind optional und wirken zusammen.',
      parameters: {
        type: 'object',
        properties: {
          setting: { type: 'string', description: 'z.B. Fantasy, Endzeit, Gegenwart' },
          species: { type: 'string', description: 'Gattung, z.B. Mensch, Ork, Untot' },
          combat_role: { type: 'string', description: 'z.B. Anführer, Handlanger, Schütze' },
          environment: { type: 'string', description: 'z.B. Wald, Stadt, Ödland' },
          tag: { type: 'string', description: 'Ein einzelnes Schlagwort, z.B. fliegt' },
          difficulty: { type: 'string', enum: [...TEMPLATE_DIFFICULTIES] },
          suche: { type: 'string', description: 'Freitext über Name, Beschreibung und Besonderheiten' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_enemy_template',
      description: 'Legt eine Gegner-Vorlage im Bestiarium an. Sie gilt für alle Abenteuer, '
        + 'nicht nur für das laufende. Für einen Gegner nur in dieser Kampagne: create_npc.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          setting: { type: 'string', description: 'z.B. Fantasy, Endzeit' },
          species: { type: 'string', description: 'Gattung, z.B. Ork, Untot' },
          combat_role: { type: 'string', description: 'z.B. Anführer, Handlanger' },
          environment: { type: 'string', description: 'z.B. Wald, Ödland' },
          occurrence: { type: 'string', description: 'z.B. Einzelgänger, Rudel, "3–6"' },
          tags: { type: 'string', description: 'Schlagworte mit Komma getrennt' },
          description: { type: 'string' },
          hp: { type: 'number', description: 'Lebenspunkte' },
          specials: { type: 'string', description: 'Besonderheiten und Regelwirkungen' },
          difficulty: { type: 'string', enum: [...TEMPLATE_DIFFICULTIES] },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'spawn_from_template',
      description: 'Setzt eine Vorlage aus dem Bestiarium als Gegner in das laufende Abenteuer ein. '
        + 'Mehrere Exemplare bekommen eine laufende Nummer.',
      parameters: {
        type: 'object',
        properties: {
          template_name: { type: 'string', description: 'Name der Vorlage im Bestiarium' },
          count: { type: 'number', description: 'Wie viele Exemplare (1–20, Standard 1)' },
        },
        required: ['template_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_dice',
      description: 'Würfelt eine Würfelformel, z.B. "3W6+5" oder "W100". W = Würfel.',
      parameters: {
        type: 'object',
        properties: {
          formula: { type: 'string', description: 'Würfelformel z.B. "2W6+3", "W100", "3W20"' },
        },
        required: ['formula'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_clues',
      description: 'Liest die Hinweise und Geheimnisse der Kampagne mit Status (enthüllt oder noch verborgen).',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_chronicle',
      description: 'Liest die Chronik der Spielwelt: was wann geschah, in Spielwelt-Zeit sortiert.',
      parameters: { type: 'object', properties: {}, required: [] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_rules',
      description: 'Durchsucht das ganze HTBAH-Regelwerk (auch Teile, die nicht im Prompt stehen) und liefert die passenden Stellen.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Suchwörter, z.B. "Fernkampf Deckung"' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_group_check',
      description: 'Gruppenprobe: alle Spielercharaktere würfeln W100 auf denselben Skill, jeder gegen seinen eigenen Wert.',
      parameters: {
        type: 'object',
        properties: {
          skill: { type: 'string', description: 'Name des Skills, z.B. "Wahrnehmung" — oder eine Begabung (Handeln, Wissen, Soziales), wenn keine Fähigkeit passt' },
        },
        required: ['skill'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_random_tables',
      description: 'Listet die Zufallstabellen der Kampagne (Beute, Wetter, Gerüchte …). '
        + 'Mit name die Einträge einer Tabelle.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Optional: Name der Tabelle, deren Einträge du sehen willst' },
        },
        required: [],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_random_table',
      description: 'Würfelt auf einer Zufallstabelle der Kampagne und liefert den gezogenen Eintrag.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Tabelle' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'reveal_clue',
      description: 'Markiert einen Hinweis als enthüllt — die Spieler wissen jetzt davon.',
      parameters: {
        type: 'object',
        properties: { title: { type: 'string', description: 'Titel des Hinweises' } },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_clue',
      description: 'Legt einen Hinweis an, den die Gruppe entdecken kann (zunächst verborgen), optional an Szene und Ort.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Kurzer Titel, z.B. "Blutiger Handschuh"' },
          text: { type: 'string', description: 'Was die Gruppe erfährt' },
          scene_title: { type: 'string', description: 'Titel der Szene, in der er zu finden ist (optional)' },
          location_name: { type: 'string', description: 'Name des Ortes (optional)' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'change_faction_reputation',
      description: 'Ändert das Ansehen der Gruppe bei einer Fraktion (Skala -3 verfeindet bis +3 verbündet).',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Fraktion' },
          change: { type: 'number', description: 'Änderung, z.B. -1 oder +2' },
        },
        required: ['name', 'change'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'show_to_players',
      description: 'Zeigt einen Text im Spielerfenster (Beamer), z.B. eine "Was bisher geschah"-Zusammenfassung. Nur, was die Gruppe wissen darf — keine SL-Notizen, Geheimnisse oder verborgenen Hinweise.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Überschrift' },
          text: { type: 'string', description: 'Inhalt (Markdown)' },
        },
        required: ['title', 'text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_chronicle_entry',
      description: 'Hält ein Ereignis in der Chronik der Spielwelt fest, zur aktuellen Spielwelt-Zeit (falls der Kalender läuft).',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Was geschah, in einem Satz' },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_random_table',
      description: 'Legt eine Zufallstabelle an, z.B. "Gerüchte in Hafenstadt". Jeder Eintrag ist gleich '
        + 'wahrscheinlich; wer einen Eintrag häufiger will, führt ihn mehrfach auf.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name der Tabelle' },
          entries: { type: 'array', items: { type: 'string' }, description: 'Die Einträge, je ein Text' },
        },
        required: ['name', 'entries'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'roll_skill_check',
      description: 'Führt eine W100-Probe für einen Charakter auf einen Skill durch.',
      parameters: {
        type: 'object',
        properties: {
          character: { type: 'string', description: 'Name des Charakters' },
          skill: { type: 'string', description: 'Name des Skills (z.B. "Klettern") — oder eine Begabung (Handeln, Wissen, Soziales), wenn keine Fähigkeit passt' },
        },
        required: ['character', 'skill'],
      },
    },
  },

  // --- SCHREIB-TOOLS (Bestätigungsdialog erforderlich) ---
  {
    type: 'function',
    function: {
      name: 'create_character',
      description: 'Erstellt einen neuen Spielercharakter.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des Charakters' },
          profession: { type: 'string', description: 'Beruf' },
          background: { type: 'string', description: 'Hintergrundgeschichte' },
          hp: { type: 'number', description: 'Maximale Lebenspunkte (Regelwerk: 100)' },
          skills: {
            type: 'object',
            description: 'Skills als { "Wissen": { "SkillName": Wert }, "Soziales": {}, "Handeln": {} }',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_character_hp',
      description: 'Ändert die aktuellen Lebenspunkte eines Charakters um einen Wert (negativ = Schaden).',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des Charakters' },
          change: { type: 'number', description: 'LP-Änderung (z.B. -10 für 10 Schaden, +5 für Heilung)' },
        },
        required: ['name', 'change'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_character_skill',
      description: 'Setzt den Wert eines Skill eines Charakters.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des Charakters' },
          skill: { type: 'string', description: 'Name des Skills' },
          value: { type: 'number', description: 'Neuer Skill-Wert (0–100)' },
        },
        required: ['name', 'skill', 'value'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_to_inventory',
      description: 'Fügt einen Gegenstand zum Inventar eines Charakters hinzu.',
      parameters: {
        type: 'object',
        properties: {
          character: { type: 'string', description: 'Name des Charakters' },
          item: { type: 'string', description: 'Name des Gegenstands' },
        },
        required: ['character', 'item'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'remove_from_inventory',
      description: 'Entfernt EIN Exemplar eines Gegenstands aus dem Inventar eines Charakters. '
        + 'Bei mehreren gleichen bleibt der Rest liegen.',
      parameters: {
        type: 'object',
        properties: {
          character: { type: 'string', description: 'Name des Charakters' },
          item: { type: 'string', description: 'Name des Gegenstands; ein exakter Treffer geht einem Teilstring vor' },
        },
        required: ['character', 'item'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_npc',
      description: 'Erstellt einen neuen NPC oder Gegner.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des NPCs' },
          role: { type: 'string', description: 'Rolle (z.B. "Händlerin", "Bandit")' },
          description: { type: 'string', description: 'Beschreibung' },
          disposition: {
            type: 'string',
            enum: ['Freundlich', 'Neutral', 'Feindlich', 'Unbekannt'],
            description: 'Einstellung gegenüber den Spielern',
          },
          category: {
            type: 'string',
            enum: ['Story-NPC', 'Gegner', 'Statist'],
            description: 'Kategorie des NPCs',
          },
          hp: { type: 'number', description: 'Maximale Lebenspunkte' },
          skills: { type: 'object', description: 'Skills als { "SkillName": Wert }' },
          attacks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                formula: { type: 'string', description: 'Schadenswürfel z.B. 2W6+3' },
              },
            },
            description: 'Liste von Angriffen',
          },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_npc',
      description: 'Aktualisiert Felder eines NPCs.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des NPCs' },
          fields: {
            type: 'object',
            description: 'Felder die geändert werden sollen: hp_current, hp_max, disposition, notes, bekannt (1 = der Gruppe bekannt), etc.',
          },
        },
        required: ['name', 'fields'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'delete_npc',
      description: 'Löscht einen NPC aus der Datenbank.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des NPCs' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_scene',
      description: 'Erstellt eine neue Szene in der Story.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titel der Szene' },
          description: { type: 'string', description: 'Beschreibung' },
          act: { type: 'number', description: 'Akt-Nummer (Default: 1)' },
          chapter: { type: 'number', description: 'Kapitel-Nummer (Default: 1)' },
        },
        required: ['title'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'update_scene_status',
      description: 'Ändert den Status einer Szene (Geplant / Aktiv / Abgeschlossen).',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titel der Szene' },
          status: {
            type: 'string',
            enum: ['Geplant', 'Aktiv', 'Abgeschlossen'],
          },
        },
        required: ['title', 'status'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_plot_hook',
      description: 'Fügt einen offenen Handlungsfaden (Plot-Hook) hinzu.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Beschreibung des Plot-Hooks' },
        },
        required: ['description'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'resolve_plot_hook',
      description: 'Markiert einen Plot-Hook als aufgelöst.',
      parameters: {
        type: 'object',
        properties: {
          description: { type: 'string', description: 'Beschreibung des Plot-Hooks (Teilstring reicht)' },
        },
        required: ['description'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_location',
      description: 'Erstellt einen neuen Ort in der Datenbank.',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Name des Ortes' },
          description: { type: 'string', description: 'Beschreibung' },
          type: { type: 'string', description: 'Typ z.B. Stadt, Dungeon, Wildnis, Gebäude' },
          atmosphere: { type: 'string', description: 'Atmosphäre-Text für Spieler' },
        },
        required: ['name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'create_session_log',
      description: 'Erstellt einen Session-Log-Eintrag nach einer Spielsitzung.',
      parameters: {
        type: 'object',
        properties: {
          session_number: { type: 'number', description: 'Session-Nummer' },
          date: { type: 'string', description: 'Datum im Format YYYY-MM-DD' },
          summary: { type: 'string', description: 'Zusammenfassung der Session' },
          decisions: { type: 'string', description: 'Wichtige Entscheidungen der Spieler' },
          cliffhanger: { type: 'string', description: 'Cliffhanger am Ende der Session' },
        },
        required: ['session_number', 'summary'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'add_session_note',
      description: 'Fügt eine Notiz zur aktuellen Kampagne hinzu.',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'Titel der Notiz' },
          content: { type: 'string', description: 'Inhalt der Notiz (Markdown)' },
          folder: { type: 'string', description: 'Ordner für die Notiz (Default: Allgemein)' },
        },
        required: ['title', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'link_npc_to_location',
      description: 'Verknüpft einen NPC mit einem Ort.',
      parameters: {
        type: 'object',
        properties: {
          npc_name: { type: 'string', description: 'Name des NPCs' },
          location_name: { type: 'string', description: 'Name des Ortes' },
        },
        required: ['npc_name', 'location_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_recap',
      description: 'Generiert eine "Was bisher geschah"-Zusammenfassung der letzten Sessions.',
      parameters: {
        type: 'object',
        properties: {
          style: {
            type: 'string',
            enum: ['Neutral', 'Episch', 'NPC-Perspektive'],
            description: 'Stil der Zusammenfassung',
          },
          max_sessions: { type: 'number', description: 'Maximale Anzahl Sessions (Default: 5)' },
        },
        required: [],
      },
    },
  },
];

// Set der Schreib-Tools die Bestätigung brauchen
export const WRITE_TOOLS = new Set([
  'create_item',
  'add_chronicle_entry',
  'reveal_clue',
  'change_faction_reputation',
  'show_to_players',
  'create_clue',
  'create_random_table',
  'create_enemy_template',
  'spawn_from_template',
  'create_character',
  'update_character_hp',
  'update_character_skill',
  'add_to_inventory',
  'remove_from_inventory',
  'create_npc',
  'update_npc',
  'delete_npc',
  'create_scene',
  'update_scene_status',
  'add_plot_hook',
  'resolve_plot_hook',
  'create_location',
  'create_session_log',
  'add_session_note',
  'link_npc_to_location',
]);

// Menschenlesbare Beschreibung für den Bestätigungsdialog
export function getToolHumanDescription(name, args) {
  switch (name) {
    case 'create_character':
      return `Charakter "${args.name}" erstellen`;
    case 'update_character_hp':
      return `LP von "${args.name}" um ${args.change > 0 ? '+' : ''}${args.change} ändern`;
    case 'update_character_skill':
      return `Skill "${args.skill}" von "${args.name}" auf ${args.value} setzen`;
    case 'add_to_inventory':
      return `"${args.item}" zu Inventar von "${args.character}" hinzufügen`;
    case 'remove_from_inventory':
      return `"${args.item}" aus Inventar von "${args.character}" entfernen`;
    case 'create_npc':
      return `NPC "${args.name}" erstellen`;
    case 'create_item': {
      const menge = Math.max(1, Math.round(Number(args.quantity) || 1));
      return `Gegenstand "${args.name}"${menge > 1 ? ` (${menge}x)` : ''} im Katalog anlegen`;
    }
    case 'reveal_clue':
      return `Hinweis "${args.title}" als enthüllt markieren`;
    case 'change_faction_reputation': {
      const n = Math.round(Number(args.change) || 0);
      return `Ansehen bei "${args.name}" um ${n > 0 ? '+' : ''}${n} ändern`;
    }
    case 'create_clue':
      return `Hinweis "${args.title}" anlegen${args.scene_title ? ` (Szene "${args.scene_title}")` : ''}`;
    case 'show_to_players':
      return `Den Spielern zeigen: "${args.title}"`;
    case 'add_chronicle_entry':
      return `In der Chronik festhalten: "${String(args.text ?? '').slice(0, 80)}"`;
    case 'create_random_table':
      return `Zufallstabelle "${args.name}" mit ${Array.isArray(args.entries) ? args.entries.length : 0} Einträgen anlegen`;
    case 'create_enemy_template':
      return `Vorlage "${args.name}" ins Bestiarium aufnehmen (gilt für alle Abenteuer)`;
    case 'spawn_from_template': {
      const anzahl = Math.max(1, Math.round(Number(args.count) || 1));
      return `${anzahl}x "${args.template_name}" aus dem Bestiarium einsetzen`;
    }
    case 'update_npc':
      return `NPC "${args.name}" aktualisieren: ${JSON.stringify(args.fields)}`;
    case 'delete_npc':
      return `NPC "${args.name}" löschen`;
    case 'create_scene':
      return `Szene "${args.title}" erstellen`;
    case 'update_scene_status':
      return `Status von Szene "${args.title}" auf "${args.status}" setzen`;
    case 'add_plot_hook':
      return `Plot-Hook hinzufügen: "${args.description?.slice(0, 60)}..."`;
    case 'resolve_plot_hook':
      return `Plot-Hook auflösen: "${args.description?.slice(0, 60)}..."`;
    case 'create_location':
      return `Ort "${args.name}" erstellen`;
    case 'create_session_log':
      return `Session #${args.session_number} speichern`;
    case 'add_session_note':
      return `Notiz "${args.title}" erstellen`;
    case 'link_npc_to_location':
      return `NPC "${args.npc_name}" mit Ort "${args.location_name}" verknüpfen`;
    case 'generate_recap':
      return `Zusammenfassung im Stil "${args.style || 'Neutral'}" generieren`;
    default:
      return `${name}(${JSON.stringify(args)})`;
  }
}
