// Combat-Utilities: ausgelagert aus CombatTracker.jsx für
// einfachere Testbarkeit.

import { bewusstlosDurch } from '../../shared/regelwerk.js';

/**
 * Berechnet den Initiative-Bonus für einen Teilnehmer basierend auf
 * dessen Charakter/NPC-Skills. Bevorzugt einen expliziten "Initiative"-
 * Skill (Wert / 10), sonst den höchsten Handeln-Skill (Wert / 10).
 *
 * @param {{ id: number, isPlayer: boolean }} participant
 * @param {Array<{id: number, skills: any}>} characters
 * @param {Array<{id: number, skills: any}>} npcs
 * @returns {number} Bonus (typischerweise 0-10)
 */
export function computeInitiativeBonus(participant, characters, npcs) {
  const source = participant.isPlayer
    ? characters.find((c) => c.id === participant.id)
    : npcs.find((n) => n.id === participant.id);
  if (!source || !source.skills) return 0;
  const skills = source.skills;

  // 1) Direkter "Initiative"-Skill
  for (const cat of Object.values(skills)) {
    if (cat && typeof cat === 'object' && 'Initiative' in cat) {
      return Math.round(Number(cat.Initiative) / 10);
    }
  }

  // NSCs speichern Skills flach ({ Schleichen: 50 }), Charaktere nach
  // Kategorien. Vorher zählte bei NSCs deshalb nie ein Skill.
  const flach = Object.values(skills).map(Number).filter(Number.isFinite);
  if (flach.length > 0) {
    const initiative = Number(skills.Initiative);
    return Math.round((Number.isFinite(initiative) ? initiative : Math.max(...flach)) / 10);
  }

  // 2) Hoechster Wert in Handeln
  const handeln = skills.Handeln || skills['Handeln'];
  if (handeln && typeof handeln === 'object') {
    let max = 0;
    for (const v of Object.values(handeln)) {
      const n = Number(v);
      if (Number.isFinite(n) && n > max) max = n;
    }
    if (max > 0) return Math.round(max / 10);
  }
  return 0;
}

/**
 * Berechnet die Initiative für einen Teilnehmer: W10 + Bonus.
 * @returns {{ base: number, bonus: number, total: number }}
 */
export function rollInitiative(participant, characters, npcs, rollD10Fn) {
  const base = rollD10Fn ? rollD10Fn() : Math.floor(Math.random() * 10) + 1;
  const bonus = computeInitiativeBonus(participant, characters, npcs);
  return { base, bonus, total: base + bonus };
}

/** Entfernt einen Effekt samt Stapel ("Vergiftet" oder "Vergiftet:2"). */
export function ohneEffekt(statusEffects, effekt) {
  return (statusEffects || []).filter((e) => e !== effekt && !e.startsWith(`${effekt}:`));
}

/**
 * Rundenwechsel: zählt die Restdauer aller befristeten Effekte herunter
 * und entfernt die abgelaufenen. Ein Effekt mit Dauer 2 hält also den
 * Rest der laufenden und die ganze nächste Runde. Effekte ohne Eintrag in
 * `effektDauer` gelten unbefristet.
 *
 * @returns {{participants: object[], beendet: Array<{name: string, effekt: string}>}}
 */
export function laufeEffekteAb(participants) {
  const beendet = [];
  const naechste = participants.map((p) => {
    const dauer = p.effektDauer || {};
    if (Object.keys(dauer).length === 0) return p;
    const rest = {};
    let effekte = p.statusEffects;
    for (const [effekt, runden] of Object.entries(dauer)) {
      if (runden > 1) {
        rest[effekt] = runden - 1;
      } else {
        effekte = ohneEffekt(effekte, effekt);
        beendet.push({ name: p.name, effekt });
      }
    }
    return { ...p, statusEffects: effekte, effektDauer: rest };
  });
  return { participants: naechste, beendet };
}

const schluessel = (p) => `${p.isPlayer}-${p.id}`;

/**
 * Gruppe gleicher Gegner: "Ork-Späher 3" gehört zu "Ork-Späher" (so
 * nummeriert der Encounter-Baukasten). Spielerfiguren sind nie Gruppe.
 */
export function gruppenName(teilnehmer) {
  if (teilnehmer.isPlayer) return null;
  return String(teilnehmer.name ?? '').replace(/\s+#?\d+$/, '').trim() || null;
}

/**
 * Verschiebt einen Teilnehmer vor einen anderen (Ziehen in der Liste).
 * Wer gerade am Zug ist, bleibt am Zug — sein Index wird nachgeführt.
 * @returns {{participants: object[], currentTurnIndex: number}}
 */
export function verschiebeTeilnehmer(participants, currentTurnIndex, vonKey, vorKey) {
  const von = participants.findIndex((p) => schluessel(p) === vonKey);
  const vor = participants.findIndex((p) => schluessel(p) === vorKey);
  if (von < 0 || vor < 0 || von === vor) return { participants, currentTurnIndex };
  const amZug = participants[currentTurnIndex];
  const naechste = [...participants];
  const [bewegt] = naechste.splice(von, 1);
  naechste.splice(naechste.findIndex((p) => schluessel(p) === vorKey), 0, bewegt);
  return { participants: naechste, currentTurnIndex: Math.max(0, naechste.indexOf(amZug)) };
}

/**
 * Zug aufschieben: der Aktive tauscht mit dem Nächsten, der damit sofort
 * dran ist. Der Letzte der Runde kann nicht mehr aufschieben.
 * @returns {{participants: object[], currentTurnIndex: number}|null}
 */
export function schiebeZugAuf(participants, currentTurnIndex) {
  if (currentTurnIndex < 0 || currentTurnIndex >= participants.length - 1) return null;
  const naechste = [...participants];
  [naechste[currentTurnIndex], naechste[currentTurnIndex + 1]] = [naechste[currentTurnIndex + 1], naechste[currentTurnIndex]];
  return { participants: naechste, currentTurnIndex };
}

/**
 * LP-Änderung nach Regelwerk. Spielercharaktere werden bewusstlos, wenn sie
 * mehr als 60 LP auf einmal verlieren oder unter 10 LP fallen, und sterben
 * bei 0 — der Tracker setzt dann "Bewusstlos" und meldet den Grund.
 * Gegner haben oft andere LP-Maxima; für sie gilt das nicht automatisch.
 *
 * @returns {{p: object, grund: 'schwer'|'unter10'|'tot'|null}}
 */
export function aendereLp(p, delta) {
  const hp = Math.max(0, Math.min(p.hp_max, p.hp_current + delta));
  const neu = { ...p, hp_current: hp };
  if (!p.isPlayer) return { p: neu, grund: null };
  if (hp <= 0 && p.hp_current > 0) return { p: neu, grund: 'tot' };
  const grund = bewusstlosDurch(p.hp_current, hp);
  if (grund) neu.statusEffects = [...ohneEffekt(p.statusEffects, 'Bewusstlos'), 'Bewusstlos'];
  return { p: neu, grund };
}
