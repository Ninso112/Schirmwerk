// Zentrale Würfel- und HTBAH-Auswertelogik.
// Wird sowohl im Renderer (DiceTab, CombatTracker) als auch im
// Main-Prozess (Tool-Executor) verwendet.

// Obergrenzen gegen Formeln wie "9999999W6", die den Prozess sonst
// minutenlang blockieren würden. Die Formel kommt aus einem freien
// Eingabefeld und zusätzlich vom LLM (roll_dice).
export const MAX_DICE_COUNT = 1000;
export const MAX_DIE_SIDES = 1000;

/**
 * Würfelt einen einzelnen Würfel mit `sides` Seiten.
 * @param {number} sides
 * @returns {number} Ganzzahl in [1, sides]
 */
export function rollDie(sides) {
  if (!Number.isInteger(sides) || sides < 1) {
    throw new Error(`Ungültige Würfelgröße: ${sides}`);
  }
  if (sides > MAX_DIE_SIDES) {
    throw new Error(`Würfelgröße zu groß (max. ${MAX_DIE_SIDES}): ${sides}`);
  }
  return Math.floor(Math.random() * sides) + 1;
}

const TERM = String.raw`(?:\d*W\d+|\d+)`;
const FORMEL = new RegExp(`^[+-]?${TERM}(?:[+-]${TERM})*$`);

/**
 * Parst eine Würfelformel wie "3W6+5", "2W10-2", "W100", "2W6+W4+3-1"
 * und würfelt sie. 'D' und 'W' sind gleichwertig (D6 == W6).
 *
 * Vorher zählte nur der letzte Modifikator ("3W6+5-2" ergab -2), und
 * Unsinn ergab stillschweigend 0 — das KI-Werkzeug meldete dann "= 0".
 *
 * @param {string} formula
 * @returns {{formula: string, results: Array<{sides: number, roll: number}>, modifier: number, total: number}}
 * @throws {Error & {code?: 'UNGUELTIG'}} bei ungültiger Formel
 */
export function rollFormula(formula) {
  const clean = String(formula || '').replace(/\s/g, '').toUpperCase().replace(/D/g, 'W');
  if (!FORMEL.test(clean) || !clean.includes('W')) {
    const fehler = new Error(`Ungültige Würfelformel: "${formula}"`);
    fehler.code = 'UNGUELTIG';
    throw fehler;
  }

  const results = [];
  let modifier = 0;
  let rolledCount = 0;
  for (const [, vorzeichen, term] of clean.matchAll(new RegExp(`([+-]?)(${TERM})`, 'g'))) {
    if (!term.includes('W')) {
      modifier += Number(`${vorzeichen}${term}`);
      continue;
    }
    if (vorzeichen === '-') {
      throw new Error(`Abgezogene Würfel ("-${term}") werden nicht unterstützt.`);
    }
    const [anzahl, seiten] = term.split('W');
    const count = anzahl === '' ? 1 : Number(anzahl);
    rolledCount += count;
    if (rolledCount > MAX_DICE_COUNT) {
      throw new Error(`Zu viele Würfel in der Formel (max. ${MAX_DICE_COUNT}).`);
    }
    for (let i = 0; i < count; i++) results.push({ sides: Number(seiten), roll: rollDie(Number(seiten)) });
  }

  const total = results.reduce((summe, r) => summe + r.roll, modifier);
  return { formula, results, modifier, total };
}

/**
 * Prüft, ob ein W100-Wurf ein Pasch ist (11, 22, 33 … 99).
 * 100 zählt nach HTBAH nicht als Pasch.
 */
export function isPasch(roll) {
  return Number.isInteger(roll) && roll >= 11 && roll <= 99 && roll % 11 === 0;
}

/**
 * Strukturiertes Ergebnis einer HTBAH-Probe, geeignet für UI-Renderings.
 *
 * @param {number} roll
 * @param {number} skillValue
 */
export function evaluateW100Detailed(roll, skillValue) {
  const pasch = isPasch(roll);
  const success = roll <= skillValue;
  if (pasch && success) {
    return { kind: 'criticalSuccess', label: 'Kritischer Erfolg!', detail: `${roll} ≤ ${skillValue}` };
  }
  if (pasch && !success) {
    return { kind: 'criticalFailure', label: 'Kritischer Misserfolg!', detail: `${roll} > ${skillValue}` };
  }
  if (success) {
    return { kind: 'success', label: 'Erfolg!', detail: `${roll} ≤ ${skillValue}` };
  }
  return { kind: 'failure', label: 'Misserfolg!', detail: `${roll} > ${skillValue}` };
}

const LOG_TEXT = {
  criticalSuccess: 'Kritischer Erfolg (Goldzahl)',
  criticalFailure: 'Kritischer Misserfolg (Schwarzzahl)',
  success: 'Erfolg',
  failure: 'Misserfolg',
};

/**
 * Wertet einen W100-Wurf gegen einen Skill-Wert nach HTBAH aus — als Text
 * für Würfel-Log und KI-Werkzeug.
 * @returns {'Kritischer Erfolg (Goldzahl)' | 'Kritischer Misserfolg (Schwarzzahl)' | 'Erfolg' | 'Misserfolg'}
 */
export function evaluateW100(roll, skillValue) {
  return LOG_TEXT[evaluateW100Detailed(roll, skillValue).kind];
}

/**
 * Wert eines Skills, egal in welcher Kategorie und in welcher Schreibweise.
 * @returns {number|null} null, wenn der Charakter den Skill nicht hat
 */
export function findeSkillWert(skills, name) {
  const gesucht = String(name ?? '').trim().toLowerCase();
  if (!gesucht || !skills || typeof skills !== 'object') return null;
  for (const kategorie of Object.values(skills)) {
    if (!kategorie || typeof kategorie !== 'object') continue;
    for (const [skill, wert] of Object.entries(kategorie)) {
      const zahl = Number(wert);
      if (skill.trim().toLowerCase() === gesucht && Number.isFinite(zahl)) return zahl;
    }
  }
  return null;
}

/** Alle Skill-Namen der Gruppe, alphabetisch und ohne Doppel. */
export function alleSkillNamen(charaktere) {
  const namen = new Map();
  for (const c of charaktere || []) {
    for (const kategorie of Object.values(c?.skills || {})) {
      if (kategorie && typeof kategorie === 'object') {
        for (const skill of Object.keys(kategorie)) {
          const schluessel = skill.trim().toLowerCase();
          if (!namen.has(schluessel)) namen.set(schluessel, skill.trim());
        }
      }
    }
  }
  return [...namen.values()].sort((a, b) => a.localeCompare(b));
}

/**
 * Gruppenprobe: jeder Charakter würfelt W100 gegen seinen eigenen Wert.
 * Wer den Skill nicht hat, würfelt nicht (wurf und kind bleiben null).
 * @returns {Array<{id: number, name: string, wert: number|null, wurf: number|null, kind: string|null}>}
 */
export function gruppenprobe(charaktere, skill, wuerfeln = () => rollDie(100)) {
  return (charaktere || []).map((c) => {
    const wert = findeSkillWert(c.skills, skill);
    if (wert === null) return { id: c.id, name: c.name, wert: null, wurf: null, kind: null };
    const wurf = wuerfeln();
    return { id: c.id, name: c.name, wert, wurf, kind: evaluateW100Detailed(wurf, wert).kind };
  });
}
