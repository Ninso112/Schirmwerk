import { describe, it, expect } from 'vitest';
import { moralAnlass, moralProbe, istAnfuehrer } from './moral.js';
import { patzerFolge } from './patzer.js';

const g = (id, hp, extra = {}) => ({ id, isPlayer: false, name: `Ork ${id}`, hp_current: hp, hp_max: 10, ...extra });
const held = { id: 1, isPlayer: true, name: 'Alrik', hp_current: 50, hp_max: 100 };

describe('Moral', () => {
  it('schlägt eine Probe vor, sobald die Hälfte gefallen ist — nur beim Übergang', () => {
    const vorher = [held, g(1, 10), g(2, 10), g(3, 0), g(4, 10)];
    const nachher = [held, g(1, 10), g(2, 0), g(3, 0), g(4, 10)];
    expect(moralAnlass(vorher, nachher)).toEqual({ grund: 'haelfte', wert: 50 });
    const danach = [held, g(1, 0), g(2, 0), g(3, 0), g(4, 10)];
    expect(moralAnlass(nachher, danach)).toBeNull();
  });
  it('meldet den gefallenen Anführer mit Abzug', () => {
    const npcs = [{ id: 2, role: 'Anführer' }];
    const vorher = [g(1, 10), g(2, 10), g(3, 10), g(4, 10)];
    const nachher = [g(1, 10), g(2, 0), g(3, 10), g(4, 10)];
    expect(istAnfuehrer(nachher[1], npcs)).toBe(true);
    expect(moralAnlass(vorher, nachher, npcs)).toEqual({ grund: 'anfuehrer', wert: 30 });
  });
  it('braucht mindestens zwei Gegner und Überlebende', () => {
    expect(moralAnlass([g(1, 10)], [g(1, 0)])).toBeNull();
    expect(moralAnlass([g(1, 10), g(2, 10)], [g(1, 0), g(2, 0)])).toBeNull();
  });
  it('wertet die Probe aus', () => {
    expect(moralProbe(50, 30).haelt).toBe(true);
    expect(moralProbe(50, 77)).toMatchObject({ haelt: false, kind: 'failure' });
    expect(moralProbe(50, 96)).toMatchObject({ haelt: false, kind: 'criticalFailure' });
  });
});

describe('Patzer', () => {
  it('nimmt die Tabelle der Kampagne vor den eingebauten Folgen', () => {
    const tabellen = [{ name: 'Patzer: Handeln', entries: ['Eigener Patzer'] }];
    expect(patzerFolge('Handeln', tabellen)).toBe('Eigener Patzer');
    expect(patzerFolge('Wissen', tabellen, () => 0)).toMatch(/falsch/);
    expect(typeof patzerFolge(null, [], () => 0.99)).toBe('string');
  });
});

describe('Rückblick', async () => {
  const { baueRueckblick } = await import('./rueckblick.js');
  const { kompendiumAlsMarkdown } = await import('./kompendium.js');
  const t = (k) => k;
  it('nimmt nur Neues seit der letzten Sitzung und nur Enthülltes', () => {
    const kapitel = baueRueckblick({
      text: 'Die Gruppe floh über die Dächer.', cliffhanger: 'Ein Schuss fällt.',
      hinweise: [
        { title: 'Siegelring', text: 'Wappen der Gilde', revealed: 1, revealed_at: '2026-09-25' },
        { title: 'Alt', revealed: 1, revealed_at: '2026-09-01' },
        { title: 'Geheim', revealed: 0 },
      ],
      chronik: [{ text: 'Der Turm brannte', created_at: '2026-09-25 20:00:00' }, { text: 'Früher', created_at: '2026-09-01 20:00:00' }],
      charaktere: [{ name: 'Alrik', ziele: [{ text: 'Rache', erreicht: 2, schritte: 3, geaendert: '2026-09-25T20:00:00.000Z' }] }],
      seit: '2026-09-18 22:00:00', t,
    });
    const md = kompendiumAlsMarkdown('Rückblick', 'Sitzung 4', kapitel);
    expect(md).toContain('Die Gruppe floh über die Dächer.');
    expect(md).toContain('### Siegelring');
    expect(md).not.toContain('Alt');
    expect(md).not.toContain('Geheim');
    expect(md).toContain('- Der Turm brannte');
    expect(md).not.toContain('Früher');
    expect(md).toContain('- Alrik: Rache (2/3)');
    expect(md).not.toContain('****');
  });
});

describe('Kompendium nach dem Rückblick-Umbau', async () => {
  const { kompendiumAlsMarkdown } = await import('./kompendium.js');
  it('ein Eintrag ohne Namen behält seine Überschrift "—"', () => {
    const md = kompendiumAlsMarkdown('K', 'S', [{ titel: 'NSCs', eintraege: [{ titel: '', untertitel: '', felder: [['Beschreibung', 'Namenlos']] }] }]);
    expect(md).toContain('### —');
  });
});
