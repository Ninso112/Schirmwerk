import { describe, it, expect } from 'vitest';
import { nurGeaendert, fuehreZusammen } from './nurGeaendert.js';

describe('nurGeaendert', () => {
  it('liefert nur abweichende Felder, auch verschachtelt', () => {
    const alt = { name: 'Alrik', hp_current: 10, skills: { Handeln: { Schleichen: 40 } } };
    expect(nurGeaendert({ ...alt, notes: 'neu' }, alt)).toEqual({ notes: 'neu' });
    expect(nurGeaendert({ ...alt, skills: { Handeln: { Schleichen: 50 } } }, alt)).toEqual({ skills: { Handeln: { Schleichen: 50 } } });
    expect(nurGeaendert(alt, alt)).toEqual({});
  });
});

describe('fuehreZusammen', () => {
  it('übernimmt Änderungen von aussen und behält laufende Eingaben', () => {
    const gespeichert = { hp_current: 10, notes: '' };
    const form = { hp_current: 10, notes: 'getippt' };
    const aussen = { hp_current: 5, notes: '' };
    expect(fuehreZusammen(form, gespeichert, aussen)).toEqual({ hp_current: 5, notes: 'getippt' });
  });
});
