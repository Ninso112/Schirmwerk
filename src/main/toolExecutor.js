import { getDb, appendDiceLog } from './database.js';
import { swallowError } from './logger.js';
import {
  getAllCharacters,
  createCharacter, updateCharacter,
  getAllNpcs, createNpc, updateNpc, deleteNpc,
  getAllSessions, createSession,
  createNote,
  updateLocation,
  getAllItems, createItem,
  listTemplates, createTemplate,
  copyPortrait,
} from './database.js';
import { rollFormula, evaluateW100, rollDie } from '../shared/dice.js';
import { buildEncounter } from '../shared/bestiary.js';
import { inventarErgaenzen, inventarEntfernen } from '../shared/inventory.js';
import { SCENE_STATUS, SCENE_STATUSES, NPC_DISPOSITION, NPC_CATEGORY, SKILL_CATEGORIES, ITEM_CATEGORIES, ITEM_RARITIES } from '../shared/constants.js';

// Felder, die das LLM per update_npc ändern darf. Bewusst ohne id,
// created_at, updated_at und location_id (letzteres gehört zu
// link_npc_to_location, damit beide Seiten der Verknüpfung stimmen).
const NPC_UPDATABLE_FIELDS = Object.freeze([
  'role', 'description', 'motivation', 'disposition', 'faction',
  'category', 'hp_current', 'hp_max', 'skills', 'attacks', 'specials', 'notes',
]);

// Charakter nach Name suchen (case-insensitive)
function findCharacterByName(name) {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM characters WHERE lower(name) = lower(?) LIMIT 1`).get(name);
  if (!row) return null;
  // JSON-Felder parsen
  for (const f of ['skills', 'inventory', 'relationships']) {
    try { row[f] = JSON.parse(row[f]); } catch { row[f] = f === 'inventory' ? [] : {}; }
  }
  return row;
}

// NPC nach Name suchen
function findNpcByName(name) {
  const db = getDb();
  const row = db.prepare(`SELECT * FROM npcs WHERE lower(name) = lower(?) LIMIT 1`).get(name);
  if (!row) return null;
  for (const f of ['skills', 'attacks']) {
    try { row[f] = JSON.parse(row[f]); } catch { row[f] = f === 'attacks' ? [] : {}; }
  }
  return row;
}

// Haupt-Dispatcher
export function executeTool(toolName, toolArgs = {}) {
  try {
    switch (toolName) {
      // --- LESE-TOOLS ---
      case 'read_all_characters': {
        const chars = getAllCharacters();
        if (!chars.length) return 'Keine Charaktere vorhanden.';
        return chars.map(c => `${c.name} (${c.profession || '?'}): LP ${c.hp_current}/${c.hp_max}`).join('\n');
      }

      case 'read_character': {
        const char = findCharacterByName(toolArgs.name);
        if (!char) return toolError(toolName, 'NOT_FOUND', `Charakter "${toolArgs.name}" nicht gefunden.`);
        const skills = Object.entries(char.skills || {})
          .flatMap(([cat, s]) => Object.entries(s || {}).map(([n, v]) => `  ${cat}/${n}: ${v}`))
          .join('\n');
        return `**${char.name}** (${char.profession || 'unbekannt'})\nLP: ${char.hp_current}/${char.hp_max}\nAlter: ${char.age || '?'}\nSkills:\n${skills || '  keine'}\nInventar: ${(char.inventory || []).join(', ') || 'leer'}\nHintergrund: ${char.background || 'unbekannt'}`;
      }

      case 'read_all_npcs': {
        const npcs = getAllNpcs();
        if (!npcs.length) return 'Keine NPCs vorhanden.';
        return npcs.map(n => `${n.name} (${n.role || n.category}): ${n.disposition}, LP ${n.hp_current}/${n.hp_max}`).join('\n');
      }

      case 'read_npc': {
        const npc = findNpcByName(toolArgs.name);
        if (!npc) return toolError(toolName, 'NOT_FOUND', `NPC "${toolArgs.name}" nicht gefunden.`);
        const attacks = (npc.attacks || []).map(a => `  ${a.name}: ${a.formula}`).join('\n');
        return `**${npc.name}** (${npc.role || npc.category})\nDisposition: ${npc.disposition}\nLP: ${npc.hp_current}/${npc.hp_max}\nFraktion: ${npc.faction || 'keine'}\nBeschreibung: ${npc.description || 'keine'}\nAngriffe:\n${attacks || '  keine'}\nBesonderheiten: ${npc.specials || 'keine'}`;
      }

      case 'read_current_scene': {
        const db = getDb();
        const scene = db.prepare(`SELECT * FROM story_scenes WHERE status = ? LIMIT 1`).get(SCENE_STATUS.ACTIVE);
        if (!scene) return 'Keine aktive Szene vorhanden.';
        return `**Aktive Szene:** ${scene.title}\n${scene.description || ''}`;
      }

      case 'read_story_outline': {
        const db = getDb();
        const scenes = db.prepare(`SELECT * FROM story_scenes ORDER BY act, chapter, sort_order`).all();
        if (!scenes.length) return 'Keine Szenen vorhanden.';
        return scenes.map(s => `Akt ${s.act}/Kap ${s.chapter}: [${s.status}] ${s.title}`).join('\n');
      }

      case 'read_all_items': {
        const items = getAllItems();
        if (!items.length) return 'Keine Gegenstände vorhanden.';
        return items.map((i) => {
          const menge = i.quantity > 1 ? ` (${i.quantity}x)` : '';
          const wirkung = i.effect ? ` — ${i.effect}` : '';
          return `${i.name}${menge} [${i.category}, ${i.rarity}]${wirkung}`;
        }).join('\n');
      }

      case 'create_item': {
        const name = String(toolArgs.name || '').trim();
        if (!name) return toolError('create_item', 'INVALID_ARGS', 'Der Gegenstand braucht einen Namen.');

        // Art und Seltenheit landen als Text in der Datenbank und werden
        // in der Oberfläche gefiltert. Ein erfundener Wert wäre dort nie
        // wieder auffindbar — deshalb auf die bekannten zurückfallen.
        const category = ITEM_CATEGORIES.includes(toolArgs.category)
          ? toolArgs.category : 'Ausrüstung';
        const rarity = ITEM_RARITIES.includes(toolArgs.rarity)
          ? toolArgs.rarity : 'Gewöhnlich';
        const quantity = Math.max(1, Math.min(999, Math.round(Number(toolArgs.quantity) || 1)));

        const id = createItem({
          name,
          category,
          rarity,
          description: String(toolArgs.description || ''),
          effect: String(toolArgs.effect || ''),
          value: String(toolArgs.value || ''),
          quantity,
          location_id: null,
          notes: '',
        });
        return `Gegenstand "${name}" angelegt (ID: ${id}, ${category}, ${rarity}`
          + `${quantity > 1 ? `, ${quantity}x` : ''}).`;
      }

      case 'read_bestiary': {
        const vorlagen = listTemplates({
          setting: toolArgs.setting, species: toolArgs.species,
          combatRole: toolArgs.combat_role, environment: toolArgs.environment,
          tag: toolArgs.tag, difficulty: toolArgs.difficulty, suche: toolArgs.suche,
        });
        if (!vorlagen.length) return 'Keine Vorlage im Bestiarium passt zu diesen Angaben.';
        return vorlagen.map((v) => {
          const schlagworte = String(v.tags || '').split(',').filter(Boolean).join(', ');
          return `${v.name} [${v.species}, ${v.setting}, ${v.combat_role}, ${v.difficulty}] `
            + `${v.hp} LP, ${v.environment}, ${v.occurrence}`
            + (schlagworte ? ` — ${schlagworte}` : '')
            + (v.specials ? ` — ${v.specials}` : '');
        }).join('\n');
      }

      case 'create_enemy_template': {
        const name = String(toolArgs.name || '').trim();
        if (!name) return 'Fehler: Die Vorlage braucht einen Namen.';
        createTemplate({
          name,
          setting: toolArgs.setting, species: toolArgs.species,
          combat_role: toolArgs.combat_role, environment: toolArgs.environment,
          occurrence: toolArgs.occurrence, tags: toolArgs.tags,
          description: toolArgs.description, hp: toolArgs.hp,
          specials: toolArgs.specials, difficulty: toolArgs.difficulty,
        });
        return `Vorlage "${name}" liegt jetzt im Bestiarium.`;
      }

      case 'spawn_from_template': {
        const gesucht = String(toolArgs.template_name || '').trim().toLowerCase();
        if (!gesucht) return 'Fehler: Kein Vorlagenname angegeben.';
        const treffer = listTemplates().find((v) => v.name.toLowerCase() === gesucht)
          || listTemplates({ suche: gesucht })[0];
        if (!treffer) return `Fehler: Keine Vorlage namens "${toolArgs.template_name}" im Bestiarium.`;

        // Obergrenze niedriger als im Baukasten: ein vertipptes LLM soll
        // nicht fünfzig Datensätze in die Kampagne schreiben.
        const anzahl = Math.max(1, Math.min(20, Math.round(Number(toolArgs.count) || 1)));
        const gegner = buildEncounter([{ template: treffer, anzahl }]);
        for (const g of gegner) {
          const id = createNpc(g);
          // Das Porträt der Vorlage übernehmen, sonst steht der frisch
          // eingesetzte Gegner ohne Bild da.
          try { copyPortrait('template', treffer.id, 'npc', id); }
          catch (err) { swallowError(err, 'spawn:portrait'); }
        }
        return `${gegner.length}x "${treffer.name}" ins Abenteuer eingesetzt: `
          + gegner.map((g) => g.name).join(', ');
      }

      case 'roll_dice': {
        const result = rollFormula(toolArgs.formula);
        const details = result.results.map(r => `W${r.sides}→${r.roll}`).join(', ');
        try {
          appendDiceLog({
            roll_result: result.total,
            formula: result.formula,
            outcome: `Summe ${result.total}`,
            hidden: 1,
          });
        } catch (err) { swallowError(err, 'roll_dice:append'); }
        return `Würfelwurf ${result.formula}: [${details}]${result.modifier !== 0 ? ` ${result.modifier > 0 ? '+' : ''}${result.modifier}` : ''} = **${result.total}**`;
      }

      case 'roll_skill_check': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return toolError(toolName, 'NOT_FOUND', `Charakter "${toolArgs.character}" nicht gefunden.`);
        const skills = char.skills || {};
        let skillValue = null;
        for (const cat of Object.values(skills)) {
          if (typeof cat === 'object') {
            for (const [sName, sVal] of Object.entries(cat)) {
              if (sName.toLowerCase() === toolArgs.skill.toLowerCase()) {
                skillValue = sVal;
                break;
              }
            }
          }
          if (skillValue !== null) break;
        }
        if (skillValue === null) return toolError(toolName, 'NOT_FOUND', `Skill "${toolArgs.skill}" bei "${toolArgs.character}" nicht gefunden.`);
        const roll = rollDie(100);
        const outcome = evaluateW100(roll, skillValue);
        try {
          appendDiceLog({
            character_name: char.name,
            skill_name: toolArgs.skill,
            skill_value: skillValue,
            roll_result: roll,
            formula: 'W100',
            outcome,
          });
        } catch { /* Persistenz ist optional */ }
        return `**W100-Probe:** ${char.name} → ${toolArgs.skill} (${skillValue})\nWurf: ${roll} → **${outcome}**`;
      }

      // --- SCHREIB-TOOLS ---
      case 'create_character': {
        const skills = toolArgs.skills || { [SKILL_CATEGORIES[0]]: {}, [SKILL_CATEGORIES[1]]: {}, [SKILL_CATEGORIES[2]]: {} };
        const hp = toolArgs.hp || 10;
        const id = createCharacter({
          name: toolArgs.name,
          profession: toolArgs.profession || '',
          background: toolArgs.background || '',
          hp_current: hp,
          hp_max: hp,
          skills,
          inventory: [],
          relationships: [],
          notes: '',
        });
        return `Charakter "${toolArgs.name}" wurde erstellt (ID: ${id}).`;
      }

      case 'update_character_hp': {
        const char = findCharacterByName(toolArgs.name);
        if (!char) return toolError(toolName, 'NOT_FOUND', `Charakter "${toolArgs.name}" nicht gefunden.`);
        // Number(): das LLM liefert die Änderung oft als String ("-3").
        // Ohne Umwandlung würde '+' zu String-Konkatenation werden und
        // aus 10 und "5" die LP-Zahl 105 machen.
        const change = Number(toolArgs.change);
        if (!Number.isFinite(change)) {
          return toolError(toolName, 'INVALID_ARGS', `"change" muss eine Zahl sein, war: ${JSON.stringify(toolArgs.change)}`);
        }
        const newHp = Math.max(0, Math.min(char.hp_max, char.hp_current + change));
        updateCharacter(char.id, { hp_current: newHp });
        return `${char.name}: LP ${char.hp_current} → ${newHp} (von max. ${char.hp_max}).`;
      }

      case 'update_character_skill': {
        const char = findCharacterByName(toolArgs.name);
        if (!char) return `Charakter "${toolArgs.name}" nicht gefunden.`;
        const skills = char.skills || { [SKILL_CATEGORIES[0]]: {}, [SKILL_CATEGORIES[1]]: {}, [SKILL_CATEGORIES[2]]: {} };
        // Skill in allen Kategorien suchen oder in Handeln ablegen
        let found = false;
        for (const cat of Object.keys(skills)) {
          if (typeof skills[cat] === 'object' && toolArgs.skill in skills[cat]) {
            skills[cat][toolArgs.skill] = toolArgs.value;
            found = true;
            break;
          }
        }
        if (!found) {
          if (!skills[SKILL_CATEGORIES[2]]) skills[SKILL_CATEGORIES[2]] = {};
          skills[SKILL_CATEGORIES[2]][toolArgs.skill] = toolArgs.value;
        }
        updateCharacter(char.id, { skills });
        return `${char.name}: Skill "${toolArgs.skill}" auf ${toolArgs.value} gesetzt.`;
      }

      case 'add_to_inventory': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return `Charakter "${toolArgs.character}" nicht gefunden.`;
        const inventory = inventarErgaenzen(char.inventory, toolArgs.item);
        if (inventory.length === (char.inventory?.length ?? 0)) {
          return toolError('add_to_inventory', 'INVALID_ARGS', 'Kein Gegenstand angegeben.');
        }
        updateCharacter(char.id, { inventory });
        return `"${toolArgs.item}" zu ${char.name}s Inventar hinzugefügt.`;
      }

      case 'remove_from_inventory': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return `Charakter "${toolArgs.character}" nicht gefunden.`;
        // Genau ein Exemplar. Vorher filterte ein Teilstring über die
        // ganze Liste: "Dolch" löschte alle drei Dolche mitsamt dem
        // "Dolch des Verräters".
        const { inventar: after, entfernt } = inventarEntfernen(char.inventory, toolArgs.item);
        if (!entfernt) return `"${toolArgs.item}" nicht in ${char.name}s Inventar gefunden.`;
        updateCharacter(char.id, { inventory: after });
        // Den tatsächlich entfernten Eintrag nennen, nicht den Suchbegriff:
        // bei einem Teiltreffer sind das zwei verschiedene Dinge.
        return `"${entfernt}" aus ${char.name}s Inventar entfernt.`;
      }

      case 'create_npc': {
        const hp = toolArgs.hp || 10;
        const id = createNpc({
          name: toolArgs.name,
          role: toolArgs.role || '',
          description: toolArgs.description || '',
          disposition: toolArgs.disposition || NPC_DISPOSITION.NEUTRAL,
          category: toolArgs.category || NPC_CATEGORY.STORY,
          hp_current: hp,
          hp_max: hp,
          skills: toolArgs.skills || {},
          attacks: toolArgs.attacks || [],
          faction: '',
          specials: '',
          notes: '',
        });
        return `NPC "${toolArgs.name}" erstellt (ID: ${id}).`;
      }

      case 'update_npc': {
        const npc = findNpcByName(toolArgs.name);
        if (!npc) return toolError(toolName, 'NOT_FOUND', `NPC "${toolArgs.name}" nicht gefunden.`);
        // Nur inhaltliche Felder zulassen. Vorher ging toolArgs.fields
        // ungefiltert in das UPDATE — das LLM konnte damit id, created_at
        // oder location_id überschreiben.
        const fields = toolArgs.fields && typeof toolArgs.fields === 'object' ? toolArgs.fields : {};
        const patch = {};
        for (const key of NPC_UPDATABLE_FIELDS) {
          if (key in fields) patch[key] = fields[key];
        }
        if (Object.keys(patch).length === 0) {
          return toolError(toolName, 'INVALID_ARGS', `Keine änderbaren Felder angegeben. Erlaubt: ${NPC_UPDATABLE_FIELDS.join(', ')}`);
        }
        updateNpc(npc.id, patch);
        return `NPC "${toolArgs.name}" aktualisiert (${Object.keys(patch).join(', ')}).`;
      }

      case 'delete_npc': {
        const npc = findNpcByName(toolArgs.name);
        if (!npc) return `NPC "${toolArgs.name}" nicht gefunden.`;
        deleteNpc(npc.id);
        return `NPC "${toolArgs.name}" gelöscht.`;
      }

      case 'create_scene': {
        const db = getDb();
        const stmt = db.prepare(`
          INSERT INTO story_scenes (title, description, act, chapter, sort_order, status)
          VALUES (?, ?, ?, ?, 0, ?)
        `);
        const result = stmt.run(
          toolArgs.title,
          toolArgs.description || '',
          toolArgs.act || 1,
          toolArgs.chapter || 1,
          SCENE_STATUS.PLANNED,
        );
        return `Szene "${toolArgs.title}" erstellt (ID: ${result.lastInsertRowid}).`;
      }

      case 'update_scene_status': {
        const db = getDb();
        const scene = db.prepare(`SELECT * FROM story_scenes WHERE lower(title) = lower(?) LIMIT 1`).get(toolArgs.title);
        if (!scene) return toolError(toolName, 'NOT_FOUND', `Szene "${toolArgs.title}" nicht gefunden.`);
        // Status gegen die bekannten Werte prüfen, sonst schreibt das LLM
        // einen Freitext-Status, den die Filter der UI nicht mehr finden.
        if (!SCENE_STATUSES.includes(toolArgs.status)) {
          return toolError(toolName, 'INVALID_ARGS', `Unbekannter Status "${toolArgs.status}". Erlaubt: ${SCENE_STATUSES.join(', ')}`);
        }
        db.prepare(`UPDATE story_scenes SET status = ?, updated_at = datetime('now') WHERE id = ?`).run(toolArgs.status, scene.id);
        return `Status von Szene "${toolArgs.title}" auf "${toolArgs.status}" gesetzt.`;
      }

      case 'add_plot_hook': {
        const db = getDb();
        const result = db.prepare(`INSERT INTO plot_hooks (description, resolved) VALUES (?, 0)`).run(toolArgs.description);
        return `Plot-Hook hinzugefügt (ID: ${result.lastInsertRowid}): "${toolArgs.description}"`;
      }

      case 'resolve_plot_hook': {
        const db = getDb();
        const hook = db.prepare(`SELECT * FROM plot_hooks WHERE lower(description) LIKE lower(?) AND resolved = 0 LIMIT 1`)
          .get(`%${toolArgs.description}%`);
        if (!hook) return `Kein offener Plot-Hook mit "${toolArgs.description}" gefunden.`;
        db.prepare(`UPDATE plot_hooks SET resolved = 1 WHERE id = ?`).run(hook.id);
        return `Plot-Hook aufgelöst: "${hook.description}"`;
      }

      case 'create_location': {
        const db = getDb();
        const result = db.prepare(`INSERT INTO locations (name, description, atmosphere, type) VALUES (?, ?, ?, ?)`)
          .run(toolArgs.name, toolArgs.description || '', toolArgs.atmosphere || '', toolArgs.type || 'Ort');
        return `Ort "${toolArgs.name}" erstellt (ID: ${result.lastInsertRowid}).`;
      }

      case 'create_session_log': {
        const sessions = getAllSessions();
        let nextNumber;
        if (toolArgs.session_number) {
          nextNumber = toolArgs.session_number;
        } else {
          // Sicher gegen leere Arrays und sehr große Listen (kein Math.max(...arr))
          let max = 0;
          for (const s of sessions) {
            if (typeof s.session_number === 'number' && s.session_number > max) {
              max = s.session_number;
            }
          }
          nextNumber = max + 1;
        }
        const id = createSession({
          session_number: nextNumber,
          date: toolArgs.date || new Date().toISOString().slice(0, 10),
          summary: toolArgs.summary || '',
          decisions: toolArgs.decisions || '',
          cliffhanger: toolArgs.cliffhanger || '',
          players_present: [],
          linked_scene_ids: [],
        });
        return `Session #${nextNumber} gespeichert (ID: ${id}).`;
      }

      case 'add_session_note': {
        const id = createNote({
          title: toolArgs.title,
          content: toolArgs.content || '',
          folder: toolArgs.folder || 'Allgemein',
          tags: [],
        });
        return `Notiz "${toolArgs.title}" erstellt (ID: ${id}).`;
      }

      case 'link_npc_to_location': {
        const db = getDb();
        const npc = db.prepare(`SELECT * FROM npcs WHERE lower(name) = lower(?) LIMIT 1`).get(toolArgs.npc_name);
        if (!npc) return `NPC "${toolArgs.npc_name}" nicht gefunden.`;
        const loc = db.prepare(`SELECT * FROM locations WHERE lower(name) = lower(?) LIMIT 1`).get(toolArgs.location_name);
        if (!loc) return `Ort "${toolArgs.location_name}" nicht gefunden.`;
        // Ort am NPC setzen
        db.prepare(`UPDATE npcs SET location_id = ? WHERE id = ?`).run(loc.id, npc.id);
        // und den NPC in die Liste des Orts aufnehmen
        let linkedIds = [];
        try { linkedIds = JSON.parse(loc.linked_npc_ids || '[]'); } catch { /* kaputtes JSON: mit leerer Liste weitermachen */ }
        if (!linkedIds.includes(npc.id)) {
          linkedIds.push(npc.id);
          updateLocation(loc.id, { linked_npc_ids: linkedIds });
        }
        return `NPC "${npc.name}" mit Ort "${loc.name}" verknüpft.`;
      }

      case 'generate_recap': {
        // getAllSessions() liefert absteigend (neueste zuerst), deshalb
        // slice vom Anfang. Vorher stand hier slice(-n), was zusammen mit
        // der jetzt definierten Sortierung die ältesten Sitzungen gezogen hätte.
        const sessions = getAllSessions();
        const maxSessions = Number(toolArgs.max_sessions) > 0 ? Number(toolArgs.max_sessions) : 5;
        const recentSessions = sessions.slice(0, maxSessions);
        if (!recentSessions.length) return 'Noch keine Sessions vorhanden.';
        const style = toolArgs.style || 'Neutral';
        const summaries = recentSessions.map(s => `Session ${s.session_number || '?'} (${s.date || 'unbekannt'}): ${s.summary || 'keine Zusammenfassung'}`).join('\n');
        return `[Generiere eine "${style}"-Zusammenfassung der folgenden Sessions:\n${summaries}]`;
      }

      default:
        return toolError(toolName, 'NOT_FOUND', `Unbekanntes Tool: ${toolName}`);
    }
  } catch (err) {
    return toolError(toolName, 'EXECUTION_ERROR', err.message);
  }
}

/**
 * Formatiert einen strukturierten Fehler-String, den das LLM parsen kann.
 * Format: [ERROR:<code>] <message>
 * Erlaubt dem LLM, Fehler zu erkennen und ggf. zu reagieren statt
 * in Endlosschleifen zu geraten.
 */
export function toolError(toolName, code, message) {
  return `[ERROR:${code}] ${toolName}: ${message}`;
}
