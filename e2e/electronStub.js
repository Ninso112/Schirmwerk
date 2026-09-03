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

  window.electron = {
    app: { getVersion: () => Promise.resolve('0.1.0') },
    settings: {
      get: () => Promise.resolve(daten['settings:get']),
      set: (p) => Promise.resolve(p),
      testConnection: () => Promise.resolve({ ok: true }),
    },
    ipc: {
      invoke: (kanal) => (kanal in daten ? Promise.resolve(daten[kanal]) : leer()),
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
