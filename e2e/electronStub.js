// Ersetzt die Context Bridge fuer die Browser-Tests.
//
// Der Renderer prueft beim Start auf window.electron und ersetzt den
// kompletten #root durch einen Hinweis, wenn es fehlt. Ohne diesen Stub
// testen die Smoke-Tests also nur diese Fehlermeldung — und verlieren die
// App mitten im Testlauf ("element was detached from the DOM").
//
// Die Funktion wird per page.addInitScript ausgefuehrt, also bevor
// irgendein Modul der App laeuft.

export function installElectronStub() {
  const leer = () => Promise.resolve([]);
  const listeners = {};

  // Erlaubt Tests, ein Main-Prozess-Event nachzustellen. Wichtig: Electron
  // ruft Listener als (event, ...args) auf — genau diese Signatur muss der
  // Stub nachbilden, sonst gehen Fehler im Listener-Code unbemerkt durch.
  window.__schirmwerkEmit = (channel, ...args) => {
    const event = { sender: {}, senderId: 0, ports: [] };
    (listeners[channel] || []).forEach((l) => l(event, ...args));
  };

  const daten = {
    'settings:get': {
      api: {},
      // playerPortraits steuert die Bilder im Spieler-Fenster. Die Tests
      // schalten es je Fall selbst um.
      ui: { theme: 'dark', palette: 'standard', fontSize: 13, playerPortraits: false },
    },
    'characters:getAll': [
      { id: 1, name: 'Alrik Sonnenschild', profession: 'Detektiv', hp_current: 8, hp_max: 12,
        skills: { Wissen: { Recherche: 75 } },
        inventory: ['Laterne des Hafenmeisters', 'Zwei Kupfermünzen'] },
      { id: 9, name: 'Bela Wagemut', profession: 'Söldnerin', hp_current: 14, hp_max: 14,
        skills: {}, inventory: [] },
    ],
    'npcs:getAll': [
      { id: 2, name: 'Bela Krämer', role: 'Händlerin', category: 'Story-NPC',
        disposition: 'Freundlich', hp_current: 5, hp_max: 5, faction: 'Krämergilde' },
    ],
    'items:getAll': [
      { id: 3, name: 'Laterne des Hafenmeisters', category: 'Ausrüstung', rarity: 'Selten',
        quantity: 1, value: '40 Goldstücke', description: 'Messing, verrußt.',
        effect: 'Brennt auch bei Regen.', location_id: null, notes: '' },
    ],
    'locations:getAll': [
      { id: 4, name: 'Ravenna', type: 'Stadt', description: 'Freie Hafenstadt',
        marker_x: 0.25, marker_y: 0.4, map_id: 1, bekannt: 1,
        // Darf in der Spieleransicht NIE auftauchen:
        secrets: 'GEHEIM-ORT: Unter dem Markt liegt die Krypta.' },
      // Der Gruppe unbekannt: kein Marker auf der Spielerkarte.
      { id: 6, name: 'GEHEIM-VERSTECK', type: 'Versteck', marker_x: 0.7, marker_y: 0.6, map_id: 1, bekannt: 0 },
    ],
    'story:getAll': [
      { id: 5, title: 'Der Hafen bei Nacht', act: 1, chapter: 2, status: 'Aktiv', sort_order: 0,
        description: 'Nebel liegt über den Kaimauern.',
        // Darf in der Spieleransicht NIE auftauchen:
        dm_notes: 'GEHEIM-SZENE: Der Hafenmeister ist der Mörder.' },
      { id: 9, title: 'Die Lagerhalle', act: 1, chapter: 2, status: 'Geplant', sort_order: 1,
        linked_npc_ids: [2], linked_location_id: 4 },
    ],
    'notes:getAll': [{ id: 11, title: 'Der Hafenmeister', folder: 'Allgemein', content: 'Verdächtig.', tags: [] }],
    'sessions:getAll': [
      { id: 6, session_number: 3, date: '2026-08-01', created_at: '2026-08-01 22:00:00',
        players_present: ['Anna', 'Bob'], summary: 'Der Brief tauchte auf.',
        cliffhanger: 'Ein Schuss fällt.' },
    ],
    'quests:getAll': [
      { id: 7, title: 'Den Brief entschlüsseln', status: 'Aktiv', priority: 'Kritisch' },
      { id: 8, title: 'Den Fährmann bezahlen', status: 'Aktiv', priority: 'Normal' },
    ],
    'plotHooks:getAll': [{ id: 8, description: 'Wer bezahlt den Grauen?', resolved: 0 }],
    'factions:getAll': [
      { id: 12, name: 'Krämergilde', alignment: 'Neutral', related_npc_ids: [2] },
    ],
    'diceLog:list': [],
    'randomTables:getAll': [
      { id: 1, name: 'Wetter', entries: ['Nieselregen', 'Seenebel'] },
    ],
    // Aenderungsprotokoll fuer den Sitzungs-Entwurf. Die letzte Sitzung
    // liegt am 2026-08-01; nur was danach kam, gehoert in den Entwurf.
    'changelog:getAll': [
      { id: 3, entity_type: 'npc', action: 'create', timestamp: '2026-08-20 20:00:00',
        new_value: '{"name":"Ghul"}' },
      { id: 2, entity_type: 'scene', action: 'update', timestamp: '2026-08-19 21:00:00',
        new_value: '{"title":"Der Hafen bei Nacht"}' },
      { id: 1, entity_type: 'npc', action: 'create', timestamp: '2026-07-01 20:00:00',
        new_value: '{"name":"Uralter Zeuge"}' },
    ],
    'campaign:list': ['default', 'Ravenna'],
    'campaign:getActive': 'Ravenna',
    'combat:load': {
      phase: 'combat', round: 2, currentTurnIndex: 0, combatLog: [],
      participants: [
        { id: 1, isPlayer: true, name: 'Alrik Sonnenschild', hp_current: 8, hp_max: 12, statusEffects: [] },
        { id: 2, isPlayer: false, name: 'Hafenschläger', hp_current: 3, hp_max: 20, statusEffects: [] },
      ],
    },
  };

  // Bestiarium: der Stub filtert selbst, damit die Tests die
  // Filterleiste der Oberflaeche pruefen koennen statt nur ihr Aussehen.
  const vorlagen = [
    { id: 1, name: 'Ork-Späher', setting: 'Fantasy', species: 'Ork', hp: 18,
      combat_role: 'Späher', environment: 'Wald', occurrence: 'Kleine Gruppe', tags: ',leise,',
      difficulty: 'Mittel', description: 'Leise für seine Grösse.', specials: '', skills: {}, attacks: [] },
    { id: 2, name: 'Ork-Häuptling', setting: 'Fantasy', species: 'Ork', hp: 30,
      combat_role: 'Anführer', environment: 'Wald', occurrence: 'Einzelgänger', tags: ',brüllt,',
      difficulty: 'Schwer', description: '', specials: '', skills: {}, attacks: [] },
    { id: 3, name: 'Stadtwache', setting: 'Fantasy', species: 'Mensch', hp: 14,
      combat_role: 'Nahkämpfer', environment: 'Stadt', occurrence: 'Kleine Gruppe', tags: '',
      difficulty: 'Leicht', description: '', specials: '', skills: {}, attacks: [] },
    { id: 4, name: 'Plünderer', setting: 'Endzeit', species: 'Mensch', hp: 12,
      combat_role: 'Handlanger', environment: 'Ödland', occurrence: 'Rudel', tags: ',laut,',
      difficulty: 'Leicht', description: 'Rostige Machete.', specials: '', skills: {}, attacks: [] },
    { id: 5, name: 'Ghul', setting: 'Endzeit', species: 'Untot', hp: 22,
      combat_role: 'Bestie', environment: 'Ruinen', occurrence: 'Horde', tags: ',untot,laut,',
      difficulty: 'Mittel', description: '', specials: '', skills: {}, attacks: [] },
  ];

  const bestiarium = (filter = {}) => vorlagen.filter((v) => {
    const gleich = (feld, spalte) =>
      !filter[feld] || filter[feld] === 'Alle' || v[spalte] === filter[feld];
    if (!gleich('setting', 'setting')) return false;
    if (!gleich('species', 'species')) return false;
    if (!gleich('combatRole', 'combat_role')) return false;
    if (!gleich('environment', 'environment')) return false;
    if (!gleich('occurrence', 'occurrence')) return false;
    if (!gleich('difficulty', 'difficulty')) return false;
    if (filter.tag && filter.tag !== 'Alle' && !String(v.tags).includes(`,${filter.tag},`)) return false;
    const q = (filter.suche || '').trim().toLowerCase();
    if (q && !`${v.name} ${v.description} ${v.tags}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const facette = (spalte) => [...new Set(vorlagen.map((v) => v[spalte]))].sort()
    .map((wert) => ({ wert, anzahl: vorlagen.filter((v) => v[spalte] === wert).length }));

  const facetten = () => {
    const tagZaehler = {};
    for (const v of vorlagen) {
      for (const tag of String(v.tags).split(',').map((x) => x.trim()).filter(Boolean)) {
        tagZaehler[tag] = (tagZaehler[tag] || 0) + 1;
      }
    }
    return {
      settings: facette('setting'),
      species: facette('species'),
      combatRoles: facette('combat_role'),
      environments: facette('environment'),
      occurrences: facette('occurrence'),
      tags: Object.entries(tagZaehler).sort().map(([wert, anzahl]) => ({ wert, anzahl })),
    };
  };

  // Eine Chat-Anfrage, die nie antwortet — der Fall, fuer den es den
  // Abbrechen-Knopf gibt.
  // Für Tests, die eine Änderung von aussen (KI, Undo) nachstellen.
  window.__schirmwerkDaten = daten;
  window.__schirmwerkAbbrueche = [];
  // Ein winziges gueltiges PNG als Portraet — nur Alrik hat eines.
  const TESTBILD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  window.__schirmwerkPortraits = { 'character:1': TESTBILD };

  // Vom Encounter-Baukasten angelegte Gegner mitzaehlen.
  window.__schirmwerkAngelegt = [];
  // Aushaendigen an eine Spielfigur.
  window.__schirmwerkCharUpdates = [];
  // Was zuletzt an die Spieler geschickt wurde.
  window.__schirmwerkHandout = null;
  // Karten der Kampagne. Ohne Karte rendert MapTab nur den Leerzustand
  // und die Marker tauchen gar nicht erst im DOM auf. Tests können die
  // Liste vor dem Laden ersetzen (z.B. mit Nebel).
  window.__schirmwerkKarten = window.__schirmwerkKarten || [
    { id: 1, name: 'Hafen', image_path: '/tmp/schirmwerk-testkarte.png', fog: '' },
    { id: 2, name: 'Kanalisation', image_path: '/tmp/schirmwerk-kanal.png', fog: '' },
  ];
  window.__schirmwerkAktiveKarte = '1';
  // Übrige Meta-Schlüssel (z.B. der Spielwelt-Kalender).
  window.__schirmwerkMeta = {};
  // Per Drag-and-Drop gespeicherte Reihenfolgen: [kanal, ids].
  window.__schirmwerkReihenfolgen = [];
  // Übrige Schreibzugriffe (create/update/delete): [kanal, nutzlast].
  window.__schirmwerkSchreibvorgaenge = [];
  // Undo/Redo über die Tastatur: [kanal, changelog-id].
  window.__schirmwerkVerlauf = [];
  // Wie oft welcher Kanal gelesen wurde.
  window.__schirmwerkAbfragen = {};

  window.electron = {
    ipc: {
      invoke: (kanal, arg) => {
        window.__schirmwerkAbfragen[kanal] = (window.__schirmwerkAbfragen[kanal] || 0) + 1;
        if (kanal === 'bestiary:list') return Promise.resolve(bestiarium(arg));
        if (kanal === 'maps:getAll') return Promise.resolve(window.__schirmwerkKarten);
        if (kanal === 'bestiary:facets') return Promise.resolve(facetten());
        if (kanal === 'portrait:getMany') {
          const treffer = {};
          for (const e of arg || []) {
            const bild = window.__schirmwerkPortraits[`${e.type}:${e.id}`];
            if (bild) treffer[`${e.type}:${e.id}`] = bild;
          }
          return Promise.resolve(treffer);
        }
        if (kanal === 'portrait:get') {
          return Promise.resolve(window.__schirmwerkPortraits[`${arg.type}:${arg.id}`] ?? null);
        }
        if (kanal === 'portrait:delete') {
          delete window.__schirmwerkPortraits[`${arg.type}:${arg.id}`];
          return Promise.resolve({ ok: true });
        }
        if (kanal === 'portrait:copy') return Promise.resolve({ ok: true });
        if (kanal === 'chat:sendMessage') return new Promise(() => {});
        if (kanal === 'chat:abort') {
          window.__schirmwerkAbbrueche.push(arg);
          return Promise.resolve({ ok: true });
        }
        if (kanal.endsWith(':reorder')) {
          window.__schirmwerkReihenfolgen.push([kanal, arg]);
          return Promise.resolve();
        }
        if (kanal === 'characters:update') {
          window.__schirmwerkCharUpdates.push(arg);
          return Promise.resolve(arg?.id);
        }
        if (kanal === 'npcs:create') {
          window.__schirmwerkAngelegt.push(arg);
          return Promise.resolve(1000 + window.__schirmwerkAngelegt.length);
        }
        if (kanal === 'changelog:undo' || kanal === 'changelog:redo') {
          window.__schirmwerkVerlauf.push([kanal, arg]);
          return Promise.resolve({ ok: true });
        }
        if (/:(create|update|delete)$/.test(kanal)) {
          window.__schirmwerkSchreibvorgaenge.push([kanal, arg]);
          return Promise.resolve(kanal.endsWith(':create') ? 500 + window.__schirmwerkSchreibvorgaenge.length : 1);
        }
        if (kanal === 'meta:set') {
          if (arg?.key === 'playerHandout') window.__schirmwerkHandout = arg.value;
          if (arg?.key === 'activeMapId') window.__schirmwerkAktiveKarte = arg.value;
          window.__schirmwerkMeta[arg?.key] = arg?.value;
          return Promise.resolve(arg?.value ?? '');
        }
        if (kanal === 'meta:get') {
          if (arg === 'playerHandout') return Promise.resolve(window.__schirmwerkHandout ?? '');
          if (arg === 'activeMapId') return Promise.resolve(window.__schirmwerkAktiveKarte);
          return Promise.resolve(window.__schirmwerkMeta[arg] ?? null);
        }
        return kanal in daten ? Promise.resolve(daten[kanal]) : leer();
      },
      on: (kanal, listener) => {
        (listeners[kanal] ||= []).push(listener);
        return () => {
          listeners[kanal] = (listeners[kanal] || []).filter((l) => l !== listener);
        };
      },
    },
  };
}
