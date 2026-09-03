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
    'settings:get': { api: {}, ui: { theme: 'dark', palette: 'standard', fontSize: 13 } },
    'app:getVersion': '0.1.0',
    'characters:getAll': [
      { id: 1, name: 'Alrik Sonnenschild', profession: 'Detektiv', hp_current: 8, hp_max: 12,
        skills: { Wissen: { Recherche: 75 } }, inventory: [] },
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
        marker_x: 0.25, marker_y: 0.4,
        // Darf in der Spieleransicht NIE auftauchen:
        secrets: 'GEHEIM-ORT: Unter dem Markt liegt die Krypta.' },
    ],
    // Gemerkter Kartenpfad: ohne ihn rendert MapTab nur den Leerzustand
    // und die Marker tauchen gar nicht erst im DOM auf.
    'meta:get': '/tmp/schirmwerk-testkarte.png',
    'story:getAll': [
      { id: 5, title: 'Der Hafen bei Nacht', act: 1, chapter: 2, status: 'Aktiv', sort_order: 0,
        description: 'Nebel liegt über den Kaimauern.',
        // Darf in der Spieleransicht NIE auftauchen:
        dm_notes: 'GEHEIM-SZENE: Der Hafenmeister ist der Mörder.' },
    ],
    'sessions:getAll': [
      { id: 6, session_number: 3, date: '2026-08-01', summary: 'Der Brief tauchte auf.',
        cliffhanger: 'Ein Schuss fällt.' },
    ],
    'quests:getAll': [{ id: 7, title: 'Den Brief entschlüsseln', status: 'Aktiv', priority: 'Kritisch' }],
    'plotHooks:getAll': [{ id: 8, description: 'Wer bezahlt den Grauen?', resolved: 0 }],
    'diceLog:list': [],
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
      difficulty: 'Mittel', description: 'Leise für seine Grösse.', specials: '', skills: {}, attacks: [] },
    { id: 2, name: 'Ork-Häuptling', setting: 'Fantasy', species: 'Ork', hp: 30,
      difficulty: 'Schwer', description: '', specials: '', skills: {}, attacks: [] },
    { id: 3, name: 'Stadtwache', setting: 'Fantasy', species: 'Mensch', hp: 14,
      difficulty: 'Leicht', description: '', specials: '', skills: {}, attacks: [] },
    { id: 4, name: 'Plünderer', setting: 'Endzeit', species: 'Mensch', hp: 12,
      difficulty: 'Leicht', description: 'Rostige Machete.', specials: '', skills: {}, attacks: [] },
    { id: 5, name: 'Ghul', setting: 'Endzeit', species: 'Untot', hp: 22,
      difficulty: 'Mittel', description: '', specials: '', skills: {}, attacks: [] },
  ];

  const bestiarium = (filter = {}) => vorlagen.filter((v) => {
    if (filter.setting && filter.setting !== 'Alle' && v.setting !== filter.setting) return false;
    if (filter.species && filter.species !== 'Alle' && v.species !== filter.species) return false;
    if (filter.difficulty && filter.difficulty !== 'Alle' && v.difficulty !== filter.difficulty) return false;
    const q = (filter.suche || '').trim().toLowerCase();
    if (q && !`${v.name} ${v.description}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const facetten = () => ({
    settings: [...new Set(vorlagen.map((v) => v.setting))].sort()
      .map((wert) => ({ setting: wert, anzahl: vorlagen.filter((v) => v.setting === wert).length })),
    species: [...new Set(vorlagen.map((v) => v.species))].sort()
      .map((wert) => ({ species: wert, anzahl: vorlagen.filter((v) => v.species === wert).length })),
  });

  window.electron = {
    app: { getVersion: () => Promise.resolve('0.1.0') },
    settings: {
      get: () => Promise.resolve(daten['settings:get']),
      set: (p) => Promise.resolve(p),
      testConnection: () => Promise.resolve({ ok: true }),
    },
    ipc: {
      invoke: (kanal, arg) => {
        if (kanal === 'bestiary:list') return Promise.resolve(bestiarium(arg));
        if (kanal === 'bestiary:facets') return Promise.resolve(facetten());
        return kanal in daten ? Promise.resolve(daten[kanal]) : leer();
      },
      send: () => {},
      on: (kanal, listener) => {
        (listeners[kanal] ||= []).push(listener);
        return () => {
          listeners[kanal] = (listeners[kanal] || []).filter((l) => l !== listener);
        };
      },
      once: () => {},
    },
  };
}
