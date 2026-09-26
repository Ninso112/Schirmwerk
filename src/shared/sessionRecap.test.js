import { describe, it, expect } from 'vitest';
import { eintraegeSeit, fasseZusammen, entwurfAusChangelog, protokollGrenze, abendEntwurf } from './sessionRecap.js';

const eintrag = (id, typ, aktion, name, timestamp) => ({
  id, entity_type: typ, action: aktion, timestamp,
  new_value: aktion === 'delete' ? null : JSON.stringify({ name }),
  old_value: aktion === 'delete' ? JSON.stringify({ name }) : null,
});

describe('eintraegeSeit', () => {
  const log = [
    eintrag(3, 'npc', 'create', 'Ghul', '2026-09-03 21:00:00'),
    eintrag(2, 'npc', 'create', 'Bela', '2026-09-02 20:00:00'),
    eintrag(1, 'npc', 'create', 'Alrik', '2026-09-01 19:00:00'),
  ];

  it('dreht die Reihenfolge auf chronologisch', () => {
    // Der Changelog kommt neueste zuerst; ein Protokoll liest sich aber
    // vorwärts.
    expect(eintraegeSeit(log).map((e) => e.id)).toEqual([1, 2, 3]);
  });

  it('nimmt nur, was nach dem Zeitpunkt liegt', () => {
    expect(eintraegeSeit(log, '2026-09-02 20:00:00').map((e) => e.id)).toEqual([3]);
  });

  it('nimmt alles, wenn kein Zeitpunkt angegeben ist', () => {
    expect(eintraegeSeit(log, null)).toHaveLength(3);
    expect(eintraegeSeit(log, 'kein Datum')).toHaveLength(3);
  });

  it('behält Einträge ohne lesbaren Zeitstempel', () => {
    // Lieber zu viel im Entwurf als etwas verschwiegen.
    const kaputt = [{ id: 9, entity_type: 'npc', action: 'create', timestamp: null }];
    expect(eintraegeSeit(kaputt, '2026-09-02 20:00:00')).toHaveLength(1);
  });

  it('verkraftet Unfug', () => {
    expect(eintraegeSeit(null)).toEqual([]);
    expect(eintraegeSeit(undefined, '2026-01-01')).toEqual([]);
  });
});

describe('fasseZusammen', () => {
  it('gruppiert nach Typ und Aktion', () => {
    const zeilen = fasseZusammen([
      eintrag(1, 'npc', 'create', 'Ghul'),
      eintrag(2, 'npc', 'create', 'Plünderer'),
      eintrag(3, 'scene', 'update', 'Der Hafen bei Nacht'),
    ]);
    expect(zeilen).toContain('NSCs angelegt: Ghul, Plünderer');
    expect(zeilen).toContain('Szene geändert: Der Hafen bei Nacht');
  });

  it('bildet die Mehrzahl richtig und kennt Plot-Hooks', () => {
    const zeilen = fasseZusammen([
      eintrag(1, 'scene', 'create', 'Gruft'), eintrag(2, 'scene', 'create', 'Hafen'),
      eintrag(3, 'item', 'create', 'Seil'), eintrag(4, 'item', 'create', 'Laterne'),
      { id: 5, entity_type: 'plot_hook', action: 'create', new_value: JSON.stringify({ description: 'Wer schrieb den Brief?' }) },
    ]);
    expect(zeilen).toEqual(['Szenen angelegt: Gruft, Hafen', 'Gegenstände angelegt: Seil, Laterne', 'Plot-Hook angelegt: Wer schrieb den Brief?']);
  });

  it('lässt zurückgenommene KI-Änderungen weg', () => {
    expect(fasseZusammen([{ ...eintrag(1, 'npc', 'create', 'Ghul'), source: 'ki:abc:zurueck' }])).toEqual([]);
  });

  it('nennt jeden Namen nur einmal', () => {
    // Drei LP-Änderungen an derselben Figur sind eine Zeile, nicht drei.
    const zeilen = fasseZusammen([
      eintrag(1, 'character', 'update', 'Alrik'),
      eintrag(2, 'character', 'update', 'Alrik'),
      eintrag(3, 'character', 'update', 'Alrik'),
    ]);
    expect(zeilen).toEqual(['Charakter geändert: Alrik']);
  });

  it('liest den Namen bei einer Löschung aus dem alten Wert', () => {
    expect(fasseZusammen([eintrag(1, 'item', 'delete', 'Laterne')]))
      .toEqual(['Gegenstand gelöscht: Laterne']);
  });

  it('nimmt auch title statt name', () => {
    expect(fasseZusammen([{
      id: 1, entity_type: 'quest', action: 'create',
      new_value: JSON.stringify({ title: 'Den Brief entschlüsseln' }),
    }])).toEqual(['Quest angelegt: Den Brief entschlüsseln']);
  });

  it('überspringt Einträge ohne brauchbaren Namen', () => {
    expect(fasseZusammen([
      { id: 1, entity_type: 'npc', action: 'create', new_value: '{}' },
      { id: 2, entity_type: 'npc', action: 'create', new_value: 'kein json' },
    ])).toEqual([]);
  });

  it('überspringt unbekannte Aktionen', () => {
    expect(fasseZusammen([eintrag(1, 'npc', 'irgendwas', 'Ghul')])).toEqual([]);
  });

  it('verkraftet Unfug', () => {
    expect(fasseZusammen(null)).toEqual([]);
    expect(fasseZusammen([null, undefined, 7])).toEqual([]);
  });
});

describe('entwurfAusChangelog', () => {
  const sessions = [
    { id: 1, session_number: 1, date: '2026-08-01', created_at: '2026-08-01 22:00:00',
      players_present: ['Anna', 'Bob'] },
    { id: 2, session_number: 2, date: '2026-08-15', created_at: '2026-08-15 22:00:00',
      players_present: ['Anna', 'Bob', 'Cara'] },
  ];

  const log = [
    eintrag(3, 'npc', 'create', 'Ghul', '2026-08-20 20:00:00'),
    eintrag(2, 'npc', 'create', 'Bela', '2026-08-10 20:00:00'),
    eintrag(1, 'npc', 'create', 'Alrik', '2026-08-01 20:00:00'),
  ];

  it('zählt die Sitzungsnummer hoch', () => {
    expect(entwurfAusChangelog(sessions, log).session_number).toBe(3);
  });

  it('beginnt bei 1, wenn es noch keine Sitzung gibt', () => {
    expect(entwurfAusChangelog([], log).session_number).toBe(1);
  });

  it('nimmt nur, was seit der letzten Sitzung passiert ist', () => {
    // Ohne diese Grenze stünde bei jeder Sitzung noch einmal alles aus
    // den vorherigen im Entwurf.
    const entwurf = entwurfAusChangelog(sessions, log);
    expect(entwurf.summary).toContain('Ghul');
    expect(entwurf.summary).not.toContain('Bela');
    expect(entwurf.summary).not.toContain('Alrik');
  });

  it('übernimmt die Runde der letzten Sitzung', () => {
    expect(entwurfAusChangelog(sessions, log).players_present).toEqual(['Anna', 'Bob', 'Cara']);
  });

  it('kopiert die Spielerliste, statt sie zu teilen', () => {
    // Sonst änderte ein Bearbeiten des Entwurfs die alte Sitzung mit.
    const entwurf = entwurfAusChangelog(sessions, log);
    entwurf.players_present.push('Dora');
    expect(sessions[1].players_present).toEqual(['Anna', 'Bob', 'Cara']);
  });

  it('meldet, wie viele Zeilen aus dem Protokoll stammen', () => {
    expect(entwurfAusChangelog(sessions, log).ausProtokoll).toBe(1);
    expect(entwurfAusChangelog(sessions, []).ausProtokoll).toBe(0);
  });

  it('lässt Entscheidungen und Cliffhanger leer', () => {
    // Die stehen nicht im Protokoll — die weiss nur die Spielleitung.
    const entwurf = entwurfAusChangelog(sessions, log);
    expect(entwurf.decisions).toBe('');
    expect(entwurf.cliffhanger).toBe('');
  });

  it('setzt das heutige Datum', () => {
    expect(entwurfAusChangelog([], [], '2026-09-04').date).toBe('2026-09-04');
    expect(entwurfAusChangelog([], []).date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('protokollGrenze', () => {
  it('nimmt die ID des jüngsten Sitzungs-Eintrags', () => {
    // Über die ID statt über die Zeit: SQLite-Zeitstempel lösen nur auf
    // Sekunden auf. Alles, was in derselben Sekunde wie die Sitzung
    // passiert, fiele bei einem Zeitvergleich unter den Tisch.
    expect(protokollGrenze([
      { id: 7, entity_type: 'npc', action: 'create' },
      { id: 5, entity_type: 'session', action: 'create' },
      { id: 2, entity_type: 'session', action: 'create' },
    ])).toEqual({ id: 5 });
  });

  it('fällt auf die Zeit zurück, wenn kein Sitzungs-Eintrag mehr da ist', () => {
    // Der Changelog ist gedeckelt; irgendwann fällt der Eintrag hinten raus.
    expect(protokollGrenze([{ id: 1, entity_type: 'npc', action: 'create' }]))
      .toEqual({ seit: null });
    expect(protokollGrenze([])).toEqual({ seit: null });
  });
});

describe('Grenze in der Praxis', () => {
  it('nimmt mit, was in derselben Sekunde wie die Sitzung passiert', () => {
    // Genau der Fall, der beim Prüfen gegen die echte Datenbank auffiel:
    // Sitzung anlegen und weiterspielen innerhalb einer Sekunde.
    const gleicheSekunde = '2026-09-03 22:00:00';
    const log = [
      { id: 3, entity_type: 'npc', action: 'create', timestamp: gleicheSekunde,
        new_value: '{"name":"Plünderer"}' },
      { id: 2, entity_type: 'session', action: 'create', timestamp: gleicheSekunde,
        new_value: '{"name":"Sitzung 1"}' },
      { id: 1, entity_type: 'npc', action: 'create', timestamp: gleicheSekunde,
        new_value: '{"name":"Ghul"}' },
    ];
    const sessions = [{ session_number: 1, created_at: gleicheSekunde }];

    const entwurf = entwurfAusChangelog(sessions, log);
    expect(entwurf.summary).toContain('Plünderer');
    expect(entwurf.summary).not.toContain('Ghul');
  });

  it('führt die Sitzung selbst nicht als Ereignis auf', () => {
    // Sie ist der Eintrag, mit dem der Abend festgehalten wird.
    const log = [
      { id: 2, entity_type: 'session', action: 'create', new_value: '{"name":"Sitzung 2"}' },
      { id: 1, entity_type: 'npc', action: 'create', new_value: '{"name":"Ghul"}' },
    ];
    expect(fasseZusammen(log).join(' ')).not.toMatch(/Sitzung/);
  });
});

describe('abendEntwurf', () => {
  const t = (k, p) => (p ? `${k}${JSON.stringify(p)}` : k);
  it('ergänzt Chronik und Würfelbilanz des Abends, nicht die von früher', () => {
    const entwurf = abendEntwurf({
      sessions: [{ session_number: 3, created_at: '2026-09-01 22:00:00' }],
      changelog: [],
      chronik: [
        { text: 'Alt', created_at: '2026-08-30 20:00:00' },
        { text: 'Der Hafenmeister flieht.', created_at: '2026-09-24 20:00:00' },
      ],
      wuerfe: [
        { outcome: 'Kritischer Erfolg', timestamp: '2026-09-24 20:10:00' },
        { outcome: 'Erfolg', timestamp: '2026-09-24 20:20:00' },
        { outcome: 'Kritischer Misserfolg', timestamp: '2026-08-01 20:00:00' },
      ],
      t,
      heute: '2026-09-24',
    });
    expect(entwurf.session_number).toBe(4);
    expect(entwurf.summary).toContain('- Der Hafenmeister flieht.');
    expect(entwurf.summary).not.toContain('Alt');
    expect(entwurf.summary).toContain('eveningDice{"n":2,"gold":1,"schwarz":0}');
  });
});

describe('Schnellnotizen im Entwurf', () => {
  it('übernimmt ihren Text statt "Notiz angelegt"', () => {
    const notiz = (id, content, folder) => ({
      id, entity_type: 'note', action: 'create', timestamp: '2026-09-25 20:00:00',
      new_value: JSON.stringify({ title: content.slice(0, 10), content, folder }),
    });
    const { summary } = entwurfAusChangelog([], [
      notiz(3, '20:14 — Bela hat den Ring eingesteckt', 'Schnellnotizen'),
      notiz(2, 'Plan für später', 'Allgemein'),
    ], '2026-09-25');
    expect(summary).toContain('Schnellnotizen:\n- 20:14 — Bela hat den Ring eingesteckt');
    expect(summary).toContain('Notiz angelegt: Plan für s');
    expect(summary).not.toContain('Notiz angelegt: 20:14');
  });
});
