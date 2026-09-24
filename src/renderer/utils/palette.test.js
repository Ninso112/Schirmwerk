import { describe, it, expect } from 'vitest';
import { filterePalette } from './palette.js';

const aktionen = [
  { id: 'a', titel: 'Gehe zu: Karte' },
  { id: 'b', titel: 'Kampf-Tracker öffnen', stichwoerter: 'combat initiative' },
  { id: 'c', titel: 'Spielersicht umschalten' },
];

describe('Befehlspalette', () => {
  it('verlangt alle Wörter, auch aus den Stichwörtern', () => {
    expect(filterePalette(aktionen, 'kampf öffnen').map((a) => a.id)).toEqual(['b']);
    expect(filterePalette(aktionen, 'initiative').map((a) => a.id)).toEqual(['b']);
    expect(filterePalette(aktionen, 'kampf quatsch')).toEqual([]);
  });

  it('zieht Treffer am Wortanfang vor', () => {
    expect(filterePalette(aktionen, 'sicht').map((a) => a.id)).toEqual(['c']);
    expect(filterePalette([{ id: 'x', titel: 'Vorkarte' }, ...aktionen], 'karte').map((a) => a.id)).toEqual(['a', 'x']);
  });

  it('zeigt ohne Anfrage die ersten Aktionen', () => {
    expect(filterePalette(aktionen, '  ', 2).map((a) => a.id)).toEqual(['a', 'b']);
  });
});
