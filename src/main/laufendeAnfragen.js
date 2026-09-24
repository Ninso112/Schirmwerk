// Laufende KI-Anfragen, damit sie sich abbrechen lassen: einzeln vom
// Renderer (Abbrechen-Knopf) oder alle beim Kampagnenwechsel. Ohne
// Letzteres liefen Werkzeuge einer Antwort nach dem Wechsel gegen die
// NEUE Kampagne weiter, und die Antwort landete in deren Verlauf.

const anfragen = new Map();

export function registriereAnfrage(requestId) {
  const controller = new AbortController();
  anfragen.set(requestId, controller);
  return controller;
}

export function beendeAnfrage(requestId) {
  anfragen.delete(requestId);
}

/** @returns {boolean} ob es die Anfrage (noch) gab */
export function brecheAnfrageAb(requestId) {
  const controller = anfragen.get(requestId);
  controller?.abort();
  return Boolean(controller);
}

export function brecheAlleAnfragenAb() {
  for (const controller of anfragen.values()) controller.abort();
}
