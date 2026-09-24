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
  // Der noch nicht gespeicherte Wert. Vorher löschte die Aufräumfunktion
  // nur den Timer — beim Tab- oder Reiterwechsel innerhalb von `delay`
  // ging die letzte Eingabe damit verloren. Jetzt wird sie dann sofort
  // gespeichert.
  const offen = useRef(null);
  const speichereOffenes = useRef(() => {});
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
    offen.current = null;
    try {
      await latestSave.current(value);
    } catch (err) {
      onError?.(err);
    }
  }, [value, onError]);

  useEffect(() => {
    speichereOffenes.current = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const wartend = offen.current;
      offen.current = null;
      if (wartend) Promise.resolve(latestSave.current(wartend.value)).catch((err) => onError?.(err));
    };
  });

  useEffect(() => {
    // Abgeschaltet (z.B. Reiter verlassen): Wartendes jetzt speichern.
    if (!enabled) {
      speichereOffenes.current();
      return undefined;
    }
    if (isFirst.current) {
      isFirst.current = false;
      return undefined;
    }
    offen.current = { value };
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => speichereOffenes.current(), delay);
    return () => {
      // Nur den Timer anhalten; `offen` bleibt für den nächsten Lauf oder
      // das Abbauen stehen.
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, delay, enabled]);

  // Abbauen (Tab-Wechsel, Editor geschlossen): Wartendes jetzt speichern.
  useEffect(() => () => speichereOffenes.current(), []);

  return flush;
}
