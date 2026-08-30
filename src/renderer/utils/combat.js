// Combat-Utilities: ausgelagert aus CombatTracker.jsx fuer
// einfachere Testbarkeit.

/**
 * Berechnet den Initiative-Bonus fuer einen Teilnehmer basierend auf
 * dessen Charakter/NPC-Skills. Bevorzugt einen expliziten "Initiative"-
 * Skill (Wert / 10), sonst den hoechsten Handeln-Skill (Wert / 10).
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
 * Berechnet die Initiative fuer einen Teilnehmer: W10 + Bonus.
 * @returns {{ base: number, bonus: number, total: number }}
 */
export function rollInitiative(participant, characters, npcs, rollD10Fn) {
  const base = rollD10Fn ? rollD10Fn() : Math.floor(Math.random() * 10) + 1;
  const bonus = computeInitiativeBonus(participant, characters, npcs);
  return { base, bonus, total: base + bonus };
}
