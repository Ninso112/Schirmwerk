import { swallowError } from './logger.js';
import { sucheImRegelwerk } from './regelwerk.js';
import {
  getDb, appendDiceLog, parseJsonFields,
  getAllCharacters,
  createCharacter, updateCharacter,
  getAllNpcs, createNpc, updateNpc, deleteNpc,
  createScene, updateScene,
  createPlotHook, resolvePlotHook,
  getAllSessions, createSession,
  createNote,
  createLocation, updateLocation,
  getAllItems, createItem,
  getAllRandomTables, createRandomTable,
  getAllChronicle, createChronicleEntry, getMeta, setMeta,
  updateFaction, listItemVorlagen,
  getAllClues, updateClue, createClue,
  listTemplates, createTemplate,
  copyPortrait,
} from './database/index.js';
import { rollFormula, evaluateW100, rollDie, probenWert, gruppenprobe } from '../shared/dice.js';
import { buildEncounter } from '../shared/bestiary.js';
import { leseBeziehungen, beziehungsZielName } from '../shared/beziehungsnetz.js';
import { KALENDER_META_KEY, leseKalender, zeitText } from '../shared/kalender.js';
import { t } from '../shared/uiStrings.js';
import { START_LP, MAX_FAEHIGKEIT, begabungDerProbe, bewusstlosDurch } from '../shared/regelwerk.js';
import { leseZiele } from '../shared/ziele.js';
import { patzerFolge } from '../shared/patzer.js';
import { ITEM_FILTER_META_KEY, leseItemFilter, ausgeschlosseneTags, normalisiereTags, tagsAlsListe } from '../shared/tags.js';
import { klemmeAnsehen, ansehenKey, istFeindlich } from '../shared/ansehen.js';
import { gueltigeEintraege, wuerfleTabelle, tabellenLogEintrag, MAX_TABLE_ENTRIES } from '../shared/randomTables.js';
import { inventarErgaenzen, inventarEntfernen } from '../shared/inventory.js';
import { SCENE_STATUS, SCENE_STATUSES, NPC_DISPOSITION, NPC_DISPOSITIONS, NPC_CATEGORY, NPC_CATEGORIES, SKILL_CATEGORIES, ITEM_CATEGORIES, ITEM_RARITIES } from '../shared/constants.js';

// Felder, die das LLM per update_npc ändern darf. Bewusst ohne id,
// created_at, updated_at und location_id (letzteres gehört zu
// link_npc_to_location, damit beide Seiten der Verknüpfung stimmen).
const NPC_UPDATABLE_FIELDS = Object.freeze([
  'role', 'description', 'motivation', 'disposition', 'faction',
  'category', 'hp_current', 'hp_max', 'skills', 'attacks', 'specials', 'notes', 'bekannt',
]);

// Markierung für NSCs, die die Gruppe noch nicht kennt — damit die KI sie
// in Texten für die Spieler (z.B. "Was bisher geschah") weglässt.
const unbekanntMarke = (n) => (n.bekannt === 0 ? ' [der Gruppe unbekannt]' : '');

// Das LLM schickt Wahrheitswerte gern als Text: "false", "0" oder "nein"
// sind aber truthy und hätten einen NSC so bekannt gemacht.
const alsSchalter = (w) => (/^\s*(0|false|nein|no|falsch)?\s*$/i.test(String(w ?? '')) ? 0 : 1);

// Haltung, Kategorie und LP eines NSC auf gültige Werte bringen. Ein
// erfundener Status fände kein Filter der Oberfläche wieder, und ein Text
// in der LP-Spalte ("viel") bräche das Rechnen im Kampf.
const npcHaltung = (wert, sonst) => (NPC_DISPOSITIONS.includes(wert) ? wert : sonst);
const npcKategorie = (wert, sonst) => (NPC_CATEGORIES.includes(wert) ? wert : sonst);
function npcLp(wert, sonst) {
  const n = Math.round(Number(wert));
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 9999) : sonst;
}

// Datensatz nach Name suchen (case-insensitive). `tabelle` und `spalte`
// stammen nur aus den Aufrufen unten, nie vom LLM.
function findeNachName(tabelle, spalte, name, jsonFelder = []) {
  const row = getDb().prepare(`SELECT * FROM ${tabelle} WHERE lower(${spalte}) = lower(?) LIMIT 1`).get(name);
  return row ? parseJsonFields(row, jsonFelder) : null;
}

const findCharacterByName = (name) => findeNachName('characters', 'name', name, ['skills', 'inventory', 'relationships']);
const findNpcByName = (name) => findeNachName('npcs', 'name', name, ['skills', 'attacks']);

/** Beziehungen eines Charakters als Text, mit den Namen der Gegenüber. */
function beziehungenText(roh) {
  const liste = leseBeziehungen(roh);
  if (liste.length === 0) return '';
  const namen = (tabelle) => getDb().prepare(`SELECT id, name FROM ${tabelle}`).all();
  const ziele = {
    characters: namen('characters'), npcs: namen('npcs'),
    factions: namen('factions'), locations: namen('locations'),
  };
  return liste
    .map((b) => ({ name: beziehungsZielName(b, ziele), text: b.text }))
    .filter((b) => b.name)
    .map((b) => (b.text ? `${b.name} (${b.text})` : b.name))
    .join('; ');
}

const chronikZeit = (minuten) => zeitText(minuten, (key, params) => t(key, params, 'de'));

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
        const beziehungen = beziehungenText(char.relationships);
        const ziele = leseZiele(char.ziele).map((z) => `${z.text} (${z.erreicht}/${z.schritte})`);
        return `**${char.name}** (${char.profession || 'unbekannt'})\nLP: ${char.hp_current}/${char.hp_max}\nAlter: ${char.age || '?'}\nSkills:\n${skills || '  keine'}\nInventar: ${(char.inventory || []).join(', ') || 'leer'}\nHintergrund: ${char.background || 'unbekannt'}`
          + (beziehungen ? `\nBeziehungen: ${beziehungen}` : '')
          + (ziele.length ? `\nPersönliche Ziele: ${ziele.join('; ')}` : '');
      }

      case 'read_all_npcs': {
        const npcs = getAllNpcs();
        if (!npcs.length) return 'Keine NPCs vorhanden.';
        return npcs.map(n => `${n.name}${unbekanntMarke(n)} (${n.role || n.category}): ${n.disposition}, LP ${n.hp_current}/${n.hp_max}`).join('\n');
      }

      case 'read_npc': {
        const npc = findNpcByName(toolArgs.name);
        if (!npc) return toolError(toolName, 'NOT_FOUND', `NPC "${toolArgs.name}" nicht gefunden.`);
        const attacks = (npc.attacks || []).map(a => `  ${a.name}: ${a.formula}`).join('\n');
        const beziehungen = beziehungenText(npc.relationships);
        return `**${npc.name}**${unbekanntMarke(npc)} (${npc.role || npc.category})\nDisposition: ${npc.disposition}\nLP: ${npc.hp_current}/${npc.hp_max}\nFraktion: ${npc.faction || 'keine'}\nBeschreibung: ${npc.description || 'keine'}\nAngriffe:\n${attacks || '  keine'}\nBesonderheiten: ${npc.specials || 'keine'}`
          + (beziehungen ? `\nBeziehungen: ${beziehungen}` : '');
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
        // Was das Setting ausschliesst (z.B. Schusswaffen in Fantasy), legt
        // die KI auch nicht an.
        const verboten = ausgeschlosseneTags(toolArgs.tags, leseItemFilter(getMeta(ITEM_FILTER_META_KEY)));
        if (verboten.length) return toolError('create_item', 'NOT_ALLOWED', `In dieser Kampagne gibt es keine Gegenstände mit: ${verboten.join(', ')}.`);

        const id = createItem({
          tags: normalisiereTags(toolArgs.tags),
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

      case 'read_item_library': {
        const vorlagen = listItemVorlagen({ suche: String(toolArgs.query || ''), filter: leseItemFilter(getMeta(ITEM_FILTER_META_KEY)) });
        if (!vorlagen.length) return 'Keine passenden Vorlagen in der Gegenstands-Bibliothek.';
        return vorlagen.slice(0, 30).map((v) => `- ${v.name} (${v.category}, ${v.rarity}${v.value ? `, ${v.value}` : ''})`
          + `${tagsAlsListe(v.tags).length ? ` [${tagsAlsListe(v.tags).join(', ')}]` : ''}${v.effect ? `: ${v.effect}` : ''}`).join('\n');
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
        const gegner = buildEncounter([{ template: treffer, anzahl }], getAllNpcs().map((n) => n.name));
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

      case 'read_random_tables': {
        const tabellen = getAllRandomTables();
        if (!tabellen.length) return 'Keine Zufallstabellen vorhanden.';
        const gesucht = String(toolArgs.name || '').trim().toLowerCase();
        if (!gesucht) {
          return tabellen.map((t) => `${t.name} (${gueltigeEintraege(t.entries).length} Einträge)`).join('\n');
        }
        const tabelle = tabellen.find((t) => t.name.toLowerCase() === gesucht);
        if (!tabelle) return toolError(toolName, 'NOT_FOUND', `Zufallstabelle "${toolArgs.name}" nicht gefunden.`);
        return `**${tabelle.name}**\n` + gueltigeEintraege(tabelle.entries).map((e, i) => `${i + 1}. ${e}`).join('\n');
      }

      case 'roll_random_table': {
        const gesucht = String(toolArgs.name || '').trim().toLowerCase();
        const tabelle = getAllRandomTables().find((t) => t.name.toLowerCase() === gesucht);
        if (!tabelle) return toolError(toolName, 'NOT_FOUND', `Zufallstabelle "${toolArgs.name}" nicht gefunden.`);
        const ergebnis = wuerfleTabelle(tabelle.entries);
        if (!ergebnis) return toolError(toolName, 'EMPTY', `Die Tabelle "${tabelle.name}" hat keine Einträge.`);
        try { appendDiceLog(tabellenLogEintrag(tabelle.name, ergebnis)); }
        catch (err) { swallowError(err, 'roll_random_table:append'); }
        return `${tabelle.name} (W${ergebnis.seiten} → ${ergebnis.wurf}): **${ergebnis.text}**`;
      }

      case 'create_random_table': {
        const name = String(toolArgs.name || '').trim();
        if (!name) return toolError(toolName, 'INVALID_ARGS', 'Die Tabelle braucht einen Namen.');
        const entries = gueltigeEintraege(toolArgs.entries).slice(0, MAX_TABLE_ENTRIES);
        if (!entries.length) return toolError(toolName, 'INVALID_ARGS', 'Die Tabelle braucht mindestens einen Eintrag.');
        const id = createRandomTable({ name, entries });
        return `Zufallstabelle "${name}" mit ${entries.length} Einträgen angelegt (ID: ${id}).`;
      }

      case 'roll_skill_check': {
        const char = findCharacterByName(toolArgs.character);
        if (!char) return toolError(toolName, 'NOT_FOUND', `Charakter "${toolArgs.character}" nicht gefunden.`);
        // Fähigkeit, sonst Begabung (Handeln, Wissen, Soziales) — Regelwerk S. 20.
        const probe = probenWert(char, toolArgs.skill);
        if (probe === null) return toolError(toolName, 'NOT_FOUND', `Skill "${toolArgs.skill}" bei "${toolArgs.character}" nicht gefunden. Ohne passende Fähigkeit wird auf die Begabung gewürfelt (Handeln, Wissen oder Soziales).`);
        const { wert: skillValue, begabung } = probe;
        const roll = rollDie(100);
        const outcome = evaluateW100(roll, skillValue, { begabung });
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
        const patzer = outcome === 'Kritischer Misserfolg' ? `\nPatzerfolge (Vorschlag): ${patzerFolge(begabungDerProbe(char.skills, toolArgs.skill), getAllRandomTables())}` : '';
        return `**W100-Probe:** ${char.name} → ${toolArgs.skill} (${skillValue})\nWurf: ${roll} → **${outcome}**${patzer}`;
      }

      case 'read_chronicle': {
        const eintraege = getAllChronicle();
        if (!eintraege.length) return 'Die Chronik ist noch leer.';
        return eintraege.map((e) => `- ${e.world_minutes != null ? `${chronikZeit(e.world_minutes)}: ` : ''}${e.text}`).join('\n');
      }

      case 'read_clues': {
        const hinweise = getAllClues();
        if (!hinweise.length) return 'Noch keine Hinweise angelegt.';
        return hinweise.map((h) => `- [${h.revealed ? 'enthüllt' : 'verborgen'}] ${h.title}${h.text ? `: ${h.text}` : ''}`).join('\n');
      }

      case 'search_rules': {
        const { verfuegbar, treffer } = sucheImRegelwerk(String(toolArgs.query || ''), { max: 5, umfeld: 500 });
        if (!verfuegbar) return toolError(toolName, 'NOT_FOUND', 'Kein Regelwerk.pdf geladen.');
        if (!treffer.length) return `Keine Stelle im Regelwerk zu "${toolArgs.query}".`;
        return treffer.map((t, i) => `[${i + 1}] ${t.ausschnitt}`).join('\n\n');
      }

      case 'roll_group_check': {
        const skill = String(toolArgs.skill || '').trim();
        if (!skill) return toolError(toolName, 'INVALID_ARGS', 'Welcher Skill soll geprobt werden?');
        const ergebnisse = gruppenprobe(getAllCharacters().filter((c) => c.is_player_character !== 0), skill);
        const mitWert = ergebnisse.filter((e) => e.wurf !== null);
        if (mitWert.length === 0) return toolError(toolName, 'NOT_FOUND', `Niemand in der Gruppe hat den Skill "${skill}".`);
        for (const e of mitWert) {
          try {
            appendDiceLog({ character_name: e.name, skill_name: skill, skill_value: e.wert,
              roll_result: e.wurf, formula: 'W100', outcome: evaluateW100(e.wurf, e.wert, { begabung: e.begabung }) });
          } catch (err) { swallowError(err, 'roll_group_check:append'); }
        }
        const figuren = getAllCharacters();
        const folge = (e) => (e.kind === 'criticalFailure'
          ? ` — Patzerfolge (Vorschlag): ${patzerFolge(begabungDerProbe(figuren.find((c) => c.id === e.id)?.skills, skill), getAllRandomTables())}`
          : '');
        return `**Gruppenprobe ${skill}:**\n` + ergebnisse.map((e) => (e.wurf === null
          ? `- ${e.name}: hat den Skill nicht`
          : `- ${e.name} (${e.wert}): ${e.wurf} → **${evaluateW100(e.wurf, e.wert, { begabung: e.begabung })}**${folge(e)}`)).join('\n');
      }

      // --- SCHREIB-TOOLS ---

      case 'reveal_clue': {
        const gesucht = String(toolArgs.title || '').trim().toLowerCase();
        const hinweis = getAllClues().find((h) => h.title.toLowerCase() === gesucht);
        if (!hinweis) return toolError(toolName, 'NOT_FOUND', `Hinweis "${toolArgs.title}" nicht gefunden.`);
        if (hinweis.revealed) return `"${hinweis.title}" war schon enthüllt.`;
        updateClue(hinweis.id, { revealed: true });
        return `Hinweis "${hinweis.title}" als enthüllt markiert.`;
      }

      case 'change_faction_reputation': {
        const fraktion = findeNachName('factions', 'name', String(toolArgs.name || ''));
        if (!fraktion) return toolError(toolName, 'NOT_FOUND', `Fraktion "${toolArgs.name}" nicht gefunden.`);
        const neu = klemmeAnsehen((fraktion.reputation || 0) + Math.round(Number(toolArgs.change) || 0));
        updateFaction(fraktion.id, { reputation: neu });
        const stufe = t(ansehenKey(neu), {}, 'de');
        return `Ansehen bei "${fraktion.name}" jetzt ${neu > 0 ? '+' : ''}${neu} (${stufe})${istFeindlich(neu) ? ' — die Fraktion ist der Gruppe feindlich gesinnt.' : '.'}`;
      }

      case 'create_clue': {
        const title = String(toolArgs.title || '').trim();
        if (!title) return toolError(toolName, 'INVALID_ARGS', 'Der Hinweis braucht einen Titel.');
        const szene = toolArgs.scene_title ? findeNachName('story_scenes', 'title', String(toolArgs.scene_title)) : null;
        const ort = toolArgs.location_name ? findeNachName('locations', 'name', String(toolArgs.location_name)) : null;
        createClue({
          title,
          text: String(toolArgs.text || ''),
          linked_scene_id: szene?.id ?? null,
          linked_location_id: ort?.id ?? null,
        });
        const fehlt = [
          toolArgs.scene_title && !szene ? `Szene "${toolArgs.scene_title}"` : null,
          toolArgs.location_name && !ort ? `Ort "${toolArgs.location_name}"` : null,
        ].filter(Boolean);
        return `Hinweis "${title}" angelegt (verborgen).${fehlt.length ? ` Nicht gefunden, daher nicht verknüpft: ${fehlt.join(', ')}.` : ''}`;
      }

      case 'show_to_players': {
        const title = String(toolArgs.title || '').trim().slice(0, 200);
        const text = String(toolArgs.text || '').trim().slice(0, 20000);
        if (!title && !text) return toolError(toolName, 'INVALID_ARGS', 'Was soll gezeigt werden?');
        // Gleiches Format wie "An Spieler zeigen" (renderer/utils/handout.js).
        setMeta('playerHandout', JSON.stringify({ title, text, imagePath: '', at: Date.now() }));
        return `Im Spielerfenster gezeigt: "${title}".`;
      }

      case 'add_chronicle_entry': {
        const text = String(toolArgs.text || '').trim();
        if (!text) return toolError(toolName, 'INVALID_ARGS', 'Was soll in die Chronik?');
        // Mit Kalender zur aktuellen Spielwelt-Zeit, sonst ohne Zeit.
        const kalender = leseKalender(getMeta(KALENDER_META_KEY));
        const minuten = kalender.enabled ? kalender.minuten : null;
        createChronicleEntry({ text, world_minutes: minuten });
        return `In der Chronik festgehalten${minuten != null ? ` (${chronikZeit(minuten)})` : ''}: ${text}`;
      }
      case 'create_character': {
        // Regelwerk: keine Fähigkeit über 100 — wie bei update_character_skill.
        const skills = Object.fromEntries(SKILL_CATEGORIES.map((kat) => [kat, Object.fromEntries(
          Object.entries(toolArgs.skills?.[kat] && typeof toolArgs.skills[kat] === 'object' ? toolArgs.skills[kat] : {})
            .map(([name, wert]) => [String(name).trim(), Math.max(0, Math.min(MAX_FAEHIGKEIT, Math.round(Number(wert) || 0)))])
            .filter(([name]) => name),
        )]));
        // Regelwerk: jeder Charakter hat 100 Lebenspunkte.
        const hp = npcLp(toolArgs.hp, START_LP) || START_LP;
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
        // Folgen nach Regelwerk (3.2) gleich mitnennen, wie der Kampf-Tracker.
        const grund = bewusstlosDurch(char.hp_current, newHp);
        const folge = newHp <= 0 && char.hp_current > 0 ? ' Regelwerk: bei 0 LP stirbt der Charakter.'
          : grund === 'schwer' ? ' Regelwerk: mehr als 60 LP auf einen Schlag verloren — bewusstlos, braucht medizinische Hilfe.'
            : grund === 'unter10' ? ' Regelwerk: unter 10 LP — bewusstlos, braucht medizinische Hilfe.' : '';
        return `${char.name}: LP ${char.hp_current} → ${newHp} (von max. ${char.hp_max}).${folge}`;
      }

      case 'update_character_skill': {
        const char = findCharacterByName(toolArgs.name);
        if (!char) return `Charakter "${toolArgs.name}" nicht gefunden.`;
        // Werte liegen nach Regelwerk zwischen 0 und 100. Vorher ging der
        // Wert ungeprüft durch — auch 150 oder "viel".
        const value = Number(toolArgs.value);
        if (!Number.isFinite(value)) {
          return toolError(toolName, 'INVALID_ARGS', `"value" muss eine Zahl sein, war: ${JSON.stringify(toolArgs.value)}`);
        }
        const wert = Math.max(0, Math.min(100, Math.round(value)));
        const skills = char.skills || { [SKILL_CATEGORIES[0]]: {}, [SKILL_CATEGORIES[1]]: {}, [SKILL_CATEGORIES[2]]: {} };
        // Skill in allen Kategorien suchen, ohne auf die Schreibweise zu
        // achten — sonst entstand aus "recherche" ein zweiter Skill neben
        // "Recherche". Unbekannte landen in Handeln.
        const gesucht = String(toolArgs.skill ?? '').trim().toLowerCase();
        let found = false;
        for (const cat of Object.keys(skills)) {
          const vorhanden = typeof skills[cat] === 'object' && skills[cat]
            ? Object.keys(skills[cat]).find((k) => k.trim().toLowerCase() === gesucht)
            : undefined;
          if (vorhanden !== undefined) {
            skills[cat][vorhanden] = wert;
            found = true;
            break;
          }
        }
        if (!found) {
          if (!skills[SKILL_CATEGORIES[2]]) skills[SKILL_CATEGORIES[2]] = {};
          skills[SKILL_CATEGORIES[2]][String(toolArgs.skill).trim()] = wert;
        }
        updateCharacter(char.id, { skills });
        return `${char.name}: Skill "${toolArgs.skill}" auf ${wert} gesetzt.`;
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
        const hp = npcLp(toolArgs.hp, 10) || 10;
        const id = createNpc({
          name: toolArgs.name,
          role: toolArgs.role || '',
          description: toolArgs.description || '',
          disposition: npcHaltung(toolArgs.disposition, NPC_DISPOSITION.NEUTRAL),
          category: npcKategorie(toolArgs.category, NPC_CATEGORY.STORY),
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
        if ('disposition' in patch) patch.disposition = npcHaltung(patch.disposition, npc.disposition);
        if ('category' in patch) patch.category = npcKategorie(patch.category, npc.category);
        if ('bekannt' in patch) patch.bekannt = alsSchalter(patch.bekannt);
        if ('hp_max' in patch) patch.hp_max = npcLp(patch.hp_max, npc.hp_max);
        if ('hp_current' in patch) patch.hp_current = Math.min(npcLp(patch.hp_current, npc.hp_current), patch.hp_max ?? npc.hp_max);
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

      // Die Schreibwerkzeuge laufen über dieselben Funktionen wie die
      // Oberfläche. Vorher schrieben einige per Roh-SQL am Changelog
      // vorbei — genau die Änderungen der KI liessen sich so nicht
      // rückgängig machen.
      case 'create_scene': {
        const id = createScene({
          title: toolArgs.title,
          description: toolArgs.description || '',
          act: toolArgs.act || 1,
          chapter: toolArgs.chapter || 1,
          sort_order: 0,
          status: SCENE_STATUS.PLANNED,
        });
        return `Szene "${toolArgs.title}" erstellt (ID: ${id}).`;
      }

      case 'update_scene_status': {
        const scene = findeNachName('story_scenes', 'title', toolArgs.title);
        if (!scene) return toolError(toolName, 'NOT_FOUND', `Szene "${toolArgs.title}" nicht gefunden.`);
        // Status gegen die bekannten Werte prüfen, sonst schreibt das LLM
        // einen Freitext-Status, den die Filter der UI nicht mehr finden.
        if (!SCENE_STATUSES.includes(toolArgs.status)) {
          return toolError(toolName, 'INVALID_ARGS', `Unbekannter Status "${toolArgs.status}". Erlaubt: ${SCENE_STATUSES.join(', ')}`);
        }
        updateScene(scene.id, { status: toolArgs.status });
        // Die Erinnerung der Spielleitung gehört genau in diesen Moment.
        const erinnerung = toolArgs.status === 'Aktiv' && scene.status !== 'Aktiv' && scene.reminder?.trim()
          ? ` Erinnerung der Spielleitung für diese Szene: ${scene.reminder.trim()}` : '';
        return `Status von Szene "${toolArgs.title}" auf "${toolArgs.status}" gesetzt.${erinnerung}`;
      }

      case 'add_plot_hook': {
        const id = createPlotHook({ description: toolArgs.description });
        return `Plot-Hook hinzugefügt (ID: ${id}): "${toolArgs.description}"`;
      }

      case 'resolve_plot_hook': {
        const hook = getDb().prepare(`SELECT * FROM plot_hooks WHERE lower(description) LIKE lower(?) AND resolved = 0 LIMIT 1`)
          .get(`%${toolArgs.description}%`);
        if (!hook) return `Kein offener Plot-Hook mit "${toolArgs.description}" gefunden.`;
        resolvePlotHook(hook.id);
        return `Plot-Hook aufgelöst: "${hook.description}"`;
      }

      case 'create_location': {
        const id = createLocation({
          name: toolArgs.name,
          description: toolArgs.description || '',
          atmosphere: toolArgs.atmosphere || '',
          type: toolArgs.type || 'Ort',
        });
        return `Ort "${toolArgs.name}" erstellt (ID: ${id}).`;
      }

      case 'create_session_log': {
        const sessions = getAllSessions();
        let nextNumber;
        // Als Zahl: ein "3" vom LLM landete sonst als Text in der Spalte, und
        // die nächste automatische Nummer übersah diese Sitzung.
        if (Number(toolArgs.session_number) > 0) {
          nextNumber = Math.round(Number(toolArgs.session_number));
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
        const npc = findNpcByName(toolArgs.npc_name);
        if (!npc) return `NPC "${toolArgs.npc_name}" nicht gefunden.`;
        const loc = findeNachName('locations', 'name', toolArgs.location_name, ['linked_npc_ids']);
        if (!loc) return `Ort "${toolArgs.location_name}" nicht gefunden.`;
        // Vom bisherigen Ort lösen: sonst hing der NSC nach einem Umzug an
        // beiden Orten (Liste des alten Ortes blieb unverändert).
        if (Number.isInteger(npc.location_id) && npc.location_id !== loc.id) {
          const alt = getDb().prepare('SELECT * FROM locations WHERE id = ?').get(npc.location_id);
          const altIds = alt ? parseJsonFields(alt, ['linked_npc_ids']).linked_npc_ids : null;
          if (Array.isArray(altIds) && altIds.includes(npc.id)) {
            updateLocation(alt.id, { linked_npc_ids: altIds.filter((id) => id !== npc.id) });
          }
        }
        // Ort am NPC setzen
        updateNpc(npc.id, { location_id: loc.id });
        // und den NPC in die Liste des Orts aufnehmen
        const linkedIds = Array.isArray(loc.linked_npc_ids) ? loc.linked_npc_ids : [];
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
        // Chronologisch für "Was bisher geschah" — sonst stünde die jüngste
        // Sitzung vorne und die KI erzählte rückwärts.
        const recentSessions = sessions.slice(0, maxSessions).reverse();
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
