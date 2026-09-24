// Volltextsuche im Regelwerk (Text aus Regelwerk.pdf). Liefert Absätze,
// die alle Suchwörter enthalten, als Ausschnitt um den ersten Treffer.

const woerter = (anfrage) => String(anfrage ?? '').toLowerCase().split(/\s+/).filter((w) => w.length >= 2);

/**
 * @param {string} text
 * @param {string} anfrage
 * @param {{max?: number, umfeld?: number}} [optionen]
 * @returns {Array<{ausschnitt: string, position: number}>}
 */
export function sucheImText(text, anfrage, { max = 20, umfeld = 280 } = {}) {
  const gesucht = woerter(anfrage);
  if (!text || gesucht.length === 0) return [];

  const treffer = [];
  let position = 0;
  for (const absatz of String(text).split(/\n\s*\n/)) {
    const klein = absatz.toLowerCase();
    if (gesucht.every((w) => klein.includes(w))) {
      const erster = Math.min(...gesucht.map((w) => klein.indexOf(w)));
      const start = Math.max(0, erster - umfeld);
      const ende = Math.min(absatz.length, erster + umfeld);
      const ausschnitt = `${start > 0 ? '…' : ''}${absatz.slice(start, ende).replace(/\s+/g, ' ').trim()}${ende < absatz.length ? '…' : ''}`;
      // Häufiger genannt = vermutlich die eigentliche Regelstelle.
      const gewicht = gesucht.reduce((summe, w) => summe + klein.split(w).length - 1, 0);
      treffer.push({ ausschnitt, position: position + erster, gewicht });
    }
    position += absatz.length + 2;
  }
  return treffer
    .sort((a, b) => b.gewicht - a.gewicht || a.position - b.position)
    .slice(0, max)
    .map(({ ausschnitt, position: pos }) => ({ ausschnitt, position: pos }));
}

/** Zerlegt einen Ausschnitt in Teile, damit die Suchwörter hervorgehoben werden können. */
export function markiereTreffer(ausschnitt, anfrage) {
  const gesucht = woerter(anfrage).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (gesucht.length === 0) return [{ text: ausschnitt, treffer: false }];
  return String(ausschnitt).split(new RegExp(`(${gesucht.join('|')})`, 'gi'))
    .filter(Boolean)
    .map((teil) => ({ text: teil, treffer: gesucht.some((w) => new RegExp(`^${w}$`, 'i').test(teil)) }));
}
