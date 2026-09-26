// Steigerung nach dem Abend: welche Skills hat jeder Charakter seit dem
// letzten Sitzungsprotokoll geprobt? Das Grundregelwerk kennt keine
// Steigerungsregel — die Punkte vergibt die Spielleitung nach Hausregel;
// hier wird nur aufbereitet und beim Übernehmen auf 100 gedeckelt (die
// Obergrenze aus der Charaktererschaffung).

import { findeSkillWert } from './dice.js';

export const MAX_SKILL = 100;

/**
 * @param {Array<{character_name: string, skill_name: string, outcome: string, timestamp: string}>} wuerfe
 * @param {Array<{id: number, name: string, skills: object}>} charaktere
 * @param {string|null} seit SQLite-Zeitstempel; nur jüngere Würfe zählen
 * @returns {Array<{id: number, name: string, skills: Array<{skill: string, wert: number|null, proben: number, erfolge: number, kritisch: number, patzer: number}>}>}
 */
export function steigerungsKandidaten(wuerfe, charaktere, seit = null) {
  const ergebnis = [];
  for (const c of charaktere || []) {
    const jeSkill = new Map();
    for (const w of wuerfe || []) {
      if (w.character_name !== c.name || !String(w.skill_name ?? '').trim()) continue;
      if (seit && String(w.timestamp) <= seit) continue;
      const schluessel = w.skill_name.trim().toLowerCase();
      const s = jeSkill.get(schluessel) ?? { skill: w.skill_name.trim(), proben: 0, erfolge: 0, kritisch: 0, patzer: 0 };
      const text = String(w.outcome ?? '');
      s.proben += 1;
      if (text.startsWith('Kritischer Erfolg')) { s.kritisch += 1; s.erfolge += 1; }
      else if (text.startsWith('Kritischer Misserfolg')) s.patzer += 1;
      // startsWith: ein Geistesblitz-Neuwurf steht als "Erfolg (Geistesblitz)" im
      // Protokoll und zählte sonst nicht als Erfolg.
      else if (text.startsWith('Erfolg')) s.erfolge += 1;
      jeSkill.set(schluessel, s);
    }
    if (jeSkill.size === 0) continue;
    ergebnis.push({
      id: c.id,
      name: c.name,
      skills: [...jeSkill.values()]
        .map((s) => ({ ...s, wert: findeSkillWert(c.skills, s.skill) }))
        .sort((a, b) => b.proben - a.proben || a.skill.localeCompare(b.skill)),
    });
  }
  return ergebnis;
}

/**
 * Erhöht einen Skill in seiner bisherigen Kategorie (Schreibweise bleibt),
 * gedeckelt auf MAX_SKILL. Unbekannte Skills bleiben unberührt.
 */
export function steigereSkill(skills, name, punkte) {
  const gesucht = String(name ?? '').trim().toLowerCase();
  const naechste = {};
  for (const [kategorie, werte] of Object.entries(skills || {})) {
    naechste[kategorie] = { ...werte };
    for (const [skill, wert] of Object.entries(werte || {})) {
      if (skill.trim().toLowerCase() === gesucht && Number.isFinite(Number(wert))) {
        naechste[kategorie][skill] = Math.min(MAX_SKILL, Math.max(0, Number(wert) + Number(punkte || 0)));
      }
    }
  }
  return naechste;
}
