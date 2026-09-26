// @ts-check
import { describe, it, expect } from 'vitest';
import { computeInitiativeBonus, rollInitiative, laufeEffekteAb, ohneEffekt, gruppenName, verschiebeTeilnehmer, schiebeZugAuf, aendereLp } from './combat.js';

describe('computeInitiativeBonus (Regelwerk 4.1: W10 + Begabungswert Handeln)', () => {
  it('liefert 0 fuer unbekannten Teilnehmer', () => {
    expect(computeInitiativeBonus({ id: 99, isPlayer: true }, [], [])).toBe(0);
  });

  it('nimmt beim Charakter den Begabungswert Handeln', () => {
    // Beispiel aus dem Regelwerk: Howky hat Handeln 11.
    const chars = [{ id: 1, begabungen: { Handeln: 11, Wissen: 17 }, skills: { Handeln: { Schwerter: 80 } } }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(11);
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, [{ ...chars[0], begabungen: '{"Handeln":16}' }], [])).toBe(16);
  });

  it('rechnet bei älteren Charakteren den Begabungswert aus den Handeln-Fähigkeiten zurück', () => {
    // Howky: Fußball 40 + 7 = 47, Beweglichkeit 30 + 7 = 37 → Handeln 7.
    const chars = [{ id: 1, skills: { Handeln: { 'Fußball spielen': 47, Beweglichkeit: 37 }, Wissen: { Latein: 90 } } }];
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, chars, [])).toBe(7);
  });

  it('liefert 0 ohne Begabung und ohne Handeln-Fähigkeiten', () => {
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, [{ id: 1, skills: { Wissen: { Lesen: 50 } } }], [])).toBe(0);
    expect(computeInitiativeBonus({ id: 1, isPlayer: true }, [{ id: 1, skills: null }], [])).toBe(0);
  });

  it('nimmt beim NSC einen Handeln-Wert, sonst den besten Skill / 10', () => {
    // Goblins mit Handeln 9 (Beispiel im Regelwerk).
    const npcs = [{ id: 2, skills: { Handeln: 9, Beissen: 60 } }, { id: 3, skills: { Schleichen: 55, List: '30' } }];
    expect(computeInitiativeBonus({ id: 2, isPlayer: false }, [], npcs)).toBe(9);
    expect(computeInitiativeBonus({ id: 3, isPlayer: false }, [], npcs)).toBe(6);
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
    const chars = [{ id: 1, begabungen: { Handeln: 3 }, skills: {} }];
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

describe('laufeEffekteAb', () => {
  const figur = (extra) => ({ name: 'Alrik', statusEffects: ['Vergiftet:2', 'Blutend:1'], ...extra });

  it('zählt herunter und entfernt Abgelaufenes samt Stapel', () => {
    const start = [figur({ effektDauer: { Vergiftet: 1, Blutend: 3 } })];
    const { participants, beendet } = laufeEffekteAb(start);
    expect(participants[0].statusEffects).toEqual(['Blutend:1']);
    expect(participants[0].effektDauer).toEqual({ Blutend: 2 });
    expect(beendet).toEqual([{ name: 'Alrik', effekt: 'Vergiftet' }]);
  });

  it('lässt unbefristete Effekte und alte Spielstände ohne Dauer stehen', () => {
    const ohne = figur();
    const { participants, beendet } = laufeEffekteAb([ohne]);
    expect(participants[0]).toBe(ohne);
    expect(beendet).toEqual([]);
  });

  it('entfernt nur den genannten Effekt', () => {
    expect(ohneEffekt(['Vergiftet:2', 'Vergiftet X', 'Blutend'], 'Vergiftet')).toEqual(['Vergiftet X', 'Blutend']);
  });
});

describe('Gruppen und Reihenfolge', () => {
  const t = (name, id, isPlayer = false) => ({ id, isPlayer, name });
  const reihe = [t('Alrik', 1, true), t('Ork-Späher 1', 2), t('Ork-Späher 2', 3), t('Bela', 4, true)];

  it('erkennt Gruppen am nummerierten Namen', () => {
    expect(gruppenName(reihe[1])).toBe('Ork-Späher');
    expect(gruppenName(t('Wache #3', 9))).toBe('Wache');
    expect(gruppenName(t('Einzelgänger', 9))).toBe('Einzelgänger');
    expect(gruppenName(reihe[0])).toBeNull();
  });

  it('verschiebt und lässt den Aktiven am Zug', () => {
    // Ork-Späher 2 (Index 2) ist dran; Bela wird ganz nach vorn gezogen.
    const { participants, currentTurnIndex } = verschiebeTeilnehmer(reihe, 2, 'true-4', 'true-1');
    expect(participants.map((p) => p.name)).toEqual(['Bela', 'Alrik', 'Ork-Späher 1', 'Ork-Späher 2']);
    expect(participants[currentTurnIndex].name).toBe('Ork-Späher 2');
  });

  it('schiebt den Zug auf den Nächsten, aber nicht über das Rundenende', () => {
    const r = schiebeZugAuf(reihe, 1);
    expect(r.participants.map((p) => p.name)).toEqual(['Alrik', 'Ork-Späher 2', 'Ork-Späher 1', 'Bela']);
    expect(r.participants[r.currentTurnIndex].name).toBe('Ork-Späher 2');
    expect(schiebeZugAuf(reihe, 3)).toBeNull();
  });
});

describe('aendereLp (Regelwerk)', () => {
  const sc = { isPlayer: true, name: 'Ada', hp_current: 100, hp_max: 100, statusEffects: [] };
  it('mehr als 60 LP auf einmal → bewusstlos', () => {
    const { p, grund } = aendereLp(sc, -61);
    expect(grund).toBe('schwer');
    expect(p.statusEffects).toEqual(['Bewusstlos']);
  });
  it('genau 60 auf einmal ist noch kein Umfallen', () => {
    expect(aendereLp(sc, -60).grund).toBeNull();
  });
  it('unter 10 → bewusstlos, 0 → tot', () => {
    expect(aendereLp({ ...sc, hp_current: 15 }, -6).grund).toBe('unter10');
    expect(aendereLp({ ...sc, hp_current: 5 }, -9)).toMatchObject({ grund: 'tot', p: { hp_current: 0 } });
  });
  it('Gegner bekommen keinen automatischen Hinweis', () => {
    expect(aendereLp({ ...sc, isPlayer: false }, -80).grund).toBeNull();
  });
});
