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
  // portrait_path ist aus dem Schema entfernt worden. Der Eintrag bleibt
  // trotzdem: die Migration in _core.js laesst die Spalte stehen, wenn
  // ihre Sicherung nicht geschrieben werden konnte. In genau dem Fall
  // truege ein NSC das Feld noch — und es hat in einer Vorlage nichts
  // verloren.
  'disposition', 'faction', 'motivation', 'location_id', 'portrait_path', 'notes',
]);

/** Merkmale, die eine Vorlage über den reinen Gegner hinaus trägt. */
export const VORLAGEN_MERKMALE = Object.freeze([
  'setting', 'species', 'combat_role', 'environment', 'occurrence', 'tags', 'difficulty',
]);

function alsText(wert, standard = '') {
  return typeof wert === 'string' ? wert : standard;
}

/**
 * Schlagworte liegen in der Datenbank als ",fliegt,untot," vor — die
 * umschliessenden Kommas machen die Suche nach ganzen Worten möglich.
 * Für die Anzeige müssen sie wieder weg.
 */
function tagsAlsText(roh) {
  if (Array.isArray(roh)) return roh.join(', ');
  return String(roh ?? '').split(',').map((t) => t.trim()).filter(Boolean).join(', ');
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

  // Der NPC hat für die Vorlagen-Merkmale nur ein einziges freies
  // Textfeld. Die Kampfrolle passt inhaltlich auf 'role' — das ist im
  // Gegner-Tab genau die Kurzcharakterisierung unter dem Namen. Alles
  // Übrige würde dort zu einer unlesbaren Kette; es kommt in die Notizen,
  // damit nichts verloren geht.
  const rolle = alsText(vorlage.combat_role);
  const herkunft = [
    alsText(vorlage.species),
    alsText(vorlage.setting),
    alsText(vorlage.environment),
    alsText(vorlage.occurrence),
    tagsAlsText(vorlage.tags),
  ].filter((t) => t && t !== 'Unbestimmt').join(' · ');

  return {
    name: alsText(vorlage.name, 'Unbenannt'),
    role: rolle && rolle !== 'Unbestimmt' ? rolle : '',
    description: alsText(vorlage.description),
    category: NPC_CATEGORY.ENEMY,
    hp_current: hp,
    hp_max: hp,
    skills: alsObjekt(vorlage.skills, {}),
    attacks: alsObjekt(vorlage.attacks, []),
    specials: alsText(vorlage.specials),
    notes: herkunft ? `Bestiarium: ${herkunft}` : '',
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
    // Die Rolle des Gegners ist die beste Näherung an eine Kampfrolle;
    // stand dort nichts, bleibt es unbestimmt und lässt sich im
    // Bestiarium nachtragen.
    combat_role: alsText(overrides.combat_role, alsText(gegner.role) || 'Unbestimmt'),
    environment: alsText(overrides.environment, 'Überall'),
    occurrence: alsText(overrides.occurrence, 'Einzelgänger'),
    tags: overrides.tags ?? '',
    description: alsText(gegner.description),
    hp: Number.isFinite(hp) && hp > 0 ? Math.round(hp) : 10,
    skills: alsObjekt(gegner.skills, {}),
    attacks: alsObjekt(gegner.attacks, []),
    specials: alsText(gegner.specials),
    difficulty: 'Mittel',
    ...overrides,
  };
}

/**
 * Baut aus einer Auswahl von Vorlagen die Gegner eines Encounters.
 *
 * Mehrere Exemplare derselben Vorlage bekommen eine laufende Nummer —
 * fünf gleichnamige Handlanger sind im Kampf-Tracker sonst nicht
 * auseinanderzuhalten. Ein einzelnes Exemplar behält seinen Namen.
 *
 * @param {Array<{template: object, anzahl: number}>} auswahl
 * @param {Iterable<string>} [vergeben] Namen, die es schon gibt
 * @returns {object[]} Gegner-Datensätze für npcs:create
 */
export function buildEncounter(auswahl, vergeben = []) {
  // Namen, die es in der Kampagne schon gibt. Die KI findet NSCs über den
  // Namen — ein zweites "Ork 1" hätte update_npc den falschen treffen lassen.
  const belegt = new Set([...vergeben].map((n) => String(n ?? '').trim().toLowerCase()));
  const gegner = [];
  for (const eintrag of auswahl || []) {
    const vorlage = eintrag?.template;
    if (!vorlage) continue;
    const anzahl = Math.max(0, Math.min(50, Math.round(Number(eintrag.anzahl) || 0)));
    let nummer = anzahl > 1 ? 1 : 2;
    for (let i = 0; i < anzahl; i++) {
      const basis = templateToNpc(vorlage);
      let name = basis.name;
      if (anzahl > 1 || belegt.has(name.toLowerCase())) {
        while (belegt.has(`${basis.name} ${nummer}`.toLowerCase())) nummer++;
        name = `${basis.name} ${nummer++}`;
      }
      belegt.add(name.toLowerCase());
      gegner.push({ ...basis, name });
    }
  }
  return gegner;
}
