// @ts-check
import { describe, it, expect } from 'vitest';
import { computeInitiativeBonus, rollInitiative } from './combat.js';

describe('computeInitiativeBonus', () => {
  it('liefert 0 fuer unbekannten Teilnehmer', () => {
    expect(computeInitiativeBonus({ id: 99, isPlayer: true }, [], [])).toBe(0);
  });

  it('liefert 0 wenn der Charakter keine Skills hat', () => {
    const chars = [{ id: 1, skills: null }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(0);
  });

  it('nutzt expliziten Initiative-Skill (Wert / 10, gerundet)', () => {
    const chars = [{
      id: 1,
      skills: { Wissen: {}, Handeln: { Initiative: 70 } },
    }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(7);
  });

  it('rundet Initiative-Skill korrekt (55 / 10 = 6)', () => {
    const chars = [{
      id: 1,
      skills: { Handeln: { Initiative: 55 } },
    }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(6);
  });

  it('faellt auf hoechsten Handeln-Skill zurueck wenn kein Initiative-Skill', () => {
    const chars = [{
      id: 1,
      skills: { Handeln: { Schwerter: 80, Ausweichen: 60 } },
    }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(8);
  });

  it('sucht Initiative in allen Kategorien', () => {
    const chars = [{
      id: 1,
      skills: { Wissen: { Initiative: 30 }, Handeln: { Schwerter: 99 } },
    }];
    // Initiative: 30 -> 3, nicht 99 -> 10
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(3);
  });

  it('sucht NPC (nicht Charakter) bei isPlayer=false', () => {
    const chars = [{ id: 1, skills: { Handeln: { Schwerter: 99 } } }];
    const npcs = [{ id: 2, skills: { Handeln: { List: 50 } } }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, npcs)).toBe(10);
    expect(computeInitiativeBonus({ id: 2, isPlayer: false }, chars, npcs)).toBe(5);
  });

  it('liefert 0 wenn keine Handeln-Skills vorhanden', () => {
    const chars = [{ id: 1, skills: { Wissen: { Lesen: 50 } } }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(0);
  });
});

describe('rollInitiative', () => {
  it('berechnet base + bonus + total', () => {
    const result = rollInitiative({ id: 1, isPlayer: true }, [], [], () => 5);
    expect(result.base).toBe(5);
    expect(result.bonus).toBe(0);
    expect(result.total).toBe(5);
  });

  it('addiert Charakter-Bonus', () => {
    const chars = [{ id: 1, skills: { Handeln: { Initiative: 30 } } }];
    const result = rollInitiative({ id: 1, isPlayer: true }, chars, [], () => 4);
    expect(result.base).toBe(4);
    expect(result.bonus).toBe(3);
    expect(result.total).toBe(7);
  });

  it('verwendet Math.random ohne rollD10Fn', () => {
    const result = rollInitiative({ id: 1, isPlayer: true }, [], []);
    expect(result.base).toBeGreaterThanOrEqual(1);
    expect(result.base).toBeLessThanOrEqual(10);
  });
});
