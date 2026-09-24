// Verlinkt Namen bekannter Einträge in einer KI-Antwort, damit ein Klick
// zum NSC, Ort, zur Szene usw. springt. Arbeitet auf dem Markdown-Text,
// bevor er gerendert wird; Code und vorhandene Links bleiben unberührt.

// Präfix der internen Links; SafeMarkdown fängt ihn ab.
export const LINK_SCHEMA = 'schirmwerk:';

// Kürzere Namen ("Ed", "Rex") träfen zu oft gewöhnliche Wörter.
const MIN_LAENGE = 3;

// Code-Blöcke, Inline-Code, bestehende Markdown-Links/Autolinks und
// nackte URLs — ein Name mitten in einer URL hätte sie zerschnitten.
const GESCHUETZT = /```[\s\S]*?```|`[^`\n]*`|!?\[[^\]\n]*\]\([^)\n]*\)|<[^>\n]+>|\bhttps?:\/\/[^\s)>\]]+/g;

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const escapeLinkText = (s) => s.replace(/([[\]\\])/g, '\\$1');

/** href für einen Eintrag, z.B. "schirmwerk:npcs/2". */
export const linkZiel = (type, id) => `${LINK_SCHEMA}${type}/${id}`;

/** Gegenstück zu linkZiel; null für fremde Links. */
export function leseLinkZiel(href) {
  const m = String(href ?? '').match(/^schirmwerk:([a-z_]+)\/(\d+)$/);
  return m ? { type: m[1], id: Number(m[2]) } : null;
}

/**
 * @param {string} text Markdown der Antwort
 * @param {Array<{name: string, type: string, id: number}>} eintraege
 * @returns {string} Markdown mit Links — je Eintrag nur die erste Erwähnung
 */
export function verlinkeNamen(text, eintraege) {
  const quelle = String(text ?? '');
  // Gleiche Namen (zwei "Wache") wären mehrdeutig: dann lieber gar kein Link.
  const zaehler = new Map();
  for (const e of eintraege || []) {
    const name = String(e?.name ?? '').trim();
    if (name.length >= MIN_LAENGE) zaehler.set(name, (zaehler.get(name) || 0) + 1);
  }
  const nachName = new Map();
  for (const e of eintraege || []) {
    const name = String(e?.name ?? '').trim();
    if (zaehler.get(name) === 1) nachName.set(name, e);
  }
  if (nachName.size === 0 || !quelle) return quelle;

  // Längste zuerst: "Bela Krämer" vor "Bela".
  const namen = [...nachName.keys()].sort((a, b) => b.length - a.length);
  const muster = new RegExp(`(?<![\\p{L}\\p{N}_])(?:${namen.map(escapeRegex).join('|')})(?![\\p{L}\\p{N}_])`, 'gu');
  const verlinkt = new Set();

  const ersetze = (abschnitt) => abschnitt.replace(muster, (treffer) => {
    const e = nachName.get(treffer);
    if (!e || verlinkt.has(treffer)) return treffer;
    verlinkt.add(treffer);
    return `[${escapeLinkText(treffer)}](${linkZiel(e.type, e.id)})`;
  });

  let ergebnis = '';
  let pos = 0;
  for (const m of quelle.matchAll(GESCHUETZT)) {
    ergebnis += ersetze(quelle.slice(pos, m.index)) + m[0];
    pos = m.index + m[0].length;
  }
  return ergebnis + ersetze(quelle.slice(pos));
}
