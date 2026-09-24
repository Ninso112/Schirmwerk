import { describe, it, expect } from 'vitest';
import { eintraegeAusText, wuerfleTabelle, tabellenLogEintrag } from './randomTables.js';

describe('Zufallstabellen', () => {
  it('liest eine Zeile je Eintrag und überspringt Leerzeilen', () => {
    expect(eintraegeAusText('  Regen \n\nNebel\n  \nSturm')).toEqual(['Regen', 'Nebel', 'Sturm']);
  });

  it('zieht jeden Eintrag und nur gültige', () => {
    const gesehen = new Set();
    for (let i = 0; i < 500; i++) {
      const e = wuerfleTabelle(['a', '', 'b', null, 'c']);
      expect(e.seiten).toBe(3);
      expect(['a', 'b', 'c'][e.wurf - 1]).toBe(e.text);
      gesehen.add(e.text);
    }
    expect([...gesehen].sort()).toEqual(['a', 'b', 'c']);
  });

  it('liefert null für eine leere Tabelle', () => {
    expect(wuerfleTabelle([])).toBeNull();
    expect(wuerfleTabelle(undefined)).toBeNull();
  });

  it('beschreibt den Wurf fürs Log', () => {
    expect(tabellenLogEintrag('Wetter', { wurf: 2, seiten: 6, text: 'Nebel' }))
      .toEqual({ roll_result: 2, formula: 'W6 · Wetter', outcome: 'Nebel', hidden: 1 });
  });
});
