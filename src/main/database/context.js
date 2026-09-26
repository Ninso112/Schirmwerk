import { getDb, parseJsonFields, getActiveCampaign } from './_core.js';
import { SCENE_STATUS } from '../../shared/constants.js';
import { KALENDER_META_KEY, leseKalender } from '../../shared/kalender.js';
import { getMeta } from './meta.js';
import { SICHERHEIT_META_KEY, leseSicherheit } from '../../shared/sicherheit.js';
import { ITEM_FILTER_META_KEY, leseItemFilter } from '../../shared/tags.js';

export function buildContext() {
  const database = getDb();

  const characters = database
    .prepare(`SELECT id, name, profession, hp_current, hp_max, skills, ziele FROM characters`)
    .all()
    .map((row) => parseJsonFields(row, ['skills']));

  const npcs = database
    .prepare(`SELECT id, name, role, category, disposition, faction, hp_current, hp_max, bekannt FROM npcs`)
    .all();

  const currentScene = database
    .prepare(`SELECT * FROM story_scenes WHERE status = ? ORDER BY sort_order ASC LIMIT 1`)
    .get(SCENE_STATUS.ACTIVE) || null;

  let location = null;
  if (currentScene && currentScene.linked_location_id) {
    location = database
      .prepare(`SELECT id, name, description, atmosphere FROM locations WHERE id = ?`)
      .get(currentScene.linked_location_id) || null;
  }

  const lastSession = database
    .prepare(`SELECT id, session_number, date, summary, cliffhanger FROM sessions ORDER BY created_at DESC LIMIT 1`)
    .get() || null;

  return {
    characters,
    npcs,
    currentScene,
    location,
    lastSession,
    kalender: leseKalender(getMeta(KALENDER_META_KEY)),
    fristen: database
      .prepare(`SELECT title, deadline_minutes FROM quests WHERE status = 'Aktiv' AND deadline_minutes IS NOT NULL ORDER BY deadline_minutes`)
      .all(),
    factions: database.prepare('SELECT name, alignment, reputation FROM factions ORDER BY sort_order, name').all(),
    sicherheit: leseSicherheit(getMeta(SICHERHEIT_META_KEY)),
    itemFilter: leseItemFilter(getMeta(ITEM_FILTER_META_KEY)),
    activeCampaign: getActiveCampaign(),
  };
}
