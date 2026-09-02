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
    'locations:getAll': [{ id: 4, name: 'Ravenna', type: 'Stadt', description: 'Freie Hafenstadt' }],
    'story:getAll': [
      { id: 5, title: 'Der Hafen bei Nacht', act: 1, chapter: 2, status: 'Aktiv', sort_order: 0 },
    ],
    'sessions:getAll': [
      { id: 6, session_number: 3, date: '2026-08-01', summary: 'Der Brief tauchte auf.',
        cliffhanger: 'Ein Schuss fällt.' },
    ],
    'quests:getAll': [{ id: 7, title: 'Den Brief entschlüsseln', status: 'Aktiv', priority: 'Kritisch' }],
    'plotHooks:getAll': [{ id: 8, description: 'Wer bezahlt den Grauen?', resolved: 0 }],
    'diceLog:list': [],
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
      on: () => () => {},
      once: () => {},
    },
  };
}
