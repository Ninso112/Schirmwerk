// Abbildung zwischen Bestiarium-Vorlage und Kampagnen-Gegner.
//
// Bewusst hier und nicht im Renderer: die Zuordnung entscheidet, welche
// Felder eine Vorlage überhaupt trägt, und ist damit die Stelle, an der
// sich ein Fehler als stiller Datenverlust äussert.

import { NPC_CATEGORY } from './constants.js';

/**
 * Felder, die eine Vorlage NICHT trägt. Sie beschreiben die Rolle eines
 * Gegners in einer konkreten Kampagne — ein Bestiarium-Eintrag gilt aber
 * kampagnenübergreifend.
 */
export const NUR_KAMPAGNE = Object.freeze([
  'disposition', 'faction', 'motivation', 'location_id', 'portrait_path', 'notes',
]);

function alsText(wert, standard = '') {
  return typeof wert === 'string' ? wert : standard;
}

/** JSON-Felder liegen in der DB als Text, im Renderer als Objekt vor. */
function alsObjekt(wert, standard) {
  if (wert && typeof wert === 'object') return wert;
  if (typeof wert === 'string' && wert.trim()) {
    try { return JSON.parse(wert); } catch { return standard; }
  }
  return standard;
}

/**
 * Vorlage → neuer Gegner für die laufende Kampagne.
 * Die LP werden auf den Vorlagenwert gesetzt, aktuell wie maximal: ein
 * frisch eingesetzter Gegner startet unverwundet.
 */
export function templateToNpc(template, overrides = {}) {
  const vorlage = template || {};
  const hp = Number.isFinite(Number(vorlage.hp)) ? Math.max(0, Math.round(Number(vorlage.hp))) : 10;
  // Gattung und Setting haben im NPC keine eigenen Spalten. Statt sie zu
  // verlieren, landen sie in 'role' — dem Feld, das im Gegner-Tab genau
  // diese Kurzcharakterisierung anzeigt.
  const herkunft = [alsText(vorlage.species), alsText(vorlage.setting)].filter(Boolean).join(' · ');
  return {
    name: alsText(vorlage.name, 'Unbenannt'),
    role: herkunft,
    description: alsText(vorlage.description),
    category: NPC_CATEGORY.ENEMY,
    hp_current: hp,
    hp_max: hp,
    skills: alsObjekt(vorlage.skills, {}),
    attacks: alsObjekt(vorlage.attacks, []),
    specials: alsText(vorlage.specials),
    ...overrides,
  };
}

/**
 * Gegner → Vorlage fürs Bestiarium. Die kampagnenspezifischen Felder
 * fallen weg (siehe NUR_KAMPAGNE); als LP zählt das Maximum, nicht der
 * womöglich mitten im Kampf angeknackste aktuelle Wert.
 */
export function npcToTemplate(npc, overrides = {}) {
  const gegner = npc || {};
  const hp = Number(gegner.hp_max);
  return {
    name: alsText(gegner.name, 'Unbenannt'),
    setting: alsText(overrides.setting, 'Allgemein'),
    species: alsText(overrides.species, 'Unbekannt'),
    description: alsText(gegner.description),
    hp: Number.isFinite(hp) && hp > 0 ? Math.round(hp) : 10,
    skills: alsObjekt(gegner.skills, {}),
    attacks: alsObjekt(gegner.attacks, []),
    specials: alsText(gegner.specials),
    difficulty: 'Mittel',
    ...overrides,
  };
}
