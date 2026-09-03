import { describe, it, expect } from 'vitest';
import { templateToNpc, npcToTemplate, NUR_KAMPAGNE } from './bestiary.js';
import { NPC_CATEGORY } from './constants.js';

describe('templateToNpc', () => {
  const vorlage = {
    id: 3,
    name: 'Hafenschläger',
    setting: 'Endzeit',
    species: 'Mensch',
    description: 'Breite Schultern, kurze Zündschnur.',
    hp: 14,
    skills: { Handeln: { Prügeln: 55 } },
    attacks: [{ name: 'Faust', damage: '1W6' }],
    specials: 'Wirft zuerst, fragt später.',
    difficulty: 'Leicht',
  };

  it('setzt einen frisch eingesetzten Gegner auf volle LP', () => {
    const npc = templateToNpc(vorlage);
    expect(npc.hp_current).toBe(14);
    expect(npc.hp_max).toBe(14);
  });

  it('übernimmt Kampfwerte unverändert', () => {
    const npc = templateToNpc(vorlage);
    expect(npc.skills).toEqual({ Handeln: { Prügeln: 55 } });
    expect(npc.attacks).toEqual([{ name: 'Faust', damage: '1W6' }]);
    expect(npc.specials).toBe('Wirft zuerst, fragt später.');
    expect(npc.category).toBe(NPC_CATEGORY.ENEMY);
  });

  it('rettet Gattung und Setting in die Rolle', () => {
    // Der NPC hat keine eigenen Spalten dafür — ohne diese Zuordnung
    // ginge beim Einsetzen verloren, was für ein Wesen das ist.
    expect(templateToNpc(vorlage).role).toBe('Mensch · Endzeit');
  });

  it('lässt die ID der Vorlage nicht in den Gegner durch', () => {
    // Sonst würde ein npcs:create mit fremder ID aufgerufen.
    expect(templateToNpc(vorlage).id).toBeUndefined();
  });

  it('liest JSON-Felder, die noch als Text vorliegen', () => {
    const npc = templateToNpc({ ...vorlage, skills: '{"Wissen":{"Spuren":30}}', attacks: '[]' });
    expect(npc.skills).toEqual({ Wissen: { Spuren: 30 } });
    expect(npc.attacks).toEqual([]);
  });

  it('fällt bei kaputtem JSON auf leere Werte zurück statt zu werfen', () => {
    const npc = templateToNpc({ ...vorlage, skills: '{kaputt', attacks: 'auch kaputt' });
    expect(npc.skills).toEqual({});
    expect(npc.attacks).toEqual([]);
  });

  it('verkraftet eine leere Vorlage', () => {
    const npc = templateToNpc(null);
    expect(npc.name).toBe('Unbenannt');
    expect(npc.hp_max).toBe(10);
  });

  it('lässt sich übersteuern', () => {
    expect(templateToNpc(vorlage, { name: 'Zweiter Schläger' }).name).toBe('Zweiter Schläger');
  });
});

describe('npcToTemplate', () => {
  const gegner = {
    id: 9,
    name: 'Wachhund',
    role: 'Türsteher',
    description: 'Zähne wie Zaunlatten.',
    disposition: 'Feindlich',
    faction: 'Krämergilde',
    motivation: 'Futter',
    location_id: 4,
    portrait_path: '/tmp/hund.png',
    notes: 'Beisst zuerst Boten.',
    hp_current: 2,
    hp_max: 11,
    skills: { Handeln: { Beissen: 60 } },
    attacks: [{ name: 'Biss', damage: '1W4' }],
    specials: 'Wittert Angst.',
  };

  it('nimmt die maximalen LP, nicht die angeknacksten aktuellen', () => {
    // Wer einen Gegner mitten im Kampf übernimmt, will die Vorlage nicht
    // auf dessen Restleben festnageln.
    expect(npcToTemplate(gegner).hp).toBe(11);
  });

  it('lässt kampagnenspezifische Felder weg', () => {
    const vorlage = npcToTemplate(gegner);
    for (const feld of NUR_KAMPAGNE) {
      expect(vorlage, `${feld} gehört nicht in eine Vorlage`).not.toHaveProperty(feld);
    }
    expect(vorlage).not.toHaveProperty('id');
  });

  it('übernimmt Setting und Gattung aus der Nachfrage', () => {
    const vorlage = npcToTemplate(gegner, { setting: 'Fantasy', species: 'Tier' });
    expect(vorlage.setting).toBe('Fantasy');
    expect(vorlage.species).toBe('Tier');
  });

  it('setzt sinnvolle Standardwerte ohne Nachfrage', () => {
    const vorlage = npcToTemplate(gegner);
    expect(vorlage.setting).toBe('Allgemein');
    expect(vorlage.species).toBe('Unbekannt');
    expect(vorlage.difficulty).toBe('Mittel');
  });

  it('rettet einen Gegner ohne LP auf einen brauchbaren Wert', () => {
    expect(npcToTemplate({ name: 'Schemen', hp_max: 0 }).hp).toBe(10);
    expect(npcToTemplate({ name: 'Schemen' }).hp).toBe(10);
  });
});

describe('Hin und zurück', () => {
  it('überlebt Kampfwerte über beide Richtungen', () => {
    const original = {
      name: 'Ork-Späher',
      setting: 'Fantasy',
      species: 'Ork',
      description: 'Leise für seine Grösse.',
      hp: 18,
      skills: { Handeln: { Schleichen: 45 } },
      attacks: [{ name: 'Kurzbogen', damage: '1W6' }],
      specials: 'Sieht im Dunkeln.',
      difficulty: 'Mittel',
    };
    const zurueck = npcToTemplate(templateToNpc(original), {
      setting: original.setting, species: original.species,
    });
    expect(zurueck.name).toBe(original.name);
    expect(zurueck.hp).toBe(original.hp);
    expect(zurueck.skills).toEqual(original.skills);
    expect(zurueck.attacks).toEqual(original.attacks);
    expect(zurueck.specials).toBe(original.specials);
    expect(zurueck.setting).toBe(original.setting);
    expect(zurueck.species).toBe(original.species);
  });
});
