// Zentrale Würfel- und HTBAH-Auswertelogik.
// Wird sowohl im Renderer (DiceTab, CombatTracker) als auch im
// Main-Prozess (Tool-Executor) verwendet.

/**
 * Würfelt einen einzelnen Würfel mit `sides` Seiten.
 * @param {number} sides
 * @returns {number} Ganzzahl in [1, sides]
 */
// Obergrenzen gegen Formeln wie "9999999W6", die den Prozess sonst
// minutenlang blockieren würden. Die Formel kommt aus einem freien
// Eingabefeld und zusätzlich vom LLM (roll_dice).
export const MAX_DICE_COUNT = 1000;
export const MAX_DIE_SIDES = 1000;

export function rollDie(sides) {
  if (!Number.isInteger(sides) || sides < 1) {
    throw new Error(`Ungültige Würfelgröße: ${sides}`);
  }
  if (sides > MAX_DIE_SIDES) {
    throw new Error(`Würfelgröße zu groß (max. ${MAX_DIE_SIDES}): ${sides}`);
  }
  return Math.floor(Math.random() * sides) + 1;
}

/**
 * Parst eine Würfelformel wie "3W6+5", "2W10-2", "W100" und würfelt sie.
 * Unterstützt sowohl 'D' als auch 'W' (D6 == W6).
 *
 * @param {string} formula
 * @returns {{formula: string, results: Array<{sides: number, roll: number}>, modifier: number, total: number}}
 */
export function rollFormula(formula) {
  const clean = String(formula || '').replace(/\s/g, '').toUpperCase().replace(/D/g, 'W');
  const results = [];
  let total = 0;

  const diceRegex = /(\d*)W(\d+)/g;
  let match;
  let rolledCount = 0;
  while ((match = diceRegex.exec(clean)) !== null) {
    const count = parseInt(match[1] || '1', 10);
    const sides = parseInt(match[2], 10);
    rolledCount += count;
    if (rolledCount > MAX_DICE_COUNT) {
      throw new Error(`Zu viele Würfel in der Formel (max. ${MAX_DICE_COUNT}).`);
    }
    for (let i = 0; i < count; i++) {
      const roll = rollDie(sides);
      results.push({ sides, roll });
      total += roll;
    }
  }

  const modMatch = clean.match(/[+-]\d+$/);
  const modifier = modMatch ? parseInt(modMatch[0], 10) : 0;
  total += modifier;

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
 * Wertet einen W100-Wurf gegen einen Skill-Wert nach HTBAH aus.
 *
 * @param {number} roll Gewürfelter W100-Wert (1–100)
 * @param {number} skillValue Skill-Wert (1–100)
 * @returns {'Kritischer Erfolg (Goldzahl)' | 'Kritischer Misserfolg (Schwarzzahl)' | 'Erfolg' | 'Misserfolg'}
 */
export function evaluateW100(roll, skillValue) {
  const pasch = isPasch(roll);
  const success = roll <= skillValue;
  if (pasch && success) return 'Kritischer Erfolg (Goldzahl)';
  if (pasch && !success) return 'Kritischer Misserfolg (Schwarzzahl)';
  if (success) return 'Erfolg';
  return 'Misserfolg';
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

/**
 * Würfelt eine einzelne HTBAH-Probe und liefert sowohl Wurf als auch Auswertung.
 */
export function rollSkillCheck(skillValue) {
  const roll = rollDie(100);
  return {
    roll,
    skillValue,
    ...evaluateW100Detailed(roll, skillValue),
  };
}
