import { describe, it, expect } from 'vitest';
import { leseNebel, schreibeNebel, istAufgedeckt, ALLES } from './fog.js';

describe('Nebel des Krieges', () => {
  it('ist ohne Striche überall verdeckt', () => {
    expect(istAufgedeckt([], 0.5, 0.5, 1)).toBe(false);
  });

  it('deckt im Kreis auf, und der spätere Strich gewinnt', () => {
    const ops = [[0.5, 0.5, 0.1, 1], [0.55, 0.5, 0.02, 0]];
    expect(istAufgedeckt(ops, 0.45, 0.5, 1)).toBe(true);
    expect(istAufgedeckt(ops, 0.55, 0.5, 1)).toBe(false);
    expect(istAufgedeckt(ops, 0.7, 0.5, 1)).toBe(false);
  });

  it('misst senkrecht in Breiteneinheiten', () => {
    // Bild doppelt so hoch wie breit: 0.1 Bildhöhe sind 0.2 Bildbreiten.
    expect(istAufgedeckt([[0.5, 0.5, 0.15, 1]], 0.5, 0.6, 1)).toBe(true);
    expect(istAufgedeckt([[0.5, 0.5, 0.15, 1]], 0.5, 0.6, 2)).toBe(false);
  });

  it('deckt mit ALLES jede Ecke auf', () => {
    expect(istAufgedeckt([ALLES], 0, 1, 3)).toBe(true);
  });

  it('übersteht Hin und Rückweg und verwirft Unlesbares', () => {
    const stand = { enabled: true, ops: [[0.1, 0.2, 0.05, 1]] };
    expect(leseNebel(schreibeNebel(stand))).toEqual(stand);
    expect(leseNebel('kaputt')).toEqual({ enabled: false, ops: [] });
    expect(leseNebel(JSON.stringify({ enabled: true, ops: [[1, 'x', 2, 1], 'y'] })).ops).toEqual([]);
  });
});
