import { describe, it, expect } from 'vitest';
import { leseSicherheit, zeilen } from './sicherheit.js';
import { klemmeAnsehen, ansehenKey, istFeindlich, wirdFeindlich } from './ansehen.js';
import { KULTUREN, erzeugeName, erzeugeNamen } from './namen.js';

describe('Sicherheitswerkzeuge', () => {
  it('liest Unlesbares als leer und X-Karte aus', () => {
    expect(leseSicherheit('kaputt')).toEqual({ lines: '', veils: '', xKarte: false });
    expect(leseSicherheit(JSON.stringify({ lines: 'Spinnen', xKarte: true }))).toEqual({ lines: 'Spinnen', veils: '', xKarte: true });
  });
  it('zerlegt Freitext in Zeilen', () => {
    expect(zeilen(' Folter \n\n Spinnen ')).toEqual(['Folter', 'Spinnen']);
  });
});

describe('Ansehen', () => {
  it('klemmt auf -3 bis +3', () => {
    expect(klemmeAnsehen(7)).toBe(3);
    expect(klemmeAnsehen(-9)).toBe(-3);
    expect(klemmeAnsehen('x')).toBe(0);
    expect(ansehenKey(-5)).toBe('reputation_-3');
  });
  it('meldet nur den Übergang ins Feindliche', () => {
    expect(istFeindlich(-2)).toBe(true);
    expect(wirdFeindlich(-1, -2)).toBe(true);
    expect(wirdFeindlich(-2, -3)).toBe(false);
    expect(wirdFeindlich(0, -1)).toBe(false);
  });
});

describe('Namensgenerator', () => {
  it('baut für jede Kultur einen Namen', () => {
    for (const k of KULTUREN) expect(erzeugeName(k).length).toBeGreaterThan(2);
  });
  it('liefert verschiedene Namen', () => {
    const namen = erzeugeNamen('modern', 6);
    expect(namen).toHaveLength(6);
    expect(new Set(namen).size).toBe(6);
  });
  it('ist mit festem Zufall reproduzierbar, unbekannte Kultur fällt zurück', () => {
    expect(erzeugeName('elfisch', () => 0)).toBe(erzeugeName('elfisch', () => 0));
    expect(erzeugeName('gibtsnicht', () => 0)).toBe(erzeugeName('mittelalter', () => 0));
  });
});
