import { useCallback } from 'react';
import { PINNWAND_META_KEY, lesePins, umschalten, istAngeheftet } from '../../shared/pinnwand.js';
import { useMetaWert } from './useMetaWert.js';

// Eine feste leere Liste: ein frisches [] je Rendern änderte vor dem
// ersten Laden jedes Mal die Abhängigkeiten der Aufrufer — die Pinnwand
// lud dadurch in einer Schleife neu.
const LEER = Object.freeze([]);

/** @returns {{pins: ReadonlyArray<{type: string, id: number}>, angeheftet: (type: string, id: number) => boolean, umschalten: (type: string, id: number) => Promise<void>}} */
export function usePinnwand() {
  const [gespeichert, speichern] = useMetaWert(PINNWAND_META_KEY, lesePins, JSON.stringify);
  const pins = gespeichert ?? LEER;
  return {
    pins,
    angeheftet: useCallback((type, id) => istAngeheftet(pins, type, id), [pins]),
    umschalten: useCallback((type, id) => speichern(umschalten(pins, type, id)), [pins, speichern]),
  };
}
