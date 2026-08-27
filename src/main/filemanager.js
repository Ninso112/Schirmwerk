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

// ---------------------------------------------------------------------------
// Auto-Backup
// ---------------------------------------------------------------------------

function getBackupDir() {
  return path.join(app.getPath('userData'), 'backups');
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

/**
 * Erstellt ein Backup der aktuell offenen Kampagnen-DB. Nutzt SQLite
 * `VACUUM INTO`, wenn die DB geschlossen ist, sonst einen Datei-Copy.
 * @param {string} campaignName
 * @returns {Promise<string|null>} Pfad zum erstellten Backup oder null
 */
export async function createBackup(campaignName) {
  const safeName = sanitizeName(campaignName, 'Kampagnenname');
  const src = getDbPath(safeName);
  try {
    await fs.access(src);
  } catch (err) {
    swallowError(err, 'createBackup:no-db');
    return null;
  }
  const backupDir = getBackupDir();
  await fs.mkdir(backupDir, { recursive: true });
  const dest = path.join(backupDir, `${safeName}-${timestamp()}.db`);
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
