// Prüft die Kampagne auf Widersprüche, die sich aus den Daten allein
// ablesen lassen: Tote in geplanten Szenen, Verweise auf Gelöschtes,
// abgelaufene Fristen. Erzählerische Widersprüche findet die KI
// (Knopf in der Vorbereitung) — das hier ist der sichere Teil.

const OFFEN = new Set(['Geplant', 'Aktiv']);

const idListe = (roh) => {
  let liste = roh;
  if (typeof roh === 'string') { try { liste = JSON.parse(roh); } catch { liste = []; } }
  return Array.isArray(liste) ? liste.map(Number).filter(Number.isFinite) : [];
};

/**
 * @returns {Array<{key: string, params: object}>} Übersetzungsschlüssel samt Werten
 */
export function pruefeKonsistenz({ szenen = [], npcs = [], orte = [], quests = [], hinweise = [], hooks = [], kalender = null } = {}) {
  const befunde = [];
  const melde = (key, params) => befunde.push({ key, params });
  const npcNach = new Map(npcs.map((n) => [n.id, n]));
  const ortIds = new Set(orte.map((o) => o.id));
  const szeneNach = new Map(szenen.map((s) => [s.id, s]));

  const aktiv = szenen.filter((s) => s.status === 'Aktiv');
  if (aktiv.length > 1) melde('konsMehrereAktiv', { namen: aktiv.map((s) => s.title).join(', ') });

  for (const s of szenen) {
    if (!OFFEN.has(s.status)) continue;
    for (const id of idListe(s.linked_npc_ids)) {
      const npc = npcNach.get(id);
      if (!npc) melde('konsNpcFehlt', { szene: s.title });
      else if (npc.hp_max > 0 && npc.hp_current <= 0) melde('konsTotInSzene', { npc: npc.name, szene: s.title });
    }
    if (s.linked_location_id != null && !ortIds.has(s.linked_location_id)) melde('konsOrtFehlt', { szene: s.title });
  }

  for (const n of npcs) {
    if (n.location_id != null && !ortIds.has(n.location_id)) melde('konsNpcOrtFehlt', { npc: n.name });
  }

  for (const h of hinweise) {
    const szene = h.linked_scene_id != null ? szeneNach.get(h.linked_scene_id) : null;
    if ((h.linked_scene_id != null && !szene) || (h.linked_location_id != null && !ortIds.has(h.linked_location_id))) {
      melde('konsHinweisVerwaist', { hinweis: h.title });
    } else if (h.revealed && szene?.status === 'Geplant') {
      melde('konsHinweisVorSzene', { hinweis: h.title, szene: szene.title });
    }
  }

  for (const h of hooks) {
    if (!h.resolved && idListe(h.linked_scene_ids).some((id) => !szeneNach.has(id))) melde('konsHookVerwaist', { hook: h.description });
  }

  if (kalender?.enabled) {
    for (const q of quests) {
      if (q.status === 'Aktiv' && q.deadline_minutes != null && q.deadline_minutes < kalender.minuten) melde('konsFristAbgelaufen', { quest: q.title });
    }
  }
  return befunde;
}
