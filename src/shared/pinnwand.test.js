import { describe, it, expect } from 'vitest';
import { lesePins, umschalten, istAngeheftet, MAX_PINS } from './pinnwand.js';

describe('Pinnwand', () => {
  it('liest nur gültige Pins ohne Doppel', () => {
    const roh = JSON.stringify([{ type: 'npcs', id: 2 }, { type: 'npcs', id: 2 }, { type: 'x', id: 1 }, { type: 'items', id: '3' }]);
    expect(lesePins(roh)).toEqual([{ type: 'npcs', id: 2 }]);
    expect(lesePins('kaputt')).toEqual([]);
  });

  it('heftet oben an und wieder ab', () => {
    let pins = umschalten([], 'npcs', 2);
    pins = umschalten(pins, 'locations', 4);
    expect(pins).toEqual([{ type: 'locations', id: 4 }, { type: 'npcs', id: 2 }]);
    expect(istAngeheftet(pins, 'npcs', 2)).toBe(true);
    expect(umschalten(pins, 'npcs', 2)).toEqual([{ type: 'locations', id: 4 }]);
  });

  it('begrenzt die Zahl der Pins', () => {
    let pins = [];
    for (let i = 0; i < MAX_PINS + 5; i++) pins = umschalten(pins, 'notes', i);
    expect(pins).toHaveLength(MAX_PINS);
    expect(pins[0]).toEqual({ type: 'notes', id: MAX_PINS + 4 });
  });
});
