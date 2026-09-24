import { describe, it, expect } from 'vitest';
import { rollDie, rollFormula, isPasch, evaluateW100, evaluateW100Detailed, findeSkillWert, alleSkillNamen, gruppenprobe } from './dice.js';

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

describe('isPasch', () => {
  it('erkennt gültige Pasch-Werte (11, 22, 33, ..., 99)', () => {
    [11, 22, 33, 44, 55, 66, 77, 88, 99].forEach((n) => {
      expect(isPasch(n)).toBe(true);
    });
  });

  it('lehnt Nicht-Pasch-Werte ab', () => {
    [1, 5, 10, 12, 21, 50, 100, 0, -11].forEach((n) => {
      expect(isPasch(n)).toBe(false);
    });
  });

  it('schließt 100 aus (HTBAH-Konvention)', () => {
    expect(isPasch(100)).toBe(false);
  });
});

describe('evaluateW100', () => {
  it('liefert Kritischen Erfolg bei Pasch + Erfolg', () => {
    expect(evaluateW100(11, 50)).toBe('Kritischer Erfolg (Goldzahl)');
    expect(evaluateW100(22, 50)).toBe('Kritischer Erfolg (Goldzahl)');
  });

  it('liefert Kritischen Misserfolg bei Pasch + Misserfolg', () => {
    expect(evaluateW100(88, 50)).toBe('Kritischer Misserfolg (Schwarzzahl)');
  });

  it('liefert normalen Erfolg/Misserfolg bei Nicht-Pasch', () => {
    expect(evaluateW100(20, 50)).toBe('Erfolg');
    expect(evaluateW100(80, 50)).toBe('Misserfolg');
  });

  it('behandelt Wurf=Skill als Erfolg', () => {
    expect(evaluateW100(50, 50)).toBe('Erfolg');
  });
});

describe('evaluateW100Detailed', () => {
  it('enthält kind, label und detail', () => {
    const r = evaluateW100Detailed(11, 50);
    expect(r.kind).toBe('criticalSuccess');
    expect(r.label).toBe('Kritischer Erfolg!');
    expect(r.detail).toContain('11');
    expect(r.detail).toContain('50');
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
    const wuerfe = [55, 44];
    const ergebnis = gruppenprobe(gruppe, 'wahrnehmung', () => wuerfe.shift());
    expect(ergebnis).toEqual([
      { id: 1, name: 'Alrik', wert: 60, wurf: 55, kind: 'criticalSuccess' },
      { id: 2, name: 'Bela', wert: 40, wurf: 44, kind: 'criticalFailure' },
      { id: 3, name: 'Cato', wert: null, wurf: null, kind: null },
    ]);
  });

  it('sammelt die Skill-Namen der Gruppe ohne Doppel', () => {
    expect(alleSkillNamen(gruppe)).toEqual(['Klettern', 'Wahrnehmung']);
  });
});
