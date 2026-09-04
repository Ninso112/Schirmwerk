// Globales Bestiarium: Gegner-Vorlagen, die über alle Kampagnen gelten.
//
// Eigene Datei neben config.json, NICHT in der Kampagnen-Datenbank. Genau
// daran krankte die alte enemy_templates-Tabelle: sie lag pro Kampagne,
// man hätte seine Standardgegner also für jedes Abenteuer neu angelegt.
//
// Eigene Verbindung, weil _core.js seine Instanz bei jedem Kampagnen-
// wechsel schliesst und neu öffnet — das Bestiarium bleibt davon
// unberührt.

import Database from 'better-sqlite3';
import path from 'node:path';
import { mkdirSync } from 'node:fs';
import { app } from 'electron';
import { TEMPLATE_DIFFICULTIES } from '../../shared/constants.js';

let bestiarium = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS enemy_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  setting TEXT NOT NULL DEFAULT 'Allgemein',
  species TEXT NOT NULL DEFAULT 'Unbekannt',
  combat_role TEXT NOT NULL DEFAULT 'Unbestimmt',
  environment TEXT NOT NULL DEFAULT 'Überall',
  occurrence TEXT NOT NULL DEFAULT 'Einzelgänger',
  tags TEXT NOT NULL DEFAULT '',
  description TEXT DEFAULT '',
  hp INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  attacks TEXT DEFAULT '[]',
  specials TEXT DEFAULT '',
  difficulty TEXT DEFAULT 'Mittel',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);

-- Porträts der Vorlagen. Wie in der Kampagnen-Datenbank eine eigene
-- Tabelle, damit die Bestiarium-Liste sie nicht mitschleppt.
CREATE TABLE IF NOT EXISTS portraits (
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  data_url TEXT NOT NULL,
  updated_at TEXT DEFAULT (datetime('now')),
  PRIMARY KEY (entity_type, entity_id)
);
`;

// Indizes getrennt vom Tabellen-Schema: sie greifen auf Spalten zu, die
// einer älteren Datei noch fehlen. Liefen sie im selben exec(), würde
// CREATE INDEX ON enemy_templates(combat_role) werfen, bevor die
// Nachrüstung unten die Spalte überhaupt anlegen kann.
const INDIZES = `
CREATE INDEX IF NOT EXISTS idx_templates_setting ON enemy_templates(setting);
CREATE INDEX IF NOT EXISTS idx_templates_species ON enemy_templates(species);
CREATE INDEX IF NOT EXISTS idx_templates_role ON enemy_templates(combat_role);
CREATE INDEX IF NOT EXISTS idx_templates_environment ON enemy_templates(environment);
`;

// Spalten, die nach der ersten Fassung dazugekommen sind. CREATE TABLE
// IF NOT EXISTS rührt eine bestehende Tabelle nicht an — ohne diese
// Nachrüstung liefe eine ältere bestiarium.db in "no such column".
const NACHGERUESTETE_SPALTEN = [
  ['combat_role', "TEXT NOT NULL DEFAULT 'Unbestimmt'"],
  ['environment', "TEXT NOT NULL DEFAULT 'Überall'"],
  ['occurrence', "TEXT NOT NULL DEFAULT 'Einzelgänger'"],
  ['tags', "TEXT NOT NULL DEFAULT ''"],
];

function spaltenNachruesten(db) {
  const vorhanden = new Set(db.prepare('PRAGMA table_info(enemy_templates)').all().map((s) => s.name));
  for (const [name, typ] of NACHGERUESTETE_SPALTEN) {
    if (!vorhanden.has(name)) db.exec(`ALTER TABLE enemy_templates ADD COLUMN ${name} ${typ}`);
  }
}

export function getBestiaryPath() {
  return path.join(app.getPath('userData'), 'bestiarium.db');
}

export function getBestiaryDb() {
  if (bestiarium) return bestiarium;
  const datei = getBestiaryPath();
  mkdirSync(path.dirname(datei), { recursive: true });
  bestiarium = new Database(datei);
  bestiarium.pragma('journal_mode = WAL');
  // Reihenfolge zählt: erst die Tabelle, dann fehlende Spalten, dann die
  // Indizes darauf.
  bestiarium.exec(SCHEMA);
  spaltenNachruesten(bestiarium);
  bestiarium.exec(INDIZES);
  return bestiarium;
}

export function closeBestiary() {
  if (bestiarium) {
    try { bestiarium.close(); } catch { /* bereits zu */ }
    bestiarium = null;
  }
}

const JSON_FELDER = ['skills', 'attacks'];

/**
 * Schlagworte als kommagetrennte Liste ablegen — mit Kommas an beiden
 * Enden. So findet ein LIKE '%,fliegt,%' genau das Schlagwort und nicht
 * jedes, das es als Teilwort enthält ("fliegt" vs. "entfliegt").
 */
export function normalisiereTags(roh) {
  const liste = Array.isArray(roh) ? roh : String(roh ?? '').split(',');
  const sauber = [...new Set(
    liste.map((t) => String(t).trim().toLowerCase()).filter(Boolean),
  )].sort();
  return sauber.length ? `,${sauber.join(',')},` : '';
}

/** Umkehrung: aus der Ablageform wieder eine lesbare Liste machen. */
export function tagsAlsListe(roh) {
  return String(roh ?? '').split(',').map((t) => t.trim()).filter(Boolean);
}

function ausDb(row) {
  if (!row) return null;
  const eintrag = { ...row };
  for (const feld of JSON_FELDER) {
    try { eintrag[feld] = JSON.parse(row[feld] ?? 'null') ?? (feld === 'attacks' ? [] : {}); }
    catch { eintrag[feld] = feld === 'attacks' ? [] : {}; }
  }
  return eintrag;
}

function inDb(daten) {
  const setting = String(daten.setting ?? '').trim() || 'Allgemein';
  const species = String(daten.species ?? '').trim() || 'Unbekannt';
  const combatRole = String(daten.combat_role ?? '').trim() || 'Unbestimmt';
  const environment = String(daten.environment ?? '').trim() || 'Überall';
  const occurrence = String(daten.occurrence ?? '').trim() || 'Einzelgänger';
  const difficulty = TEMPLATE_DIFFICULTIES.includes(daten.difficulty) ? daten.difficulty : 'Mittel';
  const hp = Number(daten.hp);
  return {
    name: String(daten.name ?? '').trim(),
    setting,
    species,
    combat_role: combatRole,
    environment,
    occurrence,
    tags: normalisiereTags(daten.tags),
    description: String(daten.description ?? ''),
    hp: Number.isFinite(hp) && hp > 0 ? Math.round(hp) : 10,
    skills: JSON.stringify(daten.skills ?? {}),
    attacks: JSON.stringify(daten.attacks ?? []),
    specials: String(daten.specials ?? ''),
    difficulty,
  };
}

/**
 * Vorlagen lesen, optional gefiltert.
 * @param {{setting?: string, species?: string, combatRole?: string,
 *   environment?: string, occurrence?: string, tag?: string,
 *   difficulty?: string, suche?: string}} [filter]
 */
export function listTemplates(filter = {}) {
  const db = getBestiaryDb();
  const bedingungen = [];
  const werte = [];

  // 'Alle' und Leerwerte bedeuten: nicht filtern.
  if (filter.setting && filter.setting !== 'Alle') {
    bedingungen.push('setting = ?');
    werte.push(filter.setting);
  }
  // Setting und Gattung sind unabhängig voneinander: ein Ork kann in
  // Fantasy wie in der Endzeit auftreten. Beide Filter greifen zugleich.
  if (filter.species && filter.species !== 'Alle') {
    bedingungen.push('species = ?');
    werte.push(filter.species);
  }
  for (const [feld, spalte] of [['combatRole', 'combat_role'], ['environment', 'environment'], ['occurrence', 'occurrence']]) {
    if (filter[feld] && filter[feld] !== 'Alle') {
      bedingungen.push(`${spalte} = ?`);
      werte.push(filter[feld]);
    }
  }
  if (filter.tag && filter.tag !== 'Alle') {
    // Umschlossen suchen, damit "fliegt" nicht auf "entfliegt" passt.
    bedingungen.push('tags LIKE ?');
    werte.push(`%,${String(filter.tag).trim().toLowerCase()},%`);
  }
  if (filter.difficulty && filter.difficulty !== 'Alle') {
    bedingungen.push('difficulty = ?');
    werte.push(filter.difficulty);
  }
  const suche = String(filter.suche ?? '').trim();
  if (suche) {
    // LIKE mit escaptem Muster: sonst wirken % und _ des Nutzers als
    // Platzhalter und "50%" fände plötzlich alles.
    bedingungen.push(
      '(name LIKE ? ESCAPE \'\\\' OR description LIKE ? ESCAPE \'\\\''
      + ' OR specials LIKE ? ESCAPE \'\\\' OR tags LIKE ? ESCAPE \'\\\')',
    );
    const muster = `%${suche.replace(/[\\%_]/g, (z) => `\\${z}`)}%`;
    werte.push(muster, muster, muster, muster);
  }

  const wo = bedingungen.length ? `WHERE ${bedingungen.join(' AND ')}` : '';
  // Nach Setting gruppiert, darin alphabetisch — so liest sich die Liste
  // wie ein Bestiarium und nicht wie ein Eingangsstapel.
  const rows = db.prepare(`SELECT * FROM enemy_templates ${wo} ORDER BY setting ASC, species ASC, name ASC`).all(...werte);
  return rows.map(ausDb);
}

/** Tatsächlich vergebene Settings — daraus baut die Oberfläche ihre Filterleiste. */
export function listSettings() {
  return getBestiaryDb()
    .prepare('SELECT setting, COUNT(*) AS anzahl FROM enemy_templates GROUP BY setting ORDER BY setting ASC')
    .all();
}

/**
 * Vergebene Werte einer einfachen Spalte, mit Anzahl. Aus diesen Listen
 * baut die Oberfläche ihre Filterleisten — nicht aus den Vorschlägen im
 * Code, damit eigene Werte von selbst auftauchen und Werte ohne einen
 * einzigen Eintrag gar nicht erst erscheinen.
 */
const FACETTEN_SPALTEN = new Set(['setting', 'species', 'combat_role', 'environment', 'occurrence']);

function facette(spalte) {
  if (!FACETTEN_SPALTEN.has(spalte)) throw new Error(`Keine Facetten-Spalte: ${spalte}`);
  return getBestiaryDb()
    .prepare(`SELECT ${spalte} AS wert, COUNT(*) AS anzahl FROM enemy_templates GROUP BY ${spalte} ORDER BY ${spalte} ASC`)
    .all();
}

/** Tatsächlich vergebene Gattungen — Gegenstück zu listSettings(). */
export function listSpecies() {
  return getBestiaryDb()
    .prepare('SELECT species, COUNT(*) AS anzahl FROM enemy_templates GROUP BY species ORDER BY species ASC')
    .all();
}

/**
 * Alle Facetten auf einmal. Schlagworte stehen als kommagetrennte Liste
 * in einer Spalte und müssen dafür aufgeschlüsselt werden — SQL kann das
 * nicht gruppieren.
 */
export function listFacets() {
  const db = getBestiaryDb();
  const zaehler = new Map();
  for (const { tags } of db.prepare('SELECT tags FROM enemy_templates').all()) {
    for (const tag of tagsAlsListe(tags)) {
      zaehler.set(tag, (zaehler.get(tag) ?? 0) + 1);
    }
  }
  return {
    settings: facette('setting'),
    species: facette('species'),
    combatRoles: facette('combat_role'),
    environments: facette('environment'),
    occurrences: facette('occurrence'),
    tags: [...zaehler.entries()]
      .map(([wert, anzahl]) => ({ wert, anzahl }))
      .sort((a, b) => a.wert.localeCompare(b.wert, 'de')),
  };
}

export function getTemplate(id) {
  return ausDb(getBestiaryDb().prepare('SELECT * FROM enemy_templates WHERE id = ?').get(id));
}

export function createTemplate(daten) {
  const werte = inDb(daten || {});
  if (!werte.name) throw new Error('Die Vorlage braucht einen Namen.');
  const info = getBestiaryDb()
    .prepare(
      `INSERT INTO enemy_templates
         (name, setting, species, combat_role, environment, occurrence, tags,
          description, hp, skills, attacks, specials, difficulty)
       VALUES
         (@name, @setting, @species, @combat_role, @environment, @occurrence, @tags,
          @description, @hp, @skills, @attacks, @specials, @difficulty)`,
    )
    .run(werte);
  return info.lastInsertRowid;
}

export function updateTemplate(id, daten) {
  const werte = inDb(daten || {});
  if (!werte.name) throw new Error('Die Vorlage braucht einen Namen.');
  getBestiaryDb()
    .prepare(
      `UPDATE enemy_templates SET
         name = @name, setting = @setting, species = @species,
         combat_role = @combat_role, environment = @environment,
         occurrence = @occurrence, tags = @tags, description = @description,
         hp = @hp, skills = @skills, attacks = @attacks, specials = @specials,
         difficulty = @difficulty, updated_at = datetime('now')
       WHERE id = @id`,
    )
    .run({ ...werte, id });
  return id;
}

export function deleteTemplate(id) {
  getBestiaryDb().prepare('DELETE FROM enemy_templates WHERE id = ?').run(id);
  return { ok: true };
}
