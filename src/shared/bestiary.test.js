import { describe, it, expect } from 'vitest';
import { templateToNpc, npcToTemplate, NUR_KAMPAGNE, VORLAGEN_MERKMALE } from './bestiary.js';
import { NPC_CATEGORY } from './constants.js';

describe('templateToNpc', () => {
  const vorlage = {
    id: 3,
    name: 'Hafenschläger',
    setting: 'Endzeit',
    species: 'Mensch',
    combat_role: 'Handlanger',
    environment: 'Stadt',
    occurrence: 'Rudel',
    tags: ',betrunken,laut,',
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

  it('macht die Kampfrolle zur Rolle des Gegners', () => {
    // 'role' ist im Gegner-Tab die Kurzcharakterisierung unter dem Namen.
    // Die Kampfrolle passt dort inhaltlich hinein, alles andere nicht.
    expect(templateToNpc(vorlage).role).toBe('Handlanger');
  });

  it('lässt eine unbestimmte Kampfrolle weg statt sie anzuzeigen', () => {
    expect(templateToNpc({ ...vorlage, combat_role: 'Unbestimmt' }).role).toBe('');
  });

  it('rettet die übrigen Merkmale in die Notizen', () => {
    // Der NPC hat keine Spalten dafür. Ohne diese Zeile ginge beim
    // Einsetzen verloren, was für ein Wesen das ist und wo es herkommt.
    const notizen = templateToNpc(vorlage).notes;
    for (const teil of ['Mensch', 'Endzeit', 'Stadt', 'Rudel', 'betrunken', 'laut']) {
      expect(notizen, `${teil} fehlt in den Notizen`).toContain(teil);
    }
    expect(notizen).not.toContain(',,');
  });

  it('schreibt keine leeren Notizen, wenn nichts zu retten ist', () => {
    const npc = templateToNpc({ name: 'Etwas' });
    expect(npc.notes).toBe('');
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

describe('Neue Merkmale', () => {
  it('nimmt alle Vorlagen-Merkmale aus der Nachfrage entgegen', () => {
    const vorlage = npcToTemplate({ name: 'Ork', hp_max: 20 }, {
      setting: 'Fantasy', species: 'Ork', combat_role: 'Anführer',
      environment: 'Gebirge', occurrence: 'Horde', tags: ',brüllt,',
    });
    expect(vorlage.setting).toBe('Fantasy');
    expect(vorlage.species).toBe('Ork');
    expect(vorlage.combat_role).toBe('Anführer');
    expect(vorlage.environment).toBe('Gebirge');
    expect(vorlage.occurrence).toBe('Horde');
    expect(vorlage.tags).toBe(',brüllt,');
  });

  it('leitet die Kampfrolle aus der Rolle des Gegners ab', () => {
    // Wer einen Gegner "Türsteher" nennt, hat damit schon gesagt, was er
    // im Kampf tut — das muss man nicht noch einmal eintippen.
    expect(npcToTemplate({ name: 'Bruno', role: 'Türsteher' }).combat_role).toBe('Türsteher');
    expect(npcToTemplate({ name: 'Bruno' }).combat_role).toBe('Unbestimmt');
  });

  it('trägt jedes deklarierte Vorlagen-Merkmal', () => {
    // Hält die Abbildung und die Merkmalsliste beieinander: eine neue
    // Spalte ohne Zuordnung fiele hier auf.
    const vorlage = npcToTemplate({ name: 'Ork', hp_max: 20 });
    for (const feld of VORLAGEN_MERKMALE) {
      expect(vorlage, `${feld} fehlt in der Vorlage`).toHaveProperty(feld);
    }
  });
});

describe('buildEncounter', () => {
  const anfuehrer = { name: 'Ork-Häuptling', hp: 30, combat_role: 'Anführer' };
  const handlanger = { name: 'Ork', hp: 12, combat_role: 'Handlanger' };

  it('nummeriert mehrere Exemplare derselben Vorlage', async () => {
    const { buildEncounter } = await import('./bestiary.js');
    const gegner = buildEncounter([{ template: handlanger, anzahl: 3 }]);
    expect(gegner.map((g) => g.name)).toEqual(['Ork 1', 'Ork 2', 'Ork 3']);
  });

  it('lässt ein einzelnes Exemplar unnummeriert', async () => {
    // "Ork-Häuptling 1" wäre albern, wenn es nur einen gibt.
    const { buildEncounter } = await import('./bestiary.js');
    expect(buildEncounter([{ template: anfuehrer, anzahl: 1 }])[0].name).toBe('Ork-Häuptling');
  });

  it('mischt mehrere Vorlagen in der angegebenen Reihenfolge', async () => {
    const { buildEncounter } = await import('./bestiary.js');
    const gegner = buildEncounter([
      { template: anfuehrer, anzahl: 1 },
      { template: handlanger, anzahl: 2 },
    ]);
    expect(gegner.map((g) => g.name)).toEqual(['Ork-Häuptling', 'Ork 1', 'Ork 2']);
    expect(gegner[0].hp_max).toBe(30);
    expect(gegner[1].hp_max).toBe(12);
  });

  it('überspringt Einträge ohne Anzahl', async () => {
    const { buildEncounter } = await import('./bestiary.js');
    expect(buildEncounter([{ template: handlanger, anzahl: 0 }])).toEqual([]);
    expect(buildEncounter([{ template: handlanger }])).toEqual([]);
  });

  it('nummeriert an vorhandenen Namen vorbei weiter', async () => {
    const { buildEncounter } = await import('./bestiary.js');
    const vorhanden = ['Ork 1', 'Ork 2', 'ork 3', 'Ork-Häuptling'];
    expect(buildEncounter([{ template: handlanger, anzahl: 2 }], vorhanden).map((g) => g.name)).toEqual(['Ork 4', 'Ork 5']);
    expect(buildEncounter([{ template: anfuehrer, anzahl: 1 }], vorhanden)[0].name).toBe('Ork-Häuptling 2');
  });

  it('deckelt eine unsinnige Anzahl', async () => {
    // Ein vertippter Wert darf nicht tausend Datensätze anlegen.
    const { buildEncounter } = await import('./bestiary.js');
    expect(buildEncounter([{ template: handlanger, anzahl: 9999 }])).toHaveLength(50);
    expect(buildEncounter([{ template: handlanger, anzahl: -5 }])).toEqual([]);
  });

  it('verkraftet eine leere oder kaputte Auswahl', async () => {
    const { buildEncounter } = await import('./bestiary.js');
    expect(buildEncounter([])).toEqual([]);
    expect(buildEncounter(null)).toEqual([]);
    expect(buildEncounter([{ anzahl: 3 }])).toEqual([]);
  });
});
