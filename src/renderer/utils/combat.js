// Combat-Utilities: ausgelagert aus CombatTracker.jsx für
// einfachere Testbarkeit.

import { bewusstlosDurch, kaufmaennisch } from '../../shared/regelwerk.js';

/**
 * Initiative-Bonus nach Regelwerk (4.1): der Begabungswert Handeln —
 * "Jeder Spieler würfelt 1W10 und addiert seinen Begabungswert für Handeln."
 *
 * - Charakter: `begabungen.Handeln`. Ältere Charaktere ohne gespeicherte
 *   Begabung: aus den Handeln-Fähigkeiten zurückgerechnet. Jede enthält den
 *   Begabungswert B als Bonus, und B ist ein Zehntel der Punkte — also
 *   Summe = 10·B + n·B.
 * - NSC: ein Wert "Handeln" in den Skills; sonst, als Schätzung für die
 *   Spielleitung, der beste Skill / 10.
 *
 * Vorher galt ein eigener "Initiative"-Skill bzw. der beste Handeln-Skill
 * / 10 — beides steht nicht im Regelwerk.
 *
 * @param {{ id: number, isPlayer: boolean }} participant
 * @param {Array<{id: number, skills: any, begabungen?: any}>} characters
 * @param {Array<{id: number, skills: any}>} npcs
 * @returns {number}
 */
export function computeInitiativeBonus(participant, characters, npcs) {
  const source = participant.isPlayer
    ? characters.find((c) => c.id === participant.id)
    : npcs.find((n) => n.id === participant.id);
  if (!source) return 0;
  const zahlen = (o) => Object.values(o && typeof o === 'object' ? o : {}).map(Number).filter(Number.isFinite);

  if (participant.isPlayer) {
    const begabung = Number(alsObjekt(source.begabungen).Handeln);
    if (Number.isFinite(begabung) && begabung > 0) return begabung;
    const handeln = zahlen(alsObjekt(source.skills).Handeln);
    if (handeln.length === 0) return 0;
    return kaufmaennisch(handeln.reduce((a, b) => a + b, 0) / (10 + handeln.length));
  }

  const skills = alsObjekt(source.skills);
  const handeln = Number(skills.Handeln);
  if (Number.isFinite(handeln)) return handeln;
  const flach = zahlen(skills);
  return flach.length ? kaufmaennisch(Math.max(...flach) / 10) : 0;
}

function alsObjekt(roh) {
  if (typeof roh === 'string') { try { return JSON.parse(roh) ?? {}; } catch { return {}; } }
  return roh && typeof roh === 'object' ? roh : {};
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
