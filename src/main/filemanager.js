import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';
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
  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });
  return safeName;
}

/**
 * Exports the campaign DB file to destPath (a .db or .schirmwerk file).
 */
export async function exportCampaign(campaignName, destPath) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const src = getDbPath(safeName);
  try {
    await fs.access(src);
  } catch {
    throw new Error(`Kampagnendatei nicht gefunden: ${src}`);
  }
  await fs.copyFile(src, destPath);
  return destPath;
}

/**
 * Erzeugt ein Sync-Paket (ZIP-artig) mit DB + JSON-Metadaten.
 * Format: <name>.schirmwerk ist ein ZIP mit manifest.json + kampagne.db.
 * @param {string} campaignName
 * @returns {Promise<{path: string, size: number, campaign: string}>}
 */
export async function exportSyncPackage(campaignName) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const src = getDbPath(safeName);
  try {
    await fs.access(src);
  } catch {
    throw new Error(`Kampagnendatei nicht gefunden: ${src}`);
  }

  // Wir nutzen eine einfache JSON-Manifest statt ZIP, da better-sqlite3 +
  // fs das ohne externe Dependency ermöglicht. Format: <name>.schirm.json
  const baseDir = path.join(app.getPath('userData'), 'sync');
  await fs.mkdir(baseDir, { recursive: true });
  const dest = path.join(baseDir, `${safeName}-${Date.now()}.schirm.json`);

  // DB-Datei als base64 einbetten
  const dbBuffer = await fs.readFile(src);
  const dbBase64 = dbBuffer.toString('base64');

  // Statistik
  const stat = await fs.stat(src);
  const manifest = {
    format: 'schirmwerk-sync-v1',
    campaign: safeName,
    exportedAt: new Date().toISOString(),
    sizeBytes: stat.size,
    dbBase64,
  };

  await fs.writeFile(dest, JSON.stringify(manifest), 'utf8');
  return { path: dest, size: stat.size, campaign: safeName };
}

/**
 * Importiert ein Sync-Paket und stellt es als Kampagne wieder her.
 * @param {string} srcPath Pfad zur .schirm.json-Datei
 * @param {string} [newName] Optionaler neuer Kampagnenname
 * @returns {Promise<string>} Importierter Kampagnenname
 */
export async function importSyncPackage(srcPath, newName) {
  const raw = await fs.readFile(srcPath, 'utf8');
  const manifest = JSON.parse(raw);
  if (manifest.format !== 'schirmwerk-sync-v1') {
    throw new Error('Unbekanntes Sync-Paket-Format.');
  }
  if (typeof manifest.dbBase64 !== 'string') {
    throw new Error('Sync-Paket enthaelt keine DB-Daten.');
  }
  const safeName = sanitizeName(newName || manifest.campaign, 'Kampagnenname');
  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });
  const dest = getDbPath(safeName);
  const dbBuffer = Buffer.from(manifest.dbBase64, 'base64');
  await fs.writeFile(dest, dbBuffer);
  return safeName;
}

/**
 * Imports a campaign DB file from srcPath, saving it as campaignName.
 * Returns the campaign name used.
 */
export async function importCampaign(srcPath, campaignName) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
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

function getBackupDir() {
  return path.join(app.getPath('userData'), 'backups');
}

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
 * Erstellt ein Backup der aktuell offenen Kampagnen-DB. Nutzt SQLite
 * `VACUUM INTO`, wenn die DB geschlossen ist, sonst einen Datei-Copy.
 * @param {string} campaignName
 * @returns {Promise<string|null>} Pfad zum erstellten Backup oder null
 */
export async function createBackup(campaignName) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  return sichereDatei(getDbPath(safeName), safeName);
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
export async function createBestiaryBackup(quellPfad) {
  return sichereDatei(quellPfad, BESTIARY_BACKUP_NAME);
}

/** Gemeinsamer Kern: Datei in den Backup-Ordner kopieren. */
async function sichereDatei(src, basisName) {
  try {
    await fs.access(src);
  } catch (err) {
    swallowError(err, 'createBackup:no-db');
    return null;
  }
  const backupDir = getBackupDir();
  await fs.mkdir(backupDir, { recursive: true });
  const dest = await freierBackupPfad(backupDir, `${basisName}-${timestamp()}`);
  await fs.copyFile(src, dest);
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
    const pattern = campaignName
      ? new RegExp(`^${campaignName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}-`)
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
  const files = await listBackups(campaignName);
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
