import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
import Database from 'better-sqlite3';
import { swallowError } from './logger.js';

function getCampaignDir(campaignName) {
  return path.join(app.getPath('userData'), 'kampagnen', campaignName);
}

function getDbPath(campaignName) {
  return path.join(getCampaignDir(campaignName), 'kampagne.db');
}

// Whitelist-Pattern für Kampagnen- und Dateinamen.
// Erlaubt Buchstaben, Ziffern, Bindestrich, Unterstrich, Leerzeichen und
// lateinische Unicode-Buchstaben (für Umlaute/é/ñ/…). Kein '.', '/', '\\' etc.
const SAFE_NAME_PATTERN = /^[a-zA-Z0-9_\-\u00C0-\u024F ]+$/;

export function sanitizeName(raw, label = 'Name') {
  const candidate = String(raw || '')
    .trim()
    .replace(/[\\/]+/g, ' ')
    .replace(/\.\.+/g, ' ')
    .replace(/[^a-zA-Z0-9_\-\u00C0-\u024F ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!candidate) throw new Error(`Ungültiger ${label}.`);
  if (!SAFE_NAME_PATTERN.test(candidate)) {
    throw new Error(`Ungültiger ${label}.`);
  }
  return candidate;
}

// Stellt sicher, dass ein aufgelöster Pfad tatsächlich innerhalb des erwarteten
// Basisverzeichnisses liegt. Schutz vor Path-Traversal.
export function ensureWithin(base, target) {
  const baseResolved = path.resolve(base);
  const targetResolved = path.resolve(target);
  if (targetResolved !== baseResolved && !targetResolved.startsWith(baseResolved + path.sep)) {
    throw new Error('Pfad liegt außerhalb des erlaubten Verzeichnisses.');
  }
}

/**
 * Returns a list of existing campaign names (subdirectories under userData/kampagnen/).
 */
export async function listCampaigns() {
  const base = path.join(app.getPath('userData'), 'kampagnen');
  try {
    const entries = await fs.readdir(base, { withFileTypes: true });
    const names = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      // Defense in depth: Verzeichnisname muss zur Whitelist passen.
      if (!SAFE_NAME_PATTERN.test(entry.name)) continue;
      const dbPath = path.join(base, entry.name, 'kampagne.db');
      try {
        await fs.access(dbPath);
        names.push(entry.name);
      } catch (err) {
        swallowError(err, 'listCampaigns:skip-entry');
      }
    }
    return names;
  } catch (err) {
    swallowError(err, 'listCampaigns');
    return [];
  }
}

/**
 * Creates a new empty campaign directory.
 * Does NOT switch the active database — caller must call initDatabase(name).
 */
export async function createCampaign(name) {
  const safeName = sanitizeName(name, 'Kampagnenname');
  // Vorher öffnete "Neue Kampagne" mit einem vergebenen Namen still die
  // bestehende — man glaubte, in einer leeren zu arbeiten.
  if ((await listCampaigns()).includes(safeName)) {
    throw new Error(`Eine Kampagne „${safeName}“ existiert bereits.`);
  }
  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });
  return safeName;
}

/**
 * Exports the campaign DB file to destPath (a .db or .schirmwerk file).
 * @param {import('better-sqlite3').Database|null} [offeneDb] siehe kopiereDb
 */
export async function exportCampaign(campaignName, destPath, offeneDb = null) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const src = getDbPath(safeName);
  try {
    await fs.access(src);
  } catch {
    throw new Error(`Kampagnendatei nicht gefunden: ${src}`);
  }
  await kopiereDb(src, destPath, offeneDb);
  return destPath;
}

/**
 * Kopiert eine SQLite-Datei. Ist sie gerade offen, über die Backup-API
 * der Verbindung: unter WAL steht der jüngste Stand noch in der -wal-Datei,
 * ein blosses copyFile der .db liesse ihn zurück — die Sicherung wäre
 * bis zum letzten Checkpoint veraltet, beim Zurückspielen fehlten Daten.
 */
async function kopiereDb(src, dest, offeneDb) {
  if (offeneDb) await offeneDb.backup(dest);
  else await fs.copyFile(src, dest);
}

/**
 * Imports a campaign DB file from srcPath, saving it as campaignName.
 * Returns the campaign name used.
 */
/**
 * Wirft, wenn die Datei keine Schirmwerk-Kampagne ist. Nur lesend
 * geöffnet: an der Quelle wird nichts verändert.
 */
function pruefeKampagnenDatei(pfad) {
  pruefeDatei(pfad, ['characters', 'npcs'], 'Die Datei ist keine Schirmwerk-Kampagne.');
}

/** Wirft `meldung`, wenn `pfad` keine SQLite-Datei mit diesen Tabellen ist. */
function pruefeDatei(pfad, pflichtTabellen, meldung) {
  let db = null;
  try {
    db = new Database(pfad, { readonly: true, fileMustExist: true });
    const tabellen = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
    if (!pflichtTabellen.every((t) => tabellen.has(t))) throw new Error('fremde Datenbank');
  } catch {
    throw new Error(meldung);
  } finally {
    try { db?.close(); } catch { /* nie geöffnet */ }
  }
}

/**
 * Öffnet eine andere Kampagne nur lesend, um Inhalte daraus zu übernehmen.
 * Der Aufrufer schliesst sie wieder.
 */
export function oeffneKampagneLesend(name) {
  const pfad = getDbPath(sanitizeName(name, 'Kampagnenname'));
  pruefeKampagnenDatei(pfad);
  return new Database(pfad, { readonly: true, fileMustExist: true });
}

/** Grösse der Kampagnendatei samt WAL in Bytes. */
export async function kampagnenGroesse(name) {
  const pfad = getDbPath(sanitizeName(name, 'Kampagnenname'));
  let summe = 0;
  for (const datei of [pfad, `${pfad}-wal`]) {
    summe += await fs.stat(datei).then((s) => s.size, () => 0);
  }
  return summe;
}

export async function importCampaign(srcPath, campaignName) {
  // Der Dialog erlaubt "Alle Dateien": ohne Prüfung wurde alles kopiert
  // und geöffnet, und die App stand ohne brauchbare Datenbank da.
  pruefeKampagnenDatei(srcPath);
  // Nie über eine bestehende Kampagne kopieren — womöglich die gerade
  // offene. Stattdessen "Name 2", "Name 3", …
  const basis = sanitizeName(campaignName, 'Kampagnenname');
  const vorhanden = new Set(await listCampaigns());
  let safeName = basis;
  for (let i = 2; vorhanden.has(safeName); i++) safeName = `${basis} ${i}`;
  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });

  const dest = getDbPath(safeName);
  // Schutz vor Path-Traversal: dest muss unter userData/kampagnen liegen.
  ensureWithin(path.join(app.getPath('userData'), 'kampagnen'), dest);
  await fs.copyFile(srcPath, dest);
  return safeName;
}

/**
 * Deletes a campaign directory entirely.
 * Refuses to delete if the DB is currently open (caller must close it first).
 */
export async function deleteCampaign(campaignName) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const dir = getCampaignDir(safeName);
  // Schutz: gelöschtes Verzeichnis muss exakt dem erwarteten Pfad entsprechen.
  ensureWithin(path.join(app.getPath('userData'), 'kampagnen'), dir);
  await fs.rm(dir, { recursive: true, force: true });
  return safeName;
}

export function getBackupDir() {
  return path.join(app.getPath('userData'), 'backups');
}

/**
 * Kennzeichen im Dateinamen für Sicherungen, die vor einer Schema-
 * Migration angelegt wurden. Sie sind vom Aufräumen ausgenommen: eine
 * Migration ist unumkehrbar, ihre Sicherung darf nicht nach zehn
 * Auto-Backups verschwinden.
 */
export const MIGRATIONS_KENNUNG = 'vor-migration';

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Findet einen noch freien Backup-Dateinamen.
 *
 * timestamp() löst nur auf Sekunden auf. Zwei Sicherungen innerhalb
 * derselben Sekunde ergaben denselben Namen und fs.copyFile überschrieb
 * die ältere kommentarlos — beim Zurückspielen traf das die Sicherheits-
 * kopie und die zurückzuspielende Datei, sodass der alte Stand vernichtet
 * statt gerettet wurde.
 */
async function freierBackupPfad(backupDir, basis) {
  for (let i = 0; i < 100; i++) {
    const name = i === 0 ? `${basis}.db` : `${basis}-${i}.db`;
    const kandidat = path.join(backupDir, name);
    try {
      await fs.access(kandidat);
    } catch {
      return kandidat;
    }
  }
  throw new Error('Kein freier Backup-Dateiname gefunden.');
}

/**
 * Erstellt ein Backup einer Kampagnen-DB.
 * @param {string} campaignName
 * @param {import('better-sqlite3').Database|null} [offeneDb] die offene
 *   Verbindung, falls die Kampagne gerade geöffnet ist — siehe kopiereDb
 * @returns {Promise<string|null>} Pfad zum erstellten Backup oder null
 */
export async function createBackup(campaignName, offeneDb = null) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  return sichereDatei(getDbPath(safeName), safeName, offeneDb);
}

/**
 * Name, unter dem Sicherungen des Bestiariums abgelegt werden.
 *
 * Der Punkt ist Absicht: sanitizeName entfernt ihn aus Kampagnennamen,
 * eine Kampagne kann diesen Namen also nicht tragen. Ohne das könnte
 * eine Kampagne namens "bestiarium" ihre Sicherungen mit denen des
 * Bestiariums vermischen — und pruneBackups löschte wechselseitig.
 */
export const BESTIARY_BACKUP_NAME = 'bestiarium.global';

/**
 * Sichert das globale Bestiarium. Es liegt ausserhalb jeder Kampagne und
 * war deshalb von keinem Backup erfasst: die Kampagne wurde alle 30
 * Minuten gesichert, die über Jahre gewachsene Gegnersammlung nie.
 * @param {string} quellPfad Pfad zu bestiarium.db
 */
export async function createBestiaryBackup(quellPfad, offeneDb = null) {
  return sichereDatei(quellPfad, BESTIARY_BACKUP_NAME, offeneDb);
}

/** Gemeinsamer Kern: Datei in den Backup-Ordner kopieren. */
async function sichereDatei(src, basisName, offeneDb) {
  try {
    await fs.access(src);
  } catch (err) {
    swallowError(err, 'createBackup:no-db');
    return null;
  }
  const backupDir = getBackupDir();
  await fs.mkdir(backupDir, { recursive: true });
  const dest = await freierBackupPfad(backupDir, `${basisName}-${timestamp()}`);
  await kopiereDb(src, dest, offeneDb);
  return dest;
}

/**
 * Listet vorhandene Backups (neueste zuerst).
 * @param {string} [campaignName] Optional: nur Backups dieser Kampagne
 * @returns {Promise<Array<{name: string, path: string, mtime: number}>>}
 */
export async function listBackups(campaignName) {
  const backupDir = getBackupDir();
  try {
    const entries = await fs.readdir(backupDir, { withFileTypes: true });
    // Name, dann genau der Zeitstempel (siehe timestamp() und die Migrations-
    // Sicherung in _core.js). Vorher reichte der Präfix "Name-": die Liste
    // von "Hafen" enthielt auch die Sicherungen von "Hafen-2" — pruneBackups
    // löschte sie, und "Wiederherstellen" spielte fremde Daten ein.
    const pattern = campaignName
      ? new RegExp(`^${campaignName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-(?:${MIGRATIONS_KENNUNG}-)?\\d{4}-\\d{2}-\\d{2}T\\d{2}-\\d{2}-\\d{2}(?:-\\d+)?\\.db$`)
      : null;
    const files = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.db')) continue;
      if (pattern && !pattern.test(entry.name)) continue;
      const fullPath = path.join(backupDir, entry.name);
      const stat = await fs.stat(fullPath);
      files.push({ name: entry.name, path: fullPath, mtime: stat.mtimeMs });
    }
    files.sort((a, b) => b.mtime - a.mtime);
    return files;
  } catch (err) {
    swallowError(err, 'listBackups');
    return [];
  }
}

/**
 * Behält nur die letzten `keep` Backups pro Kampagne, löscht ältere.
 * @param {string} campaignName
 * @param {number} keep Anzahl
 */
export async function pruneBackups(campaignName, keep = 10) {
  const alle = await listBackups(campaignName);
  // Sicherungen vor einer Migration bleiben immer liegen und zählen auch
  // nicht gegen das Kontingent — sonst schöben zehn Auto-Backups genau
  // die Kopie weg, auf die man im Ernstfall zurückwill.
  const files = alle.filter((f) => !f.name.includes(MIGRATIONS_KENNUNG));
  if (files.length <= keep) return 0;
  const toDelete = files.slice(keep);
  for (const f of toDelete) {
    try { await fs.rm(f.path, { force: true }); } catch (err) { swallowError(err, 'pruneBackups'); }
  }
  return toDelete.length;
}

/**
 * Spielt ein Backup zurück in die Kampagnen-Datenbank.
 *
 * Die Datenbank MUSS vom Aufrufer vorher geschlossen worden sein — unter
 * WAL liegen sonst noch -wal/-shm neben der Datei und überschreiben die
 * zurückgespielten Daten beim nächsten Checkpoint wieder.
 *
 * Vor dem Überschreiben entsteht ein Sicherheitsbackup des aktuellen
 * Stands: eine Wiederherstellung ist sonst der einzige Vorgang in der
 * App, der Daten unwiederbringlich vernichtet.
 *
 * @param {string} campaignName
 * @param {string} backupPath Pfad aus listBackups()
 * @returns {Promise<{ok: true, safety: string|null}>}
 */
export async function restoreBackup(campaignName, backupPath) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');

  // Der Pfad kommt aus dem Renderer. Nur Dateien aus dem Backup-Ordner
  // zulassen, damit niemand eine beliebige Datei zur Kampagne macht.
  const backupDir = path.resolve(getBackupDir());
  const quelle = path.resolve(String(backupPath || ''));
  if (quelle !== path.join(backupDir, path.basename(quelle))) {
    throw new Error('Backup liegt ausserhalb des Backup-Ordners.');
  }
  await fs.access(quelle);
  // Vor dem Überschreiben: eine beschädigte Sicherung über die Kampagne zu
  // kopieren, liesse auch den Rettungsversuch danach an ihr scheitern.
  pruefeKampagnenDatei(quelle);

  const ziel = getDbPath(safeName);
  await fs.mkdir(path.dirname(ziel), { recursive: true });

  let safety = null;
  try {
    safety = await createBackup(safeName);
  } catch (err) {
    swallowError(err, 'restoreBackup:safety');
  }

  await fs.copyFile(quelle, ziel);
  // WAL-Reste der überschriebenen Datenbank entfernen.
  await fs.rm(`${ziel}-wal`, { force: true });
  await fs.rm(`${ziel}-shm`, { force: true });

  return { ok: true, safety };
}

/**
 * Spielt eine Bestiarium-Sicherung zurück. Wie bei einer Kampagne muss
 * die Datenbank vom Aufrufer geschlossen sein, und der aktuelle Stand
 * wird vorher gesichert.
 * @param {string} zielPfad Pfad zu bestiarium.db
 * @param {string} backupPath Pfad aus listBackups(BESTIARY_BACKUP_NAME)
 */
export async function restoreBestiaryBackup(zielPfad, backupPath) {
  const backupDir = path.resolve(getBackupDir());
  const quelle = path.resolve(String(backupPath || ''));
  if (quelle !== path.join(backupDir, path.basename(quelle))) {
    throw new Error('Backup liegt ausserhalb des Backup-Ordners.');
  }
  await fs.access(quelle);
  // Wie bei Kampagnen: eine kaputte oder fremde Datei (etwa eine
  // Kampagnen-Sicherung) machte das Bestiarium sonst dauerhaft unbrauchbar.
  pruefeDatei(quelle, ['enemy_templates'], 'Die Datei ist keine Bestiarium-Sicherung.');

  let safety = null;
  try {
    safety = await createBestiaryBackup(zielPfad);
  } catch (err) {
    swallowError(err, 'restoreBestiaryBackup:safety');
  }

  await fs.mkdir(path.dirname(zielPfad), { recursive: true });
  await fs.copyFile(quelle, zielPfad);
  await fs.rm(`${zielPfad}-wal`, { force: true });
  await fs.rm(`${zielPfad}-shm`, { force: true });
  return { ok: true, safety };
}
