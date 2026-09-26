import { describe, it, expect } from 'vitest';
import { steigerungsKandidaten, steigereSkill } from './steigerung.js';

const charaktere = [
  { id: 1, name: 'Alrik', skills: { Wissen: { Recherche: 75 }, Handeln: { Klettern: 98 } } },
  { id: 2, name: 'Bela', skills: {} },
];
const wuerfe = [
  { character_name: 'Alrik', skill_name: 'Recherche', outcome: 'Erfolg', timestamp: '2026-09-24 20:00:00' },
  { character_name: 'Alrik', skill_name: 'recherche', outcome: 'Kritischer Erfolg (Goldzahl)', timestamp: '2026-09-24 20:05:00' },
  { character_name: 'Alrik', skill_name: 'Klettern', outcome: 'Kritischer Misserfolg (Schwarzzahl)', timestamp: '2026-09-24 21:00:00' },
  { character_name: 'Alrik', skill_name: 'Klettern', outcome: 'Erfolg', timestamp: '2026-08-01 20:00:00' },
  { character_name: 'Alrik', skill_name: '', outcome: 'Summe 7', timestamp: '2026-09-24 21:00:00' },
];

describe('Steigerung', () => {
  it('fasst die Proben seit dem letzten Protokoll je Skill zusammen', () => {
    expect(steigerungsKandidaten(wuerfe, charaktere, '2026-09-01 00:00:00')).toEqual([{
      id: 1, name: 'Alrik', skills: [
        { skill: 'Recherche', wert: 75, proben: 2, erfolge: 2, kritisch: 1, patzer: 0 },
        { skill: 'Klettern', wert: 98, proben: 1, erfolge: 0, kritisch: 0, patzer: 1 },
      ],
    }]);
  });

  it('zählt einen erfolgreichen Geistesblitz-Neuwurf als Erfolg', () => {
    const [alrik] = steigerungsKandidaten([
      { character_name: 'Alrik', skill_name: 'Recherche', outcome: 'Erfolg (Geistesblitz)', timestamp: '2026-09-24 20:00:00' },
    ], charaktere);
    expect(alrik.skills[0]).toMatchObject({ proben: 1, erfolge: 1 });
  });

  it('zählt ohne Grenze alle Würfe', () => {
    const [alrik] = steigerungsKandidaten(wuerfe, charaktere);
    expect(alrik.skills.find((s) => s.skill === 'Klettern').proben).toBe(2);
  });

  it('steigert in der bisherigen Kategorie und deckelt bei 100', () => {
    const neu = steigereSkill(charaktere[0].skills, 'klettern', 5);
    expect(neu).toEqual({ Wissen: { Recherche: 75 }, Handeln: { Klettern: 100 } });
    expect(charaktere[0].skills.Handeln.Klettern).toBe(98); // Original unverändert
    expect(steigereSkill(charaktere[0].skills, 'Fliegen', 5)).toEqual(charaktere[0].skills);
  });
});
