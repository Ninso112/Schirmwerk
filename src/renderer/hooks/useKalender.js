import { useCallback, useEffect, useState } from 'react';
import { KALENDER_META_KEY, leseKalender, schreibeKalender } from '../../shared/kalender.js';

// Mehrere Stellen zeigen den Kalender (Dashboard, Kopfzeile); ein Event
// hält sie gleich, ohne gemeinsamen State in App.
const EVENT = 'schirmwerk:kalender';

/** @returns {[ReturnType<typeof leseKalender>|null, (naechster: object) => Promise<void>]} */
export function useKalender() {
  const [kalender, setKalender] = useState(null);

  const laden = useCallback(() => {
    const ipc = window?.electron?.ipc;
    if (!ipc?.invoke) return;
    ipc.invoke('meta:get', KALENDER_META_KEY).then((roh) => setKalender(leseKalender(roh))).catch(() => {});
  }, []);

  useEffect(() => {
    laden();
    window.addEventListener(EVENT, laden);
    // Jede Kampagne hat ihren eigenen Kalender.
    const ab = window?.electron?.ipc?.on?.('campaign:switched', laden);
    return () => {
      window.removeEventListener(EVENT, laden);
      if (typeof ab === 'function') ab();
    };
  }, [laden]);

  const speichern = useCallback(async (naechster) => {
    setKalender(naechster);
    await window?.electron?.ipc?.invoke('meta:set', { key: KALENDER_META_KEY, value: schreibeKalender(naechster) }).catch(() => {});
    window.dispatchEvent(new CustomEvent(EVENT));
  }, []);

  return [kalender, speichern];
}
