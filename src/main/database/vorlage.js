// Spielt eine Kampagnen-Vorlage (shared/kampagnenVorlagen.js) in die
// gerade geöffnete, frische Kampagne ein.

import { createRandomTable } from './randomTables.js';
import { setMeta } from './meta.js';
import { VORLAGEN } from '../../shared/kampagnenVorlagen.js';
import { ITEM_FILTER_META_KEY, schreibeItemFilter } from '../../shared/tags.js';
import { KALENDER_META_KEY, leseKalender, schreibeKalender } from '../../shared/kalender.js';

/** @returns {boolean} ob es die Vorlage gab */
export function spieleVorlageEin(name) {
  if (!Object.hasOwn(VORLAGEN, name)) return false;
  const v = VORLAGEN[name];
  for (const tabelle of v.tabellen) createRandomTable(tabelle);
  setMeta(ITEM_FILTER_META_KEY, schreibeItemFilter({ ausgeschlossen: v.ausgeschlossen }));
  if (v.kalender) setMeta(KALENDER_META_KEY, schreibeKalender({ ...leseKalender(null), enabled: true }));
  return true;
}
