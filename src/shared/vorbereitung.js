// Stoff für "Sitzung vorbereiten": was offen ist, was drängt, wer lange
// nicht vorkam. Die KI macht daraus Checkliste und Einstiege; die Fakten
// sammelt die App selbst, damit nichts davon geraten werden muss.

import { stagnierendeZiele, leseZiele, istErreicht } from './ziele.js';
import { zeitText } from './kalender.js';

const zeitwert = (s) => {
  const text = String(s ?? '');
  return Date.parse(text.includes('T') ? text : `${text.replace(' ', 'T')}Z`);
};

/**
 * Story-NSCs, die seit `ab` Sitzungen nicht angefasst wurden und in keiner
 * offenen Szene stehen.
 * ponytail: "angefasst" heisst updated_at — eine reine Vorbereitungs-
 * änderung zählt mit. Genauer ginge es über Szenen je Sitzung, die
 * Sitzungen verknüpfen ihre Szenen aber kaum.
 */
export function vergesseneNpcs(npcs, szenen, sessions, ab = 3) {
  const zeiten = (Array.isArray(sessions) ? sessions : []).map((s) => zeitwert(s.created_at)).filter(Number.isFinite).sort((a, b) => b - a);
  if (zeiten.length < ab) return [];
  const grenze = zeiten[ab - 1];
  const inSzene = new Set();
  for (const s of szenen || []) {
    if (s.status !== 'Geplant' && s.status !== 'Aktiv') continue;
    for (const id of Array.isArray(s.linked_npc_ids) ? s.linked_npc_ids : []) inSzene.add(Number(id));
  }
  return (npcs || []).filter((n) => (n.category ?? 'Story-NPC') === 'Story-NPC'
    && !(n.hp_max > 0 && n.hp_current <= 0)
    && !inSzene.has(n.id)
    && zeitwert(n.updated_at ?? n.created_at) < grenze);
}

/**
 * Fakten als Textzeilen für den KI-Auftrag.
 * @param {object} d sessions (neueste zuerst), quests, hooks, kalender, charaktere, npcs, szenen, befunde
 * @param {(key: string, params?: object) => string} t
 */
export function vorbereitungsFakten(d, t) {
  const zeilen = [];
  const letzte = d.sessions?.[0];
  if (letzte?.cliffhanger) zeilen.push(t('prepFactCliff', { text: letzte.cliffhanger }));
  const hooks = (d.hooks || []).filter((h) => !h.resolved).map((h) => h.description);
  if (hooks.length) zeilen.push(t('prepFactHooks', { liste: hooks.join('; ') }));
  const quests = (d.quests || []).filter((q) => q.status === 'Aktiv').map((q) => (
    d.kalender?.enabled && q.deadline_minutes != null ? `${q.title} (${t('prepFactDeadline', { zeit: zeitText(q.deadline_minutes, t) })})` : q.title));
  if (quests.length) zeilen.push(t('prepFactQuests', { liste: quests.join('; ') }));
  const vergessen = vergesseneNpcs(d.npcs, d.szenen, d.sessions).map((n) => n.name);
  if (vergessen.length) zeilen.push(t('prepFactNpcs', { liste: vergessen.join(', ') }));
  const offen = (d.charaktere || []).filter((c) => c.is_player_character !== 0)
    .flatMap((c) => leseZiele(c.ziele).filter((z) => !istErreicht(z)).map((z) => `${c.name}: ${z.text} (${z.erreicht}/${z.schritte})`));
  if (offen.length) zeilen.push(t('prepFactGoals', { liste: offen.join('; ') }));
  const stagnierend = stagnierendeZiele(d.charaktere, d.sessions).map((s) => `${s.name}: ${s.ziel.text}`);
  if (stagnierend.length) zeilen.push(t('prepFactStale', { liste: stagnierend.join('; ') }));
  if (d.befunde?.length) zeilen.push(t('prepFactIssues', { liste: d.befunde.map((b) => t(b.key, b.params)).join('; ') }));
  return zeilen;
}
