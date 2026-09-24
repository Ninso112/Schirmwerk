// Gegner aus Bestiariums-Vorlagen in die Kampagne setzen und dem
// Kampf-Tracker übergeben. Geteilt von Encounter-Baukasten und
// Begegnungstabellen der Orte.

import { buildEncounter } from '../../shared/bestiary.js';

/**
 * @param {Array<{template: object, anzahl: number}>} auswahl
 * @returns {Promise<number[]>} IDs der angelegten Gegner
 */
export async function setzeEncounterEin(auswahl) {
  const ipc = window?.electron?.ipc;
  const ids = [];
  for (const eintrag of auswahl) {
    for (const gegner of buildEncounter([eintrag])) {
      const id = await ipc.invoke('npcs:create', gegner);
      ids.push(id);
      // Das Porträt der Vorlage mitnehmen.
      await ipc.invoke('portrait:copy', {
        fromType: 'template', fromId: eintrag.template.id, toType: 'npc', toId: id,
      }).catch(() => {});
    }
  }
  // Der Kampf-Tracker hängt in App.jsx; ein Event ist der kürzeste Weg.
  window.dispatchEvent(new CustomEvent('schirmwerk:encounter', { detail: { npcIds: ids } }));
  return ids;
}
