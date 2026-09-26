import { describe, it, expect } from 'vitest';
import { rollDie, rollFormula, evaluateW100, evaluateW100Detailed, kritischeBereiche, probenWert, findeSkillWert, alleSkillNamen, gruppenprobe } from './dice.js';

describe('rollDie', () => {
  it('liefert Ganzzahlen im Bereich [1, sides]', () => {
    for (let i = 0; i < 100; i++) {
      const v = rollDie(6);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(1);
      expect(v).toBeLessThanOrEqual(6);
    }
  });

  it('wirft bei ungültigen Argumenten', () => {
    expect(() => rollDie(0)).toThrow();
    expect(() => rollDie(-1)).toThrow();
    expect(() => rollDie(1.5)).toThrow();
  });
});

describe('rollFormula', () => {
  it('parst einfache Würfelformeln', () => {
    const r = rollFormula('1W6');
    expect(r.results).toHaveLength(1);
    expect(r.results[0].sides).toBe(6);
    expect(r.modifier).toBe(0);
  });

  it('addiert mehrere Würfel', () => {
    const r = rollFormula('3W6');
    expect(r.results).toHaveLength(3);
    expect(r.results.every((d) => d.sides === 6)).toBe(true);
  });

  it('verarbeitet positive und negative Modifikatoren', () => {
    const r1 = rollFormula('2W6+5');
    const r2 = rollFormula('2W6-3');
    expect(r1.modifier).toBe(5);
    expect(r2.modifier).toBe(-3);
  });

  it('akzeptiert D und W gleichermaßen', () => {
    const a = rollFormula('2D10');
    const b = rollFormula('2W10');
    expect(a.results[0].sides).toBe(10);
    expect(b.results[0].sides).toBe(10);
  });

  it('berechnet das Total korrekt', () => {
    const r = rollFormula('1W6+2');
    const sumDice = r.results.reduce((s, d) => s + d.roll, 0);
    expect(r.total).toBe(sumDice + 2);
  });
});

describe('kritische Würfe nach Regelwerk (S. 20)', () => {
  it('kritischer Erfolg bis 10 % des Fähigkeitswerts', () => {
    expect(evaluateW100(1, 50)).toBe('Kritischer Erfolg');
    expect(evaluateW100(5, 50)).toBe('Kritischer Erfolg');
    expect(evaluateW100(6, 50)).toBe('Erfolg');
    // 10 % von 75 = 7,5 → kaufmännisch 8
    expect(evaluateW100(8, 75)).toBe('Kritischer Erfolg');
    expect(evaluateW100(9, 75)).toBe('Erfolg');
  });

  it('kritischer Misserfolg ab 90 + 10 % des Werts bis 100', () => {
    expect(evaluateW100(95, 50)).toBe('Kritischer Misserfolg');
    expect(evaluateW100(94, 50)).toBe('Misserfolg');
    expect(evaluateW100(100, 50)).toBe('Kritischer Misserfolg');
    // Selbst bei 100 in der Fähigkeit: eine 100 misslingt kritisch.
    expect(evaluateW100(100, 100)).toBe('Kritischer Misserfolg');
    expect(evaluateW100(99, 100)).toBe('Erfolg');
  });

  it('ein Pasch ist nichts Besonderes mehr', () => {
    expect(evaluateW100(22, 50)).toBe('Erfolg');
    expect(evaluateW100(88, 50)).toBe('Misserfolg');
  });

  it('Würfe auf Begabungen haben keinen kritischen Erfolgsbereich', () => {
    expect(evaluateW100(1, 17, { begabung: true })).toBe('Erfolg');
    expect(evaluateW100(92, 17, { begabung: true })).toBe('Kritischer Misserfolg');
    expect(kritischeBereiche(17, { begabung: true })).toEqual({ erfolgBis: 0, misserfolgAb: 92 });
  });

  it('behandelt Wurf = Wert als Erfolg', () => {
    expect(evaluateW100(50, 50)).toBe('Erfolg');
    expect(evaluateW100(51, 50)).toBe('Misserfolg');
  });

  it('liefert kind, label und detail', () => {
    const r = evaluateW100Detailed(3, 50);
    expect(r).toMatchObject({ kind: 'criticalSuccess', label: 'Kritischer Erfolg!' });
    expect(r.detail).toContain('3');
  });
});

describe('probenWert', () => {
  it('nimmt die Fähigkeit, sonst den Begabungswert', () => {
    const figur = { skills: { Handeln: { Klettern: 47 } }, begabungen: { Handeln: 7, Wissen: 17 } };
    expect(probenWert(figur, 'klettern')).toEqual({ wert: 47, begabung: false });
    expect(probenWert(figur, 'Wissen')).toEqual({ wert: 17, begabung: true });
    expect(probenWert(figur, 'Soziales')).toBeNull();
    expect(probenWert(figur, 'Latein')).toBeNull();
  });
});

describe('rollFormula – Schutzgrenzen', () => {
  it('lehnt absurd viele Würfel ab, statt zu blockieren', () => {
    expect(() => rollFormula('9999999W6')).toThrow(/Zu viele Würfel/);
  });

  it('zählt Würfel über mehrere Terme zusammen', () => {
    expect(() => rollFormula('600W6+600W6')).toThrow(/Zu viele Würfel/);
  });

  it('erlaubt normale Formeln weiterhin', () => {
    const r = rollFormula('3W6+5');
    expect(r.results).toHaveLength(3);
    expect(r.modifier).toBe(5);
  });

  it('lehnt zu große Würfel ab', () => {
    expect(() => rollFormula('1W99999')).toThrow(/Würfelgröße zu groß/);
  });
});

describe('rollFormula – Syntax', () => {
  it('zählt alle Modifikatoren, nicht nur den letzten', () => {
    // Vorher ergab "3W6+5-2" den Modifikator -2.
    expect(rollFormula('3W6+5-2').modifier).toBe(3);
  });

  it('würfelt mehrere Würfelgruppen', () => {
    const r = rollFormula('2W6+W4+1');
    expect(r.results.map((x) => x.sides)).toEqual([6, 6, 4]);
    expect(r.total).toBe(r.results.reduce((s, x) => s + x.roll, 0) + 1);
  });

  it('lehnt Unsinn ab, statt 0 zu liefern', () => {
    for (const f of ['abc', '', '2W6+abc', 'W', '5', '2W6++1']) {
      expect(() => rollFormula(f), f).toThrow(/Ungültige Würfelformel/);
    }
  });

  it('lehnt abgezogene Würfel ab, statt sie zu addieren', () => {
    expect(() => rollFormula('W20-W4')).toThrow(/nicht unterstützt/);
  });
});

describe('Gruppenprobe', () => {
  const gruppe = [
    { id: 1, name: 'Alrik', skills: { Handeln: { Wahrnehmung: 60 } } },
    { id: 2, name: 'Bela', skills: { Wissen: { ' wahrnehmung ': '40' } } },
    { id: 3, name: 'Cato', skills: { Handeln: { Klettern: 50 } } },
  ];

  it('findet den Skill in jeder Kategorie und Schreibweise', () => {
    expect(findeSkillWert(gruppe[1].skills, 'Wahrnehmung')).toBe(40);
    expect(findeSkillWert(gruppe[2].skills, 'Wahrnehmung')).toBeNull();
    expect(findeSkillWert(null, 'x')).toBeNull();
  });

  it('würfelt für jeden mit dem Skill gegen seinen eigenen Wert', () => {
    const wuerfe = [6, 94];
    const ergebnis = gruppenprobe(gruppe, 'wahrnehmung', () => wuerfe.shift());
    expect(ergebnis).toEqual([
      { id: 1, name: 'Alrik', wert: 60, wurf: 6, kind: 'criticalSuccess', begabung: false },
      { id: 2, name: 'Bela', wert: 40, wurf: 94, kind: 'criticalFailure', begabung: false },
      { id: 3, name: 'Cato', wert: null, wurf: null, kind: null, begabung: false },
    ]);
  });

  it('sammelt die Skill-Namen der Gruppe ohne Doppel', () => {
    expect(alleSkillNamen(gruppe)).toEqual(['Klettern', 'Wahrnehmung']);
  });
});
