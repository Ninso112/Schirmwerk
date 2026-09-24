import { describe, it, expect } from 'vitest';
import { berechneCharakter, geistesblitzMax, geistesblitzRest, begabungVon, bewusstlosDurch, kaufmaennisch } from './regelwerk.js';

// Howkys Charakterbogen aus dem Regelwerk (Seiten 8–10).
const howky = {
  faehigkeiten: {
    Handeln: [{ name: 'Fußball spielen', punkte: 40 }, { name: 'Beweglichkeit', punkte: 30 }],
    Wissen: [{ name: 'Pen-and-Paper-Konzeption', punkte: 75 }, { name: 'Verrückte Hintergrundgeschichten', punkte: 40 }, { name: 'Medienmarketing', punkte: 55 }],
    Soziales: [{ name: 'Schauspielern', punkte: 68 }, { name: 'Wikis illustrieren', punkte: 40 }, { name: 'Interaktion mit Bohnen', punkte: 52 }],
  },
};

describe('Charaktererschaffung nach Regelwerk', () => {
  it('rechnet Howky genau wie das Regelwerk', () => {
    const c = berechneCharakter(howky);
    expect(c.begabungen).toEqual({ Wissen: 17, Soziales: 16, Handeln: 7 });
    expect(c.geistesblitz).toEqual({ Wissen: 2, Soziales: 2, Handeln: 1 });
    expect(c.skills.Handeln).toEqual({ 'Fußball spielen': 47, Beweglichkeit: 37 });
    // Das Regelwerk druckt "Medienmarketing: 55 + 17 = 67" — ein Rechenfehler
    // im Beispiel; richtig ist 72. Alle übrigen Werte stimmen mit dem Buch.
    expect(c.skills.Wissen).toEqual({ 'Pen-and-Paper-Konzeption': 92, 'Verrückte Hintergrundgeschichten': 57, Medienmarketing: 72 });
    expect(c.skills.Soziales).toEqual({ Schauspielern: 84, 'Wikis illustrieren': 56, 'Interaktion mit Bohnen': 68 });
    expect(c).toMatchObject({ budget: 400, ausgegeben: 400, rest: 0, fehler: [] });
  });

  it('rundet kaufmännisch', () => {
    expect(kaufmaennisch(1.5)).toBe(2);
    expect(kaufmaennisch(1.2)).toBe(1);
    // Begabungswert 15 → 2 Geistesblitzpunkte, 12 → 1 (Beispiel aus dem Regelwerk).
    expect(geistesblitzMax({ Wissen: 15, Soziales: 12, Handeln: 0 })).toEqual({ Wissen: 2, Soziales: 1, Handeln: 0 });
  });

  it('verrechnet Vor- und Nachteile und meldet Verstösse', () => {
    const c = berechneCharakter({
      faehigkeiten: { Handeln: [{ name: 'Klettern', punkte: 95 }, { name: 'klettern', punkte: 10 }], Wissen: [], Soziales: [] },
      vorNachteile: [{ art: 'vorteil', text: 'Adelig', punkte: 30 }, { art: 'nachteil', text: 'Spinnenphobie', punkte: 10 }],
    });
    expect(c.budget).toBe(380);
    // 105 Punkte → Begabung 11 (10,5 aufgerundet) → Klettern 95 + 11 = 106.
    expect(c.fehler).toEqual(['ueber100:Klettern', 'doppelt:klettern']);
    expect(berechneCharakter({ faehigkeiten: { Handeln: [{ name: 'A', punkte: 401 }] } }).fehler).toContain('budget');
  });

  it('lässt den Bonus weg, wenn der Spieler darauf verzichtet', () => {
    const c = berechneCharakter({ faehigkeiten: { Handeln: [{ name: 'A', punkte: 50, ohneBonus: true }, { name: 'B', punkte: 50 }] } });
    expect(c.skills.Handeln).toEqual({ A: 50, B: 60 });
  });
});

describe('Geistesblitze und Lebenspunkte', () => {
  it('zieht Verbrauchtes ab', () => {
    expect(geistesblitzRest({ Wissen: 17, Soziales: 16, Handeln: 7 }, { Wissen: 1, Handeln: 3 })).toEqual({ Wissen: 1, Soziales: 2, Handeln: 0 });
  });

  it('findet die Begabung eines Skills', () => {
    expect(begabungVon({ Wissen: { Recherche: 75 } }, 'recherche')).toBe('Wissen');
    expect(begabungVon({}, 'x')).toBeNull();
  });

  it('erkennt Bewusstlosigkeit nach Regelwerk', () => {
    expect(bewusstlosDurch(100, 39)).toBe('schwer'); // 61 auf einen Schlag
    expect(bewusstlosDurch(100, 40)).toBeNull(); // genau 60: noch nicht
    expect(bewusstlosDurch(15, 8)).toBe('unter10');
    expect(bewusstlosDurch(8, 5)).toBeNull(); // war schon darunter
    expect(bewusstlosDurch(50, 0)).toBeNull(); // tot, nicht bewusstlos
  });
});
