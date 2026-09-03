import { describe, it, expect, vi, beforeEach } from 'vitest';

// Die Bestiarium-Werkzeuge gegen eine Attrappe der Datenbank. Geprüft
// wird, was das LLM tatsächlich auslöst — nicht, ob SQLite funktioniert.
const mocks = vi.hoisted(() => ({ vorlagen: [], angelegteNpcs: [], angelegteVorlagen: [], letzterFilter: null }));

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/schirmwerk-tooltest' } }));

vi.mock('./database.js', () => ({
  getDb: () => { throw new Error('nicht benötigt'); },
  appendDiceLog: () => {},
  getAllCharacters: () => [],
  createCharacter: () => 1,
  updateCharacter: () => {},
  getAllNpcs: () => [],
  createNpc: (daten) => { mocks.angelegteNpcs.push(daten); return mocks.angelegteNpcs.length; },
  updateNpc: () => {},
  deleteNpc: () => {},
  getAllSessions: () => [],
  createSession: () => 1,
  createNote: () => 1,
  updateLocation: () => {},
  getAllItems: () => [],
  listTemplates: (filter) => {
    mocks.letzterFilter = filter;
    if (!filter?.suche) return mocks.vorlagen;
    const q = String(filter.suche).toLowerCase();
    return mocks.vorlagen.filter((v) => v.name.toLowerCase().includes(q));
  },
  createTemplate: (daten) => { mocks.angelegteVorlagen.push(daten); return 1; },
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
