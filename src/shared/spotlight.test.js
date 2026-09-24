import { describe, it, expect } from 'vitest';
import { leseSpotlight, zaehle, auswertung } from './spotlight.js';

const gruppe = [{ id: 1, name: 'Alrik' }, { id: 2, name: 'Bela' }, { id: 3, name: 'Cato' }];

describe('Spotlight-Zähler', () => {
  it('zählt je Charakter und merkt sich den Beginn', () => {
    let s = leseSpotlight(null);
    s = zaehle(s, 1, '2026-09-24T19:00:00Z');
    s = zaehle(s, 1, '2026-09-24T20:00:00Z');
    s = zaehle(s, 2);
    expect(s).toEqual({ seit: '2026-09-24T19:00:00Z', zaehler: { 1: 2, 2: 1 } });
    expect(leseSpotlight(JSON.stringify(s))).toEqual(s);
  });

  it('nennt Anteile und wer zu kurz kommt', () => {
    const { zeilen, zuKurz } = auswertung({ zaehler: { 1: 3, 2: 1 } }, gruppe);
    expect(zeilen.map((z) => z.anteil)).toEqual([0.75, 0.25, 0]);
    expect(zuKurz).toEqual(['Cato']);
  });

  it('beschuldigt niemanden, solange nicht gezählt wurde', () => {
    expect(auswertung({ zaehler: {} }, gruppe).zuKurz).toEqual([]);
    expect(leseSpotlight('{"zaehler":{"1":-2,"2":"x"}}').zaehler).toEqual({});
  });
});
