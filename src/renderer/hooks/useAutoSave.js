import { useEffect, useRef, useCallback } from 'react';

/**
 * Auto-Save-Hook: ruft `save(value)` nach `delay` ms auf, sobald sich `value`
 * ändert. Überspringt den ersten Render (Initial-Wert). Während `enabled`
 * false ist, wird nichts gespeichert.
 *
 * @param {*} value Der zu überwachende Wert
 * @param {(value: any) => Promise<void> | void} save Speicherfunktion
 * @param {{ delay?: number, enabled?: boolean, onError?: (err) => void }} [opts]
 */
export function useAutoSave(value, save, opts = {}) {
  const { delay = 1500, enabled = true, onError } = opts;
  const isFirst = useRef(true);
  const timerRef = useRef(null);
  const latestSave = useRef(save);
  // Refs duerfen nicht während des Renderns beschrieben werden. Der Effekt
  // läuft ohne Dependency-Array nach jedem Render und hält die Referenz
  // aktuell, bevor Event-Handler oder der Debounce-Timer sie auslesen.
  useEffect(() => {
    latestSave.current = save;
  });

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    try {
      await latestSave.current(value);
    } catch (err) {
      onError?.(err);
    }
  }, [value, onError]);

  useEffect(() => {
    if (!enabled) return undefined;
    if (isFirst.current) {
      isFirst.current = false;
      return undefined;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      latestSave.current(value)?.catch((err) => onError?.(err));
    }, delay);
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, delay, enabled, onError]);

  return flush;
}
