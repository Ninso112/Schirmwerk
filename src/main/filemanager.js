import fs from 'node:fs/promises';
import path from 'node:path';
import { app } from 'electron';

function getCampaignDir(campaignName) {
  return path.join(app.getPath('userData'), 'kampagnen', campaignName);
}

function getDbPath(campaignName) {
  return path.join(getCampaignDir(campaignName), 'kampagne.db');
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
      const dbPath = path.join(base, entry.name, 'kampagne.db');
      try {
        await fs.access(dbPath);
        names.push(entry.name);
      } catch {
        // No DB file — skip
      }
    }
    return names;
  } catch {
    return [];
  }
}

/**
 * Creates a new empty campaign directory.
 * Does NOT switch the active database — caller must call initDatabase(name).
 */
export async function createCampaign(name) {
  const safeName = String(name).trim().replace(/[^a-zA-Z0-9_\-\u00C0-\u024F ]/g, '').trim();
  if (!safeName) throw new Error('Ungültiger Kampagnenname.');

  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });
  return safeName;
}

/**
 * Exports the campaign DB file to destPath (a .db or .schirmwerk file).
 */
export async function exportCampaign(campaignName, destPath) {
  const src = getDbPath(campaignName);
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
  const safeName = String(campaignName).trim().replace(/[^a-zA-Z0-9_\-\u00C0-\u024F ]/g, '').trim();
  if (!safeName) throw new Error('Ungültiger Kampagnenname.');

  const dir = getCampaignDir(safeName);
  await fs.mkdir(dir, { recursive: true });

  const dest = getDbPath(safeName);
  await fs.copyFile(srcPath, dest);
  return safeName;
}

/**
 * Deletes a campaign directory entirely.
 * Refuses to delete if the DB is currently open (caller must close it first).
 */
export async function deleteCampaign(campaignName) {
  if (!campaignName || campaignName === '') throw new Error('Kein Kampagnenname angegeben.');
  const dir = getCampaignDir(campaignName);
  await fs.rm(dir, { recursive: true, force: true });
}
