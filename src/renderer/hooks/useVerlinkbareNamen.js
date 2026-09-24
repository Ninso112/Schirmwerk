import { useCallback, useEffect, useState } from 'react';

// Kanal → Treffer-Typ (wie in der Suche) und Namensfeld.
const QUELLEN = [
  ['characters:getAll', 'characters', 'name'],
  ['npcs:getAll', 'npcs', 'name'],
  ['locations:getAll', 'locations', 'name'],
  ['story:getAll', 'story_scenes', 'title'],
  ['quests:getAll', 'quests', 'title'],
  ['factions:getAll', 'factions', 'name'],
  ['items:getAll', 'items', 'name'],
  ['clues:getAll', 'clues', 'title'],
];

/**
 * Namen aller Einträge, auf die der Chat verlinken kann. Lädt neu, sobald
 * `stand` sich ändert (z.B. nach jeder Antwort — die KI kann gerade etwas
 * angelegt haben), nach Undo und nach einem Kampagnenwechsel.
 * @returns {Array<{name: string, type: string, id: number}>}
 */
export function useVerlinkbareNamen(stand) {
  const [eintraege, setEintraege] = useState([]);

  const laden = useCallback(async () => {
    const ipc = window?.electron?.ipc;
    if (!ipc?.invoke) return;
    const listen = await Promise.all(QUELLEN.map(([kanal]) => ipc.invoke(kanal).catch(() => [])));
    setEintraege(QUELLEN.flatMap(([, type, feld], i) => (Array.isArray(listen[i]) ? listen[i] : [])
      .map((e) => ({ name: e[feld], type, id: e.id }))));
  }, []);

  // laden setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void laden(); }, [laden, stand]);

  useEffect(() => {
    window.addEventListener('schirmwerk:undo', laden);
    const ab = window?.electron?.ipc?.on?.('campaign:switched', laden);
    return () => {
      window.removeEventListener('schirmwerk:undo', laden);
      if (typeof ab === 'function') ab();
    };
  }, [laden]);

  return eintraege;
}
