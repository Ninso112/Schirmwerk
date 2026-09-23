import { useEffect } from 'react';

/**
 * Öffnet einen Eintrag, zu dem die Volltextsuche springen will. Vorher
 * wechselte ein Treffer nur den Tab, und man musste den Eintrag dort
 * noch einmal suchen.
 *
 * Wartet, bis der Eintrag in der (asynchron geladenen) Liste steht.
 * Ohne Liste (`null`) wird sofort geöffnet — etwa fürs Bestiarium, das
 * seine Daten selbst lädt.
 *
 * @param {{type: string, id: number}|null} ziel
 * @param {string} typ Treffer-Typ aus der Suche, z.B. 'quests'
 * @param {Array<{id: number}>|null} liste
 * @param {(eintrag: object) => void} oeffnen
 * @param {() => void} [erledigt]
 */
export function useSprungziel(ziel, typ, liste, oeffnen, erledigt) {
  useEffect(() => {
    if (ziel?.type !== typ) return;
    const eintrag = liste ? liste.find((e) => e.id === ziel.id) : ziel;
    if (!eintrag) return;
    oeffnen(eintrag);
    erledigt?.();
  }, [ziel, typ, liste, oeffnen, erledigt]);
}
