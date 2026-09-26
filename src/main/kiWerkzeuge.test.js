import { describe, it, expect, vi, beforeEach } from 'vitest';

// Die neueren KI-Werkzeuge (Bestiarium und Gegenstände) gegen eine
// Attrappe der Datenbank. Geprüft
// wird, was das LLM tatsächlich auslöst — nicht, ob SQLite funktioniert.
const mocks = vi.hoisted(() => ({
  vorlagen: [], angelegteNpcs: [], angelegteVorlagen: [], angelegteItems: [],
  figuren: [], charUpdates: [], letzterFilter: null,
  tabellen: [], angelegteTabellen: [], wuerfe: [], chronik: [], meta: {},
  ortUpdates: [], npcUpdates: [], orte: [], npcs: [], hinweise: [], hinweisUpdates: [],
  fraktionen: [], fraktionUpdates: [], angelegteHinweise: [],
}));

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/schirmwerk-tooltest' } }));

vi.mock('./database/index.js', () => ({
  // findCharacterByName greift direkt auf die DB zu, nicht über
  // getAllCharacters — die Attrappe muss diese eine Abfrage bedienen.
  getDb: () => ({
    prepare: (sql) => ({
      // Namenslisten für die Beziehungen in read_character.
      all: () => (sql.includes('FROM npcs') ? [{ id: 2, name: 'Bela Krämer' }] : []),
      // Nach Tabelle der Abfrage; gesucht wird nach Name oder ID.
      get: (wert) => {
        if (sql.includes('FROM factions')) return mocks.fraktionen.find((f) => f.name.toLowerCase() === String(wert).toLowerCase());
        if (sql.includes('FROM story_scenes')) return mocks.szenen?.find((sz) => sz.title.toLowerCase() === String(wert).toLowerCase());
        if (sql.includes('FROM npcs') || sql.includes('FROM locations')) {
          const liste = sql.includes('FROM npcs') ? mocks.npcs : mocks.orte;
          const treffer = liste.find((e) => (typeof wert === 'number'
            ? e.id === wert
            : String(e.name).toLowerCase() === String(wert).toLowerCase()));
          return treffer ? { ...treffer, linked_npc_ids: JSON.stringify(treffer.linked_npc_ids ?? []) } : undefined;
        }
        const figur = mocks.figuren.find(
          (f) => String(f.name).toLowerCase() === String(wert).toLowerCase(),
        );
        return figur ? { ...figur, inventory: JSON.stringify(figur.inventory ?? []) } : undefined;
      },
    }),
  }),
  appendDiceLog: (eintrag) => { mocks.wuerfe.push(eintrag); },
  parseJsonFields: (row, felder) => {
    const ergebnis = { ...row };
    for (const f of felder) if (typeof ergebnis[f] === 'string') ergebnis[f] = JSON.parse(ergebnis[f]);
    return ergebnis;
  },
  createScene: () => 1,
  updateScene: () => {},
  createPlotHook: () => 1,
  resolvePlotHook: () => {},
  createLocation: () => 1,
  getAllCharacters: () => mocks.figuren,
  createCharacter: (daten) => { (mocks.angelegteCharaktere ??= []).push(daten); return mocks.angelegteCharaktere.length; },
  updateCharacter: (id, data) => { mocks.charUpdates.push({ id, data }); },
  getAllNpcs: () => [],
  createNpc: (daten) => { mocks.angelegteNpcs.push(daten); return mocks.angelegteNpcs.length; },
  updateNpc: (id, data) => { mocks.npcUpdates.push({ id, data }); },
  deleteNpc: () => {},
  getAllSessions: () => mocks.sitzungen ?? [],
  createSession: () => 1,
  createNote: () => 1,
  updateLocation: (id, data) => { mocks.ortUpdates.push({ id, data }); },
  getAllItems: () => [],
  createItem: (daten) => { mocks.angelegteItems.push(daten); return mocks.angelegteItems.length; },
  listItemVorlagen: () => [],
  listTemplates: (filter) => {
    mocks.letzterFilter = filter;
    if (!filter?.suche) return mocks.vorlagen;
    const q = String(filter.suche).toLowerCase();
    return mocks.vorlagen.filter((v) => v.name.toLowerCase().includes(q));
  },
  createTemplate: (daten) => { mocks.angelegteVorlagen.push(daten); return 1; },
  getAllRandomTables: () => mocks.tabellen,
  getAllChronicle: () => mocks.chronik,
  createChronicleEntry: (daten) => { mocks.chronik.push(daten); return mocks.chronik.length; },
  getMeta: (key) => mocks.meta[key] ?? null,
  setMeta: (key, value) => { mocks.meta[key] = value; },
  updateFaction: (id, data) => { mocks.fraktionUpdates.push({ id, data }); },
  getAllClues: () => mocks.hinweise ?? [],
  updateClue: (id, data) => { mocks.hinweisUpdates.push({ id, data }); },
  createClue: (daten) => { mocks.angelegteHinweise.push(daten); return 1; },
  createRandomTable: (daten) => { mocks.angelegteTabellen.push(daten); return 1; },
}));

const { executeTool } = await import('./toolExecutor.js');

const ork = {
  id: 1, name: 'Ork-Späher', setting: 'Fantasy', species: 'Ork',
  combat_role: 'Späher', environment: 'Wald', occurrence: 'Rudel',
  tags: ',leise,', hp: 18, difficulty: 'Mittel', specials: 'Sieht im Dunkeln.',
  skills: {}, attacks: [],
};

beforeEach(() => {
  mocks.vorlagen = [ork];
  mocks.angelegteNpcs = [];
  mocks.angelegteVorlagen = [];
  mocks.angelegteItems = [];
  mocks.letzterFilter = null;
});

describe('read_bestiary', () => {
  it('reicht alle Filter durch', () => {
    executeTool('read_bestiary', {
      setting: 'Fantasy', species: 'Ork', combat_role: 'Späher',
      environment: 'Wald', tag: 'leise', difficulty: 'Mittel',
    });
    expect(mocks.letzterFilter).toMatchObject({
      setting: 'Fantasy', species: 'Ork', combatRole: 'Späher',
      environment: 'Wald', tag: 'leise', difficulty: 'Mittel',
    });
  });

  it('fasst eine Vorlage lesbar zusammen', () => {
    const text = executeTool('read_bestiary', {});
    for (const teil of ['Ork-Späher', 'Ork', 'Fantasy', 'Späher', '18 LP', 'Wald', 'leise']) {
      expect(text, `${teil} fehlt`).toContain(teil);
    }
  });

  it('meldet ein leeres Ergebnis verständlich', () => {
    mocks.vorlagen = [];
    expect(executeTool('read_bestiary', {})).toMatch(/Keine Vorlage/);
  });
});

describe('create_enemy_template', () => {
  it('verlangt einen Namen', () => {
    expect(executeTool('create_enemy_template', { name: '  ' })).toMatch(/Fehler/);
    expect(mocks.angelegteVorlagen).toHaveLength(0);
  });

  it('reicht alle Merkmale durch', () => {
    executeTool('create_enemy_template', {
      name: 'Ghul', setting: 'Endzeit', species: 'Untot',
      combat_role: 'Bestie', environment: 'Ruinen', occurrence: 'Horde',
      tags: 'untot, laut', hp: 22, difficulty: 'Schwer',
    });
    expect(mocks.angelegteVorlagen[0]).toMatchObject({
      name: 'Ghul', setting: 'Endzeit', species: 'Untot',
      combat_role: 'Bestie', environment: 'Ruinen', occurrence: 'Horde',
      tags: 'untot, laut', hp: 22, difficulty: 'Schwer',
    });
  });
});

describe('spawn_from_template', () => {
  it('legt ein Exemplar ohne laufende Nummer an', () => {
    executeTool('spawn_from_template', { template_name: 'Ork-Späher' });
    expect(mocks.angelegteNpcs).toHaveLength(1);
    expect(mocks.angelegteNpcs[0].name).toBe('Ork-Späher');
    expect(mocks.angelegteNpcs[0].hp_max).toBe(18);
  });

  it('nummeriert mehrere Exemplare', () => {
    executeTool('spawn_from_template', { template_name: 'Ork-Späher', count: 3 });
    expect(mocks.angelegteNpcs.map((n) => n.name))
      .toEqual(['Ork-Späher 1', 'Ork-Späher 2', 'Ork-Späher 3']);
  });

  it('deckelt die Anzahl', () => {
    // Ein vertipptes LLM darf nicht hunderte Gegner in die Kampagne schreiben.
    executeTool('spawn_from_template', { template_name: 'Ork-Späher', count: 500 });
    expect(mocks.angelegteNpcs).toHaveLength(20);
  });

  it('findet eine Vorlage auch bei ungenauem Namen', () => {
    executeTool('spawn_from_template', { template_name: 'späher' });
    expect(mocks.angelegteNpcs).toHaveLength(1);
  });

  it('meldet eine unbekannte Vorlage, statt etwas zu erfinden', () => {
    const text = executeTool('spawn_from_template', { template_name: 'Drache' });
    expect(text).toMatch(/Keine Vorlage/);
    expect(mocks.angelegteNpcs).toHaveLength(0);
  });
});

describe('Bestätigungspflicht', () => {
  it('stuft die schreibenden Bestiarium-Werkzeuge als bestätigungspflichtig ein', async () => {
    // Sonst legte die KI ungefragt Gegner und Vorlagen an.
    const { WRITE_TOOLS, getToolHumanDescription } = await import('../shared/tools.js');
    expect(WRITE_TOOLS.has('create_enemy_template')).toBe(true);
    expect(WRITE_TOOLS.has('spawn_from_template')).toBe(true);
    expect(WRITE_TOOLS.has('read_bestiary')).toBe(false);

    expect(getToolHumanDescription('create_enemy_template', { name: 'Ghul' }))
      .toContain('Ghul');
    expect(getToolHumanDescription('spawn_from_template', { template_name: 'Ork', count: 4 }))
      .toContain('4x');
  });
});

describe('create_item', () => {
  it('verlangt einen Namen', () => {
    expect(executeTool('create_item', { name: '  ' })).toMatch(/INVALID_ARGS/);
    expect(mocks.angelegteItems).toHaveLength(0);
  });

  it('legt einen Gegenstand mit allen Angaben an', () => {
    executeTool('create_item', {
      name: 'Laterne des Hafenmeisters', category: 'Ausrüstung', rarity: 'Selten',
      description: 'Messing, verrußt.', effect: 'Brennt auch bei Regen.',
      value: '40 Goldstücke', quantity: 2,
    });
    expect(mocks.angelegteItems[0]).toMatchObject({
      name: 'Laterne des Hafenmeisters', category: 'Ausrüstung', rarity: 'Selten',
      description: 'Messing, verrußt.', effect: 'Brennt auch bei Regen.',
      value: '40 Goldstücke', quantity: 2,
    });
  });

  it('fällt bei erfundener Art und Seltenheit auf die bekannten zurück', () => {
    // Ein freier Wert wäre über die Filter der Oberfläche nie wieder
    // auffindbar — der Gegenstand verschwände praktisch.
    executeTool('create_item', { name: 'Ding', category: 'Zauberstab', rarity: 'Legendär' });
    expect(mocks.angelegteItems[0].category).toBe('Ausrüstung');
    expect(mocks.angelegteItems[0].rarity).toBe('Gewöhnlich');
  });

  it('rettet eine unsinnige Anzahl', () => {
    executeTool('create_item', { name: 'A', quantity: -3 });
    expect(mocks.angelegteItems[0].quantity).toBe(1);
    executeTool('create_item', { name: 'B', quantity: 99999 });
    expect(mocks.angelegteItems[1].quantity).toBe(999);
  });

  it('legt keinen Fundort an', () => {
    // Der bräuchte eine Orts-ID, die das Modell nicht kennt.
    executeTool('create_item', { name: 'A' });
    expect(mocks.angelegteItems[0].location_id).toBeNull();
  });

  it('ist bestätigungspflichtig', async () => {
    const { WRITE_TOOLS, getToolHumanDescription } = await import('../shared/tools.js');
    expect(WRITE_TOOLS.has('create_item')).toBe(true);
    expect(getToolHumanDescription('create_item', { name: 'Laterne', quantity: 3 }))
      .toContain('3x');
  });
});

describe('remove_from_inventory', () => {
  beforeEach(() => {
    mocks.figuren = [{ id: 1, name: 'Alrik', inventory: ['Dolch', 'Dolch', 'Dolch des Verräters', 'Seil'] }];
    mocks.charUpdates = [];
  });

  it('entfernt genau ein Exemplar', () => {
    // Vorher filterte ein Teilstring über die ganze Liste: aus diesem
    // Inventar verschwanden beide Dolche UND der Dolch des Verräters.
    executeTool('remove_from_inventory', { character: 'Alrik', item: 'Dolch' });
    expect(mocks.charUpdates[0].data.inventory)
      .toEqual(['Dolch', 'Dolch des Verräters', 'Seil']);
  });

  it('nennt den tatsächlich entfernten Eintrag', () => {
    const text = executeTool('remove_from_inventory', { character: 'Alrik', item: 'verräter' });
    expect(text).toContain('Dolch des Verräters');
    expect(mocks.charUpdates[0].data.inventory).toEqual(['Dolch', 'Dolch', 'Seil']);
  });

  it('meldet, wenn nichts passt, und ändert nichts', () => {
    const text = executeTool('remove_from_inventory', { character: 'Alrik', item: 'Schwert' });
    expect(text).toMatch(/nicht in/);
    expect(mocks.charUpdates).toHaveLength(0);
  });

  it('meldet einen unbekannten Charakter', () => {
    expect(executeTool('remove_from_inventory', { character: 'Niemand', item: 'Dolch' }))
      .toMatch(/nicht gefunden/);
  });
});

describe('add_to_inventory', () => {
  beforeEach(() => {
    mocks.figuren = [{ id: 1, name: 'Alrik', inventory: ['Seil'] }];
    mocks.charUpdates = [];
  });

  it('hängt hinten an', () => {
    executeTool('add_to_inventory', { character: 'Alrik', item: 'Laterne' });
    expect(mocks.charUpdates[0].data.inventory).toEqual(['Seil', 'Laterne']);
  });

  it('weist einen leeren Gegenstand ab', () => {
    // Sonst entstünde eine unsichtbare Zeile im Charakterbogen.
    expect(executeTool('add_to_inventory', { character: 'Alrik', item: '  ' }))
      .toMatch(/INVALID_ARGS/);
    expect(mocks.charUpdates).toHaveLength(0);
  });
});

describe('Zufallstabellen', () => {
  beforeEach(() => {
    mocks.tabellen = [{ id: 1, name: 'Wetter', entries: ['Regen', 'Nebel'] }, { id: 2, name: 'Leer', entries: [] }];
    mocks.angelegteTabellen = [];
    mocks.wuerfe = [];
  });

  it('würfelt auf der Tabelle, auch bei anderer Schreibweise, und schreibt ins Log', () => {
    const antwort = executeTool('roll_random_table', { name: 'wetter' });
    expect(antwort).toMatch(/^Wetter \(W2 → [12]\): \*\*(Regen|Nebel)\*\*$/);
    expect(mocks.wuerfe[0].formula).toBe('W2 · Wetter');
  });

  it('meldet unbekannte und leere Tabellen als Fehler', () => {
    expect(executeTool('roll_random_table', { name: 'Beute' })).toMatch(/NOT_FOUND/);
    expect(executeTool('roll_random_table', { name: 'Leer' })).toMatch(/EMPTY/);
    expect(mocks.wuerfe).toHaveLength(0);
  });

  it('legt nur Tabellen mit Einträgen an und wirft leere Einträge weg', () => {
    expect(executeTool('create_random_table', { name: 'X', entries: ['', '  '] })).toMatch(/INVALID_ARGS/);
    executeTool('create_random_table', { name: ' Gerüchte ', entries: ['A', '', ' B '] });
    expect(mocks.angelegteTabellen).toEqual([{ name: 'Gerüchte', entries: ['A', 'B'] }]);
  });
});

describe('read_character', () => {
  it('nennt die Beziehungen mit Namen und übergeht gelöschte Ziele', () => {
    mocks.figuren = [{ id: 1, name: 'Alrik', skills: '{}', inventory: [],
      relationships: JSON.stringify([{ typ: 'npc', id: 2, text: 'schuldet ihr Geld' }, { typ: 'npc', id: 99, text: 'weg' }]) }];
    expect(executeTool('read_character', { name: 'Alrik' })).toContain('Beziehungen: Bela Krämer (schuldet ihr Geld)');
  });
});

describe('roll_group_check', () => {
  beforeEach(() => {
    mocks.wuerfe = [];
    mocks.figuren = [
      { id: 1, name: 'Alrik', is_player_character: 1, skills: { Handeln: { Wahrnehmung: 60 } } },
      { id: 2, name: 'Bela', is_player_character: 1, skills: {} },
    ];
  });

  it('würfelt für jeden mit dem Skill und nennt, wer ihn nicht hat', () => {
    const antwort = executeTool('roll_group_check', { skill: 'wahrnehmung' });
    expect(antwort).toMatch(/Alrik \(60\): \d+ → \*\*/);
    expect(antwort).toContain('Bela: hat den Skill nicht');
    expect(mocks.wuerfe).toHaveLength(1);
    expect(mocks.wuerfe[0]).toMatchObject({ character_name: 'Alrik', skill_value: 60 });
  });

  it('meldet, wenn niemand den Skill hat', () => {
    expect(executeTool('roll_group_check', { skill: 'Fliegen' })).toMatch(/NOT_FOUND/);
  });
});

describe('Chronik', () => {
  beforeEach(() => { mocks.chronik = []; mocks.meta = {}; });

  it('hält mit laufendem Kalender die Spielwelt-Zeit fest', () => {
    mocks.meta.worldCalendar = JSON.stringify({ enabled: true, minuten: 1440 + 600, wetter: '' });
    expect(executeTool('add_chronicle_entry', { text: 'Der Hafenmeister flieht.' }))
      .toContain('(Tag 2, 10:00 (Mittag))');
    expect(mocks.chronik).toEqual([{ text: 'Der Hafenmeister flieht.', world_minutes: 2040 }]);
  });

  it('hält ohne Kalender ohne Zeit fest und liest die Chronik', () => {
    executeTool('add_chronicle_entry', { text: 'Ein Schuss fällt.' });
    expect(mocks.chronik[0].world_minutes).toBeNull();
    mocks.chronik = [{ text: 'A', world_minutes: 600 }, { text: 'B', world_minutes: null }];
    expect(executeTool('read_chronicle')).toBe('- Tag 1, 10:00 (Mittag): A\n- B');
  });
});

describe('update_character_skill', () => {
  beforeEach(() => {
    mocks.charUpdates = [];
    mocks.figuren = [{ id: 1, name: 'Alrik', inventory: [], skills: { Wissen: { Recherche: 75 }, Handeln: {} } }];
  });

  it('ändert den vorhandenen Skill auch bei anderer Schreibweise', () => {
    // Vorher entstand ein zweiter Skill "recherche" unter Handeln.
    executeTool('update_character_skill', { name: 'Alrik', skill: 'recherche', value: 80 });
    expect(mocks.charUpdates[0].data.skills).toEqual({ Wissen: { Recherche: 80 }, Handeln: {} });
  });

  it('nimmt nur Zahlen von 0 bis 100', () => {
    executeTool('update_character_skill', { name: 'Alrik', skill: 'Recherche', value: '150' });
    expect(mocks.charUpdates[0].data.skills.Wissen.Recherche).toBe(100);
    expect(executeTool('update_character_skill', { name: 'Alrik', skill: 'Recherche', value: 'viel' })).toMatch(/INVALID_ARGS/);
  });
});

describe('link_npc_to_location', () => {
  beforeEach(() => {
    mocks.npcUpdates = [];
    mocks.ortUpdates = [];
    mocks.npcs = [{ id: 2, name: 'Bela', location_id: 10 }];
    mocks.orte = [{ id: 10, name: 'Hafen', linked_npc_ids: [2, 3] }, { id: 11, name: 'Markt', linked_npc_ids: [] }];
  });

  it('nimmt den NSC beim Umzug aus der Liste des alten Ortes', () => {
    // Vorher hing er danach an beiden Orten.
    executeTool('link_npc_to_location', { npc_name: 'Bela', location_name: 'Markt' });
    expect(mocks.npcUpdates).toEqual([{ id: 2, data: { location_id: 11 } }]);
    expect(mocks.ortUpdates).toEqual([
      { id: 10, data: { linked_npc_ids: [3] } },
      { id: 11, data: { linked_npc_ids: [2] } },
    ]);
  });
});

describe('generate_recap', () => {
  it('übergibt die letzten Sitzungen in zeitlicher Reihenfolge', () => {
    // getAllSessions liefert neueste zuerst; "Was bisher geschah" braucht
    // sie chronologisch — vorher stand die jüngste Sitzung vorne.
    mocks.sitzungen = [3, 2, 1].map((n) => ({ session_number: n, summary: `S${n}` }));
    const text = executeTool('generate_recap', { max_sessions: 2 });
    expect(text.indexOf('S2')).toBeLessThan(text.indexOf('S3'));
    expect(text).not.toContain('S1');
    mocks.sitzungen = [];
  });
});

describe('Hinweise', () => {
  it('enthüllt einen Hinweis beim Titel, egal wie geschrieben, und nur einmal', () => {
    mocks.hinweise = [{ id: 4, title: 'Blutiger Handschuh', revealed: 0 }, { id: 5, title: 'Alter Brief', revealed: 1 }];
    mocks.hinweisUpdates = [];
    expect(executeTool('reveal_clue', { title: 'blutiger handschuh' })).toContain('als enthüllt markiert');
    expect(mocks.hinweisUpdates).toEqual([{ id: 4, data: { revealed: true } }]);
    expect(executeTool('reveal_clue', { title: 'Alter Brief' })).toContain('schon enthüllt');
    expect(executeTool('read_clues')).toBe('- [verborgen] Blutiger Handschuh\n- [enthüllt] Alter Brief');
  });
});

describe('update_scene_status', () => {
  it('reicht die Erinnerung beim Aktivieren an die KI weiter', () => {
    mocks.szenen = [{ id: 1, title: 'Der Überfall', status: 'Geplant', reminder: 'Musik wechseln' }];
    expect(executeTool('update_scene_status', { title: 'Der Überfall', status: 'Aktiv' })).toContain('Musik wechseln');
    expect(executeTool('update_scene_status', { title: 'Der Überfall', status: 'Abgeschlossen' })).not.toContain('Musik');
  });
});

describe('Ansehen und Spielerfenster', () => {
  it('ändert das Ansehen geklemmt und warnt bei Feindschaft', () => {
    mocks.fraktionen = [{ id: 3, name: 'Diebesgilde', reputation: -1 }];
    mocks.fraktionUpdates = [];
    expect(executeTool('change_faction_reputation', { name: 'diebesgilde', change: -5 })).toContain('feindlich');
    expect(mocks.fraktionUpdates).toEqual([{ id: 3, data: { reputation: -3 } }]);
    expect(executeTool('change_faction_reputation', { name: 'Gibtsnicht', change: 1 })).toContain('NOT_FOUND');
  });

  it('legt einen Text ins Spielerfenster', () => {
    expect(executeTool('show_to_players', { title: 'Was bisher geschah', text: 'Die Gruppe floh.' })).toContain('gezeigt');
    expect(JSON.parse(mocks.meta.playerHandout)).toMatchObject({ title: 'Was bisher geschah', text: 'Die Gruppe floh.' });
    expect(executeTool('show_to_players', {})).toContain('INVALID_ARGS');
  });
});

describe('create_clue', () => {
  it('legt einen Hinweis an und verknüpft die Szene per Titel', () => {
    mocks.szenen = [{ id: 7, title: 'Der Überfall', status: 'Geplant' }];
    const ergebnis = executeTool('create_clue', { title: 'Siegelring', text: 'Wappen der Gilde', scene_title: 'der überfall', location_name: 'Nirgendwo' });
    expect(mocks.angelegteHinweise.at(-1)).toEqual({ title: 'Siegelring', text: 'Wappen der Gilde', linked_scene_id: 7, linked_location_id: null });
    expect(ergebnis).toContain('Ort "Nirgendwo"');
    expect(executeTool('create_clue', {})).toContain('INVALID_ARGS');
  });
});

describe('Gegenstands-Filter', () => {
  it('lehnt Gegenstände mit ausgeschlossenen Schlagworten ab', () => {
    mocks.meta.itemFilter = JSON.stringify({ ausgeschlossen: ['schusswaffe'] });
    expect(executeTool('create_item', { name: 'Pistole', tags: ['Schusswaffe'] })).toContain('NOT_ALLOWED');
    expect(executeTool('create_item', { name: 'Dolch', tags: ['Nahkampf'] })).toContain('angelegt');
    expect(mocks.angelegteItems.at(-1)).toMatchObject({ name: 'Dolch', tags: ',nahkampf,' });
    delete mocks.meta.itemFilter;
  });
});

describe('NSC-Werte der KI werden geprüft', () => {
  it('create_npc: unbrauchbare LP, Haltung und Kategorie fallen auf Standardwerte', () => {
    executeTool('create_npc', { name: 'Schurke', hp: 'viel', disposition: 'Böse', category: 'Endgegner' });
    expect(mocks.angelegteNpcs.at(-1)).toMatchObject({ hp_current: 10, hp_max: 10, disposition: 'Neutral', category: 'Story-NPC' });
    executeTool('create_npc', { name: 'Ork', hp: '25', disposition: 'Feindlich', category: 'Gegner' });
    expect(mocks.angelegteNpcs.at(-1)).toMatchObject({ hp_current: 25, hp_max: 25, disposition: 'Feindlich', category: 'Gegner' });
  });

  it('update_npc: behält gültige alte Werte und deckelt LP am Maximum', () => {
    mocks.npcs = [{ id: 9, name: 'Wirt', disposition: 'Freundlich', category: 'Statist', hp_current: 8, hp_max: 10 }];
    mocks.npcUpdates = [];
    executeTool('update_npc', { name: 'Wirt', fields: { disposition: 'wütend', hp_current: 50, category: 'Gegner' } });
    expect(mocks.npcUpdates.at(-1)).toEqual({ id: 9, data: { disposition: 'Freundlich', category: 'Gegner', hp_current: 10 } });
  });
});

describe('Den Spielern bekannt', () => {
  it('markiert Unbekannte für die KI und lässt sie per update_npc bekannt machen', () => {
    mocks.npcs = [{ id: 11, name: 'Kultführer', role: 'Anführer', disposition: 'Feindlich', category: 'Gegner', hp_current: 30, hp_max: 30, bekannt: 0 }];
    expect(executeTool('read_npc', { name: 'Kultführer' })).toContain('[der Gruppe unbekannt]');
    mocks.npcUpdates = [];
    executeTool('update_npc', { name: 'Kultführer', fields: { bekannt: 'ja' } });
    expect(mocks.npcUpdates.at(-1)).toEqual({ id: 11, data: { bekannt: 1 } });
  });
});

describe('update_npc: "bekannt" als Text', () => {
  it('"false", "0" und "nein" machen einen NSC nicht bekannt', () => {
    mocks.npcs = [{ id: 12, name: 'Spitzel', role: '', disposition: 'Neutral', category: 'Story', hp_current: 5, hp_max: 5, bekannt: 1 }];
    for (const wert of ['false', '0', 'nein', false, 0]) {
      mocks.npcUpdates = [];
      executeTool('update_npc', { name: 'Spitzel', fields: { bekannt: wert } });
      expect(mocks.npcUpdates.at(-1)).toEqual({ id: 12, data: { bekannt: 0 } });
    }
    executeTool('update_npc', { name: 'Spitzel', fields: { bekannt: 'true' } });
    expect(mocks.npcUpdates.at(-1)).toEqual({ id: 12, data: { bekannt: 1 } });
  });
});

describe('update_character_hp nennt die Folgen nach Regelwerk', () => {
  it('bewusstlos unter 10, bei mehr als 60 auf einmal, tot bei 0', () => {
    mocks.figuren = [{ id: 1, name: 'Alrik', hp_current: 100, hp_max: 100, skills: {} }];
    expect(executeTool('update_character_hp', { name: 'Alrik', change: -61 })).toContain('mehr als 60 LP');
    mocks.figuren = [{ id: 1, name: 'Alrik', hp_current: 15, hp_max: 100, skills: {} }];
    expect(executeTool('update_character_hp', { name: 'Alrik', change: -6 })).toContain('unter 10 LP');
    expect(executeTool('update_character_hp', { name: 'Alrik', change: -15 })).toContain('stirbt');
    expect(executeTool('update_character_hp', { name: 'Alrik', change: -2 })).not.toContain('Regelwerk');
  });
});

describe('create_character hält Fähigkeiten bei 100', () => {
  it('deckelt Werte und verwirft Unsinn', () => {
    mocks.charUpdates = [];
    const vorher = mocks.angelegteCharaktere?.length ?? 0;
    executeTool('create_character', { name: 'Neu', skills: { Handeln: { Klettern: 150, Rennen: 'viel' }, Wissen: { Latein: 40 } } });
    expect(mocks.angelegteCharaktere.at(-1).skills).toEqual({ Handeln: { Klettern: 100, Rennen: 0 }, Wissen: { Latein: 40 }, Soziales: {} });
    expect(mocks.angelegteCharaktere.length).toBe(vorher + 1);
  });
});
