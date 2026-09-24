import { describe, it, expect } from 'vitest';
import { leseKalender, schreibeKalender, vorstellen, naechsterMorgen, setzeZeit, zeitTeile, beschreibeZeit } from './kalender.js';
import { t } from './uiStrings.js';

const um = (tag, h, m = 0) => ({ enabled: true, minuten: (tag - 1) * 1440 + h * 60 + m, wetter: '' });

describe('Spielwelt-Kalender', () => {
  it('ist ohne Eintrag aus und beginnt an Tag 1 um 08:00', () => {
    expect(leseKalender(null)).toEqual({ enabled: false, minuten: 480, wetter: '' });
    expect(leseKalender('kaputt').enabled).toBe(false);
  });

  it('übersteht Hin und Rückweg', () => {
    const k = { ...um(3, 14, 30), wetter: 'Regen' };
    expect(leseKalender(schreibeKalender(k))).toEqual(k);
  });

  it('rechnet über Mitternacht in den nächsten Tag', () => {
    expect(zeitTeile(vorstellen(um(1, 22), 4 * 60))).toEqual({ tag: 2, uhrzeit: '02:00', tageszeit: 'kalNight' });
    expect(vorstellen(um(1, 0, 5), -60).minuten).toBe(0);
  });

  it('springt zum nächsten Morgen, heute oder morgen', () => {
    expect(zeitTeile(naechsterMorgen(um(2, 3))).tag).toBe(2);
    expect(zeitTeile(naechsterMorgen(um(2, 7)))).toMatchObject({ tag: 3, uhrzeit: '07:00' });
  });

  it('setzt die Zeit aus Text und weist Unsinn ab', () => {
    expect(zeitTeile(setzeZeit(um(1, 0), 'Tag 3, 14:30'))).toMatchObject({ tag: 3, uhrzeit: '14:30' });
    expect(setzeZeit(um(1, 0), '3 25:00')).toBeNull();
    expect(setzeZeit(um(1, 0), 'morgen')).toBeNull();
  });

  it('beschreibt die Zeit mit Tageszeit und Wetter', () => {
    expect(beschreibeZeit({ ...um(3, 14, 30), wetter: 'Regen' }, (k, p) => t(k, p, 'de')))
      .toBe('Tag 3, 14:30 (Nachmittag) · Regen');
  });
});
