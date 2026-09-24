import { describe, it, expect } from 'vitest';
import { leseBegegnungen, tageszeitVon, waehleBegegnung, wuerfleAnzahl } from './begegnungen.js';

const liste = leseBegegnungen([
  { template_id: 1, anzahl: '1W4', gewicht: 3, zeit: 'immer' },
  { template_id: 2, anzahl: 2, gewicht: 1, zeit: 'nacht' },
  { template_id: 'x' },
  { template_id: 3, gewicht: -5, zeit: 'quatsch' },
]);

describe('Begegnungstabellen', () => {
  it('liest nur brauchbare Zeilen', () => {
    expect(liste).toEqual([
      { template_id: 1, anzahl: '1W4', gewicht: 3, zeit: 'immer' },
      { template_id: 2, anzahl: '2', gewicht: 1, zeit: 'nacht' },
      { template_id: 3, anzahl: '1', gewicht: 1, zeit: 'immer' },
    ]);
  });

  it('kennt Tag und Nacht', () => {
    expect(tageszeitVon(8 * 60)).toBe('tag');
    expect(tageszeitVon(1440 + 22 * 60)).toBe('nacht');
    expect(tageszeitVon(null)).toBeNull();
  });

  it('zieht gewichtet und lässt Nachtbegegnungen am Tag weg', () => {
    // Summe am Tag: 3 + 1 = 4 (die Nacht-Zeile fehlt).
    expect(waehleBegegnung(liste, 600, () => 0).template_id).toBe(1);
    expect(waehleBegegnung(liste, 600, () => 0.99).template_id).toBe(3);
    // Nachts ist sie dabei: 3 + 1 + 1.
    expect(waehleBegegnung(liste, 23 * 60, () => 0.7).template_id).toBe(2);
    expect(waehleBegegnung([], 600)).toBeNull();
  });

  it('würfelt die Anzahl und begrenzt sie', () => {
    for (let i = 0; i < 50; i++) expect(wuerfleAnzahl('1W4')).toBeGreaterThanOrEqual(1);
    expect(wuerfleAnzahl('3')).toBe(3);
    expect(wuerfleAnzahl('99')).toBe(20);
    expect(wuerfleAnzahl('Unsinn')).toBe(1);
  });
});
