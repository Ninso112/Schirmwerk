// Spielwelt-Kalender: Tag und Uhrzeit der Spielwelt plus Wetter. Opt-in
// je Kampagne (campaign_meta.worldCalendar). Gezählt wird in Minuten seit
// Tag 1, 00:00 — ohne Monate und Jahre, damit er zu jedem Setting passt.

export const KALENDER_META_KEY = 'worldCalendar';

const TAG = 24 * 60;
// Beginn des Tages für "nächster Morgen".
const MORGEN = 7 * 60;

/** Unlesbares oder Fehlendes wird zu "aus, Tag 1, 08:00". */
export function leseKalender(roh) {
  let d = null;
  try { d = typeof roh === 'string' && roh ? JSON.parse(roh) : null; } catch { d = null; }
  const minuten = Number.isInteger(d?.minuten) && d.minuten >= 0 ? d.minuten : 8 * 60;
  return { enabled: d?.enabled === true, minuten, wetter: typeof d?.wetter === 'string' ? d.wetter : '' };
}

export function schreibeKalender(k) {
  return JSON.stringify({ enabled: Boolean(k.enabled), minuten: k.minuten, wetter: k.wetter || '' });
}

export function vorstellen(k, minuten) {
  return { ...k, minuten: Math.max(0, k.minuten + minuten) };
}

/** Zum nächsten 07:00 — heute, falls es noch davor ist. */
export function naechsterMorgen(k) {
  const heute = k.minuten - (k.minuten % TAG);
  const ziel = k.minuten < heute + MORGEN ? heute + MORGEN : heute + TAG + MORGEN;
  return { ...k, minuten: ziel };
}

/** Setzt Tag und Uhrzeit aus Text wie "3 14:30" oder "Tag 3, 14:30"; null bei Unsinn. */
export function setzeZeit(k, text) {
  const m = String(text ?? '').match(/(\d+)\D+?(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const [tag, stunde, minute] = m.slice(1).map(Number);
  if (tag < 1 || stunde > 23 || minute > 59) return null;
  return { ...k, minuten: (tag - 1) * TAG + stunde * 60 + minute };
}

const TAGESZEITEN = [[5, 'kalNight'], [10, 'kalMorning'], [14, 'kalNoon'], [18, 'kalAfternoon'], [22, 'kalEvening'], [24, 'kalNight']];

/** Anzeigeteile: Tag, Uhrzeit und der Übersetzungsschlüssel der Tageszeit. */
export function zeitTeile(k) {
  const tag = Math.floor(k.minuten / TAG) + 1;
  const imTag = k.minuten % TAG;
  const stunde = Math.floor(imTag / 60);
  const uhrzeit = `${String(stunde).padStart(2, '0')}:${String(imTag % 60).padStart(2, '0')}`;
  const tageszeit = TAGESZEITEN.find(([bis]) => stunde < bis)[1];
  return { tag, uhrzeit, tageszeit };
}

/** Nur die Zeit, z.B. für Chronik-Einträge: "Tag 3, 14:30 (Nachmittag)". */
export function zeitText(minuten, t) {
  const { tag, uhrzeit, tageszeit } = zeitTeile({ minuten });
  return t('kalLine', { tag, uhrzeit, tageszeit: t(tageszeit) });
}

/** Eine Zeile wie "Tag 3, 14:30 (Nachmittag) · Regen". */
export function beschreibeZeit(k, t) {
  const { tag, uhrzeit, tageszeit } = zeitTeile(k);
  const zeit = t('kalLine', { tag, uhrzeit, tageszeit: t(tageszeit) });
  return k.wetter ? `${zeit} · ${k.wetter}` : zeit;
}

/**
 * Aktive Quests, deren Frist beim Vorstellen von `vorher` auf `nachher`
 * verstrichen ist — genau einmal, beim Überschreiten.
 */
export function verstricheneFristen(quests, vorher, nachher) {
  return (quests || []).filter((q) => q.status === 'Aktiv'
    && Number.isInteger(q.deadline_minutes)
    && q.deadline_minutes > vorher && q.deadline_minutes <= nachher);
}

/** Nächste noch offene Frist einer aktiven Quest, oder null. */
export function naechsteFrist(quests, jetzt) {
  return (quests || [])
    .filter((q) => q.status === 'Aktiv' && Number.isInteger(q.deadline_minutes) && q.deadline_minutes > jetzt)
    .sort((a, b) => a.deadline_minutes - b.deadline_minutes)[0] ?? null;
}
