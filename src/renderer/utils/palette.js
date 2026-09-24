// Filter der Befehlspalette: jedes Suchwort muss im Titel (oder den
// Stichwörtern) vorkommen; Treffer am Wortanfang kommen zuerst.

/**
 * @param {Array<{id: string, titel: string, stichwoerter?: string}>} aktionen
 * @param {string} anfrage
 */
export function filterePalette(aktionen, anfrage, max = 12) {
  const woerter = String(anfrage ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (woerter.length === 0) return aktionen.slice(0, max);
  return aktionen
    .map((a) => {
      const text = `${a.titel} ${a.stichwoerter ?? ''}`.toLowerCase();
      if (!woerter.every((w) => text.includes(w))) return null;
      const amAnfang = woerter.filter((w) => new RegExp(`(^|\\s)${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(text)).length;
      return { a, amAnfang };
    })
    .filter(Boolean)
    .sort((x, y) => y.amAnfang - x.amAnfang)
    .map((x) => x.a)
    .slice(0, max);
}
