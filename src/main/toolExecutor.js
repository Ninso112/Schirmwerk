import { getDb } from './database.js';
import {
  getAllCharacters,
  createCharacter, updateCharacter,
  getAllNpcs, createNpc, updateNpc, deleteNpc,
  getAllSessions, createSession,
  createNote,
  getAllLocations, updateLocation,
} from './database.js';

// Würfelformel parsen: "3W6+5", "W100", "2W10-2"
function rollFormula(formula) {
  const cleanFormula = formula.replace(/\s/g, '').toUpperCase().replace(/D/g, 'W');
  const results = [];
  let total = 0;

  // Regex für Würfelteile: optionale Zahl, W, Würfelgröße
  const diceRegex = /(\d*)W(\d+)/g;
  let match;
  while ((match = diceRegex.exec(cleanFormula)) !== null) {
    const count = parseInt(match[1] || '1', 10);
    const sides = parseInt(match[2], 10);
    for (let i = 0; i < count; i++) {
      const roll = Math.floor(Math.random() * sides) + 1;
      results.push({ sides, roll });
      total += roll;
    }
  }

  // Modifier parsen (+5, -3)
  const modMatch = cleanFormula.match(/[+-]\d+$/);
  const modifier = modMatch ? parseInt(modMatch[0], 10) : 0;
  total += modifier;

  return { formula, results, modifier, total };
}

// HTBAH W100-Auswertung
function evaluateW100(roll, skillValue) {
  const isDouble = roll > 9 && roll % 11 === 0; // 11, 22, 33 ... 99
  const success = roll <= skillValue;
  if (isDouble && success) return 'Kritischer Erfolg (Goldzahl)';
  if (isDouble && !success) return 'Kritischer Misserfolg (Schwarzzahl)';
  if (success) return 'Erfolg';
  return 'Misserfolg';
}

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
export function executeTool(toolName, toolArgs) {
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
        if (!char) return `Charakter "${toolArgs.name}" nicht gefunden.`;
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
        if (!npc) return `NPC "${toolArgs.name}" nicht gefunden.`;
        const attacks = (npc.attacks || []).map(a => `  ${a.name}: ${a.formula}`).join('\n');
        return `**${npc.name}** (${npc.role || npc.category})\nDisposition: ${npc.disposition}\nLP: ${npc.hp_current}/${npc.hp_max}\nFraktion: ${npc.faction || 'keine'}\nBeschreibung: ${npc.description || 'keine'}\nAngriffe:\n${attacks || '  keine'}\nBesonderheiten: ${npc.specials || 'keine'}`;
      }

      case 'read_current_scene': {
        const db = getDb();
        const scene = db.prepare(`SELECT * FROM story_scenes WHERE status = 'Aktiv' LIMIT 1`).get();
        if (!scene) return 'Keine aktive Szene vorhanden.';
        return `**Aktive Szene:** ${scene.title}\n${scene.description || ''}`;
      }

      case 'read_story_outline': {
        const db = getDb();
        const scenes = db.prepare(`SELECT * FROM story_scenes ORDER BY act, chapter, sort_order`).all();
        if (!scenes.length) return 'Keine Szenen vorhanden.';
        return scenes.map(s => `Akt ${s.act}/Kap ${s.chapter}: [${s.status}] ${s.title}`).join('\n');
      }

      case 'roll_dice': {
        const result = rollFormula(toolArgs.formula);
        const details = result.results.map(r => `W${r.sides}→${r.roll}`).join(', ');
        return `Würfelwurf ${result.formula}: [${details}]${result.modifier !== 0 ? ` ${result.modifier > 0 ? '+' : ''}${result.modifier}` : ''} = **${result.total}**`;
      }

      case 'roll_skill_check': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return `Charakter "${toolArgs.character}" nicht gefunden.`;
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
        if (skillValue === null) return `Skill "${toolArgs.skill}" bei "${toolArgs.character}" nicht gefunden.`;
        const roll = Math.floor(Math.random() * 100) + 1;
        const outcome = evaluateW100(roll, skillValue);
        return `**W100-Probe:** ${char.name} → ${toolArgs.skill} (${skillValue})\nWurf: ${roll} → **${outcome}**`;
      }

      // --- SCHREIB-TOOLS ---
      case 'create_character': {
        const skills = toolArgs.skills || { Wissen: {}, Soziales: {}, Handeln: {} };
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
        if (!char) return `Charakter "${toolArgs.name}" nicht gefunden.`;
        const newHp = Math.max(0, char.hp_current + toolArgs.change);
        updateCharacter(char.id, { hp_current: newHp });
        return `${char.name}: LP ${char.hp_current} → ${newHp} (von max. ${char.hp_max}).`;
      }

      case 'update_character_skill': {
        const char = findCharacterByName(toolArgs.name);
        if (!char) return `Charakter "${toolArgs.name}" nicht gefunden.`;
        const skills = char.skills || { Wissen: {}, Soziales: {}, Handeln: {} };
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
          if (!skills.Handeln) skills.Handeln = {};
          skills.Handeln[toolArgs.skill] = toolArgs.value;
        }
        updateCharacter(char.id, { skills });
        return `${char.name}: Skill "${toolArgs.skill}" auf ${toolArgs.value} gesetzt.`;
      }

      case 'add_to_inventory': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return `Charakter "${toolArgs.character}" nicht gefunden.`;
        const inventory = [...(char.inventory || []), toolArgs.item];
        updateCharacter(char.id, { inventory });
        return `"${toolArgs.item}" zu ${char.name}s Inventar hinzugefügt.`;
      }

      case 'remove_from_inventory': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return `Charakter "${toolArgs.character}" nicht gefunden.`;
        const before = char.inventory || [];
        const after = before.filter(i => !i.toLowerCase().includes(toolArgs.item.toLowerCase()));
        if (before.length === after.length) return `"${toolArgs.item}" nicht in ${char.name}s Inventar gefunden.`;
        updateCharacter(char.id, { inventory: after });
        return `"${toolArgs.item}" aus ${char.name}s Inventar entfernt.`;
      }

      case 'create_npc': {
        const hp = toolArgs.hp || 10;
        const id = createNpc({
          name: toolArgs.name,
          role: toolArgs.role || '',
          description: toolArgs.description || '',
          disposition: toolArgs.disposition || 'Neutral',
          category: toolArgs.category || 'Story-NPC',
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
        if (!npc) return `NPC "${toolArgs.name}" nicht gefunden.`;
        updateNpc(npc.id, toolArgs.fields);
        return `NPC "${toolArgs.name}" aktualisiert.`;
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
          VALUES (?, ?, ?, ?, 0, 'Geplant')
        `);
        const result = stmt.run(
          toolArgs.title,
          toolArgs.description || '',
          toolArgs.act || 1,
          toolArgs.chapter || 1,
        );
        return `Szene "${toolArgs.title}" erstellt (ID: ${result.lastInsertRowid}).`;
      }

      case 'update_scene_status': {
        const db = getDb();
        const scene = db.prepare(`SELECT * FROM story_scenes WHERE lower(title) = lower(?) LIMIT 1`).get(toolArgs.title);
        if (!scene) return `Szene "${toolArgs.title}" nicht gefunden.`;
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
        const nextNumber = toolArgs.session_number || (sessions.length > 0 ? Math.max(...sessions.map(s => s.session_number || 0)) + 1 : 1);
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
        // Update NPC's location_id
        db.prepare(`UPDATE npcs SET location_id = ? WHERE id = ?`).run(loc.id, npc.id);
        // Update location's linked_npc_ids
        let linkedIds = [];
        try { linkedIds = JSON.parse(loc.linked_npc_ids || '[]'); } catch {}
        if (!linkedIds.includes(npc.id)) {
          linkedIds.push(npc.id);
          updateLocation(loc.id, { linked_npc_ids: linkedIds });
        }
        return `NPC "${npc.name}" mit Ort "${loc.name}" verknüpft.`;
      }

      case 'generate_recap': {
        const sessions = getAllSessions();
        const maxSessions = toolArgs.max_sessions || 5;
        const recentSessions = sessions.slice(-maxSessions);
        if (!recentSessions.length) return 'Noch keine Sessions vorhanden.';
        const style = toolArgs.style || 'Neutral';
        const summaries = recentSessions.map(s => `Session ${s.session_number || '?'} (${s.date || 'unbekannt'}): ${s.summary || 'keine Zusammenfassung'}`).join('\n');
        return `[Generiere eine "${style}"-Zusammenfassung der folgenden Sessions:\n${summaries}]`;
      }

      default:
        return `Unbekanntes Tool: ${toolName}`;
    }
  } catch (err) {
    return `Fehler bei Tool "${toolName}": ${err.message}`;
  }
}
