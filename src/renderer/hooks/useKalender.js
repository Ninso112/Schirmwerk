import { useCallback } from 'react';
import { KALENDER_META_KEY, leseKalender, schreibeKalender } from '../../shared/kalender.js';
import { useMetaWert } from './useMetaWert.js';
import { useT } from './useT.js';
import { pruefeFristen } from '../utils/fristen.js';

/**
 * Kalender der Kampagne. Speichern prüft beim Vorstellen der Zeit die
 * Quest-Fristen — hier und nicht beim Laden, damit ein Kampagnenwechsel
 * keine Frist als "gerade verstrichen" meldet.
 * @returns {[ReturnType<typeof leseKalender>|null, (naechster: object) => Promise<void>]}
 */
export function useKalender() {
  const t = useT();
  const [kalender, speichern] = useMetaWert(KALENDER_META_KEY, leseKalender, schreibeKalender);
  const speichernMitFristen = useCallback(async (naechster) => {
    const vorher = kalender?.enabled ? kalender.minuten : null;
    await speichern(naechster);
    if (vorher !== null && naechster.enabled) await pruefeFristen(vorher, naechster.minuten, t);
  }, [kalender, speichern, t]);
  return [kalender, speichernMitFristen];
}
