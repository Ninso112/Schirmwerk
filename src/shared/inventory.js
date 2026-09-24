// Brücke zwischen dem Gegenstands-Katalog des Abenteuers und dem
// Inventar einer Spielfigur.
//
// Beide bleiben, was sie sind: der Katalog ist eine Tabelle, das Inventar
// eine Liste von Namen im Charakterbogen. Ein Umbau auf verknüpfte IDs
// hiesse, ein gewachsenes Format zu migrieren und die KI-Werkzeuge
// add_to_inventory/remove_from_inventory mitzuziehen — für den einen
// Zweck, den es tatsächlich gibt: einen Gegenstand aushändigen, ohne ihn
// zweimal zu tippen. Deshalb wird über den Namen zugeordnet.

/**
 * Vergleichsform eines Namens: Gross-/Kleinschreibung und doppelte
 * Leerzeichen sollen keinen Unterschied machen. "Laterne  des
 * Hafenmeisters" ist derselbe Gegenstand wie "laterne des hafenmeisters".
 */
export function vergleichsName(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Sucht den Katalog-Eintrag zu einem Inventar-Namen.
 * @returns {object|null} Der Gegenstand oder null, wenn er nur im
 *   Inventar steht — etwa, weil er von Hand eingetippt wurde.
 */
export function findeImKatalog(name, items) {
  const gesucht = vergleichsName(name);
  if (!gesucht || !Array.isArray(items)) return null;
  return items.find((i) => vergleichsName(i?.name) === gesucht) ?? null;
}

/**
 * Hängt einen Gegenstand an ein Inventar an.
 *
 * Doppelte sind erlaubt: zwei Dolche sind zwei Einträge. Nur leere Namen
 * werden abgewiesen, sonst entstünden unsichtbare Zeilen im Bogen.
 *
 * @param {unknown} inventar Bisheriges Inventar (Array von Namen)
 * @param {string} name
 * @returns {string[]} Neues Inventar
 */
export function inventarErgaenzen(inventar, name) {
  const liste = Array.isArray(inventar) ? inventar.filter((e) => typeof e === 'string') : [];
  const sauber = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!sauber) return liste;
  return [...liste, sauber];
}

/**
 * Entfernt EIN Exemplar aus einem Inventar.
 *
 * Vorher filterte das Werkzeug per Teilstring über die ganze Liste:
 * "Dolch" löschte alle drei Dolche und zusätzlich den "Dolch des
 * Verräters". Jetzt gilt die Reihenfolge exakt vor Teiltreffer, und es
 * fällt genau ein Eintrag weg.
 *
 * @param {unknown} inventar
 * @param {string} name
 * @returns {{inventar: string[], entfernt: string|null}}
 */
export function inventarEntfernen(inventar, name) {
  const liste = Array.isArray(inventar) ? inventar.filter((e) => typeof e === 'string') : [];
  const gesucht = vergleichsName(name);
  if (!gesucht) return { inventar: liste, entfernt: null };

  // Erst der exakte Treffer: wer "Dolch" sagt, meint den Dolch und nicht
  // den "Dolch des Verräters", auch wenn beide passen würden.
  let index = liste.findIndex((e) => vergleichsName(e) === gesucht);
  if (index === -1) {
    index = liste.findIndex((e) => vergleichsName(e).includes(gesucht));
  }
  if (index === -1) return { inventar: liste, entfernt: null };

  return {
    inventar: [...liste.slice(0, index), ...liste.slice(index + 1)],
    entfernt: liste[index],
  };
}

/**
 * Zählt, wie oft jeder Katalog-Gegenstand insgesamt in den Inventaren
 * der Gruppe steckt. Beantwortet im Katalog die Frage "wer hat das
 * eigentlich?", ohne jeden Bogen einzeln aufzuschlagen.
 *
 * @param {Array<{name: string, inventory?: unknown}>} characters
 * @returns {Map<string, Array<{name: string, anzahl: number}>>}
 *   Vergleichsname des Gegenstands → Trägerinnen und Träger
 */
export function traegerNachGegenstand(characters) {
  const karte = new Map();
  for (const figur of Array.isArray(characters) ? characters : []) {
    const inventar = Array.isArray(figur?.inventory) ? figur.inventory : [];
    const gezaehlt = new Map();
    for (const eintrag of inventar) {
      const schluessel = vergleichsName(eintrag);
      if (!schluessel) continue;
      gezaehlt.set(schluessel, (gezaehlt.get(schluessel) ?? 0) + 1);
    }
    for (const [schluessel, anzahl] of gezaehlt) {
      if (!karte.has(schluessel)) karte.set(schluessel, []);
      karte.get(schluessel).push({ name: String(figur?.name ?? ''), anzahl });
    }
  }
  return karte;
}

/**
 * Verteilt Beute an Charaktere.
 *
 * @param {Array<{name: string, an: number|null}>} beute an = Charakter-ID oder null (liegen lassen)
 * @param {Array<{id: number, inventory: unknown}>} charaktere
 * @param {Array<{name: string}>} katalog Gegenstände des Abenteuers
 * @returns {{inventare: Array<{id: number, inventory: string[]}>, neueImKatalog: string[]}}
 *   Neue Inventare nur der Beschenkten; dazu, was im Katalog noch fehlt
 *   (jeder Name einmal) — sonst wüsste der Katalog nicht, wer es trägt.
 */
export function verteileBeute(beute, charaktere, katalog) {
  const inventare = new Map();
  const neu = new Map();
  for (const { name, an } of beute || []) {
    const sauber = String(name ?? '').trim().replace(/\s+/g, ' ');
    const figur = (charaktere || []).find((c) => c.id === an);
    if (!sauber || !figur) continue;
    inventare.set(figur.id, inventarErgaenzen(inventare.get(figur.id) ?? figur.inventory, sauber));
    if (!findeImKatalog(sauber, katalog) && !neu.has(vergleichsName(sauber))) neu.set(vergleichsName(sauber), sauber);
  }
  return {
    inventare: [...inventare].map(([id, inventory]) => ({ id, inventory })),
    neueImKatalog: [...neu.values()],
  };
}
