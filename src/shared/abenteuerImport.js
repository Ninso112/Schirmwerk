// Ein Kaufabenteuer passt selten am Stück in eine KI-Anfrage. Der Text
// wird an Absatzgrenzen in Teile geschnitten, die der Reihe nach an die
// KI gehen; jeder Teil bekommt seinen eigenen Auftrag.

export const TEIL_ZEICHEN = 12_000;

/** @returns {string[]} */
export function teileText(text, max = TEIL_ZEICHEN) {
  const absaetze = String(text || '').replace(/\r\n?/g, '\n').split(/\n\s*\n/).map((a) => a.trim()).filter(Boolean);
  const teile = [];
  let aktuell = '';
  for (const absatz of absaetze) {
    // Ein einzelner Riesenabsatz (PDF ohne Leerzeilen) wird hart geschnitten.
    const stuecke = absatz.length > max ? absatz.match(new RegExp(`[\\s\\S]{1,${max}}`, 'g')) : [absatz];
    for (const stueck of stuecke) {
      if (aktuell && aktuell.length + stueck.length + 2 > max) {
        teile.push(aktuell);
        aktuell = '';
      }
      aktuell = aktuell ? `${aktuell}\n\n${stueck}` : stueck;
    }
  }
  if (aktuell) teile.push(aktuell);
  return teile;
}
