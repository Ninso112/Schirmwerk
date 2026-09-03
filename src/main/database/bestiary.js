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
  description TEXT DEFAULT '',
  hp INTEGER DEFAULT 10,
  skills TEXT DEFAULT '{}',
  attacks TEXT DEFAULT '[]',
  specials TEXT DEFAULT '',
  difficulty TEXT DEFAULT 'Mittel',
  created_at TEXT DEFAULT (datetime('now')),
  updated_at TEXT DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_templates_setting ON enemy_templates(setting);
CREATE INDEX IF NOT EXISTS idx_templates_species ON enemy_templates(species);
`;

export function getBestiaryPath() {
  return path.join(app.getPath('userData'), 'bestiarium.db');
}

export function getBestiaryDb() {
  if (bestiarium) return bestiarium;
  const datei = getBestiaryPath();
  mkdirSync(path.dirname(datei), { recursive: true });
  bestiarium = new Database(datei);
  bestiarium.pragma('journal_mode = WAL');
  bestiarium.exec(SCHEMA);
  return bestiarium;
}

export function closeBestiary() {
  if (bestiarium) {
    try { bestiarium.close(); } catch { /* bereits zu */ }
    bestiarium = null;
  }
}

const JSON_FELDER = ['skills', 'attacks'];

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
  const difficulty = TEMPLATE_DIFFICULTIES.includes(daten.difficulty) ? daten.difficulty : 'Mittel';
  const hp = Number(daten.hp);
  return {
    name: String(daten.name ?? '').trim(),
    setting,
    species,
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
 * @param {{setting?: string, species?: string, difficulty?: string, suche?: string}} [filter]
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
  if (filter.difficulty && filter.difficulty !== 'Alle') {
    bedingungen.push('difficulty = ?');
    werte.push(filter.difficulty);
  }
  const suche = String(filter.suche ?? '').trim();
  if (suche) {
    // LIKE mit escaptem Muster: sonst wirken % und _ des Nutzers als
    // Platzhalter und "50%" fände plötzlich alles.
    bedingungen.push('(name LIKE ? ESCAPE \'\\\' OR description LIKE ? ESCAPE \'\\\' OR specials LIKE ? ESCAPE \'\\\')');
    const muster = `%${suche.replace(/[\\%_]/g, (z) => `\\${z}`)}%`;
    werte.push(muster, muster, muster);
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

/** Tatsächlich vergebene Gattungen — Gegenstück zu listSettings(). */
export function listSpecies() {
  return getBestiaryDb()
    .prepare('SELECT species, COUNT(*) AS anzahl FROM enemy_templates GROUP BY species ORDER BY species ASC')
    .all();
}

export function getTemplate(id) {
  return ausDb(getBestiaryDb().prepare('SELECT * FROM enemy_templates WHERE id = ?').get(id));
}

export function createTemplate(daten) {
  const werte = inDb(daten || {});
  if (!werte.name) throw new Error('Die Vorlage braucht einen Namen.');
  const info = getBestiaryDb()
    .prepare(
      `INSERT INTO enemy_templates (name, setting, species, description, hp, skills, attacks, specials, difficulty)
       VALUES (@name, @setting, @species, @description, @hp, @skills, @attacks, @specials, @difficulty)`,
    )
    .run(werte);
  return info.lastInsertRowid;
}

export function updateTemplate(id, daten) {
  const werte = inDb(daten || {});
  if (!werte.name) throw new Error('Die Vorlage braucht einen Namen.');
  getBestiaryDb()
    .prepare(
      `UPDATE enemy_templates SET name = @name, setting = @setting, species = @species, description = @description,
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
