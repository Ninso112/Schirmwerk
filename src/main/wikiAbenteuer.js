// Fertige Abenteuer aus dem HTBAH-Wiki (howtobeahero.de) für den
// Abenteuer-Import. Bewusst live geladen statt mitgeliefert: die Wiki-
// Inhalte stehen unter CC BY-NC-SA 4.0, Schirmwerk unter GPL-3.0 — die
// Texte gehören nicht ins Programm. Jede Seite nennt deshalb Quelle und
// Lizenz.

// Feste Adresse: der Renderer schickt nur einen Seitentitel, nie eine URL.
const API = 'https://howtobeahero.de/api.php';
export const WIKI_LIZENZ = 'CC BY-NC-SA 4.0 (https://creativecommons.org/licenses/by-nc-sa/4.0/)';
const ZEITLIMIT_MS = 20_000;
const MAX_ZEICHEN = 2_000_000;

// Reihenfolge = Vorrang, wenn ein Abenteuer in mehreren Kategorien steht.
export const WIKI_KATEGORIEN = Object.freeze([
  ['Offizielle Abenteuer', 'offiziell'],
  ['Bestätigte Abenteuer', 'bestaetigt'],
  ['"Wilde" Abenteuer', 'wild'],
]);

async function frage(params) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
  const antwort = await fetch(url, { signal: AbortSignal.timeout(ZEITLIMIT_MS), headers: { 'User-Agent': 'Schirmwerk (HTBAH-Spielleitung)' } });
  if (!antwort.ok) throw new Error(`Das HTBAH-Wiki antwortet nicht (HTTP ${antwort.status}).`);
  const json = await antwort.json();
  if (json?.error) throw new Error(`HTBAH-Wiki: ${json.error.info || json.error.code}`);
  return json;
}

let listenCache = null;

/**
 * Alle Abenteuer der drei Kategorien, ohne Benutzer- und Kategorieseiten.
 * @returns {Promise<Array<{titel: string, art: 'offiziell'|'bestaetigt'|'wild'}>>}
 */
export async function listeWikiAbenteuer() {
  if (listenCache) return listenCache;
  const gesehen = new Set();
  const liste = [];
  for (const [kategorie, art] of WIKI_KATEGORIEN) {
    // ponytail: eine Seite zu 500 Einträgen; reicht, bis eine Kategorie mehr hat (dann cmcontinue).
    const json = await frage({ action: 'query', list: 'categorymembers', cmtitle: `Kategorie:${kategorie}`, cmnamespace: '0', cmlimit: '500' });
    for (const { title } of json?.query?.categorymembers ?? []) {
      if (gesehen.has(title)) continue;
      gesehen.add(title);
      liste.push({ titel: title, art });
    }
  }
  listenCache = liste;
  return liste;
}

/**
 * Lädt ein Abenteuer als Text.
 * @returns {Promise<{titel: string, text: string, quelle: string, lizenz: string}>}
 */
export async function ladeWikiAbenteuer(titel) {
  const name = String(titel ?? '').trim();
  if (!name || name.length > 255) throw new Error('Ungültiger Abenteuer-Titel.');
  const json = await frage({ action: 'parse', page: name, prop: 'text', redirects: '1', disabletoc: '1', disableeditsection: '1', disablelimitreport: '1' });
  const html = String(json?.parse?.text ?? '');
  if (html.length > MAX_ZEICHEN) throw new Error('Das Abenteuer ist zu gross für den Import.');
  const echterTitel = json?.parse?.title || name;
  return {
    titel: echterTitel,
    text: htmlZuText(html),
    quelle: `https://howtobeahero.de/index.php?title=${encodeURIComponent(echterTitel.replace(/ /g, '_'))}`,
    lizenz: WIKI_LIZENZ,
  };
}

// Zeilen der eingebetteten Video-Knöpfe, die als Text nur stören.
const RAUSCHEN = /^(Video laden|YouTube|Fortfahren|Ausblenden|YouTube sammelt möglicherweise.*|Falls das Video nicht richtig angezeigt wird.*)$/;

const ENTITAETEN = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

/**
 * Gerendertes Wiki-HTML als lesbarer Text: Überschriften als "## …",
 * Listen als "- …", Absätze durch Leerzeilen getrennt.
 * ponytail: Regex statt HTML-Parser (im Hauptprozess gibt es kein DOM);
 * reicht für MediaWiki-Ausgabe, verschachtelte Tabellen werden flach.
 */
export function htmlZuText(html) {
  const text = String(html ?? '')
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_, n, inhalt) => `\n\n${'#'.repeat(Math.min(Number(n), 4))} ${inhalt.replace(/<[^>]+>/g, '').trim()}\n\n`)
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|ul|ol|dl|table|blockquote)>/gi, '\n\n')
    .replace(/<\/(div|tr|dd|dt)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (ganz, e) => {
      if (e[0] === '#') {
        const code = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
        return Number.isFinite(code) ? String.fromCodePoint(code) : ganz;
      }
      return ENTITAETEN[e.toLowerCase()] ?? ganz;
    });
  return text
    .split('\n')
    .map((z) => z.replace(/[ \t]+/g, ' ').trim())
    .filter((z) => !RAUSCHEN.test(z))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
