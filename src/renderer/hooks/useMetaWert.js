import { useCallback, useEffect, useState } from 'react';

// Ein Wert aus campaign_meta, den mehrere Stellen zeigen (Kalender in
// Dashboard und Kopfzeile, Pinnwand in Leiste und Editoren). Ein Event je
// Schlüssel hält sie gleich, ohne gemeinsamen State in App.
const event = (key) => `schirmwerk:meta:${key}`;

/**
 * @template T
 * @param {string} key Meta-Schlüssel (Whitelist in database/meta.js)
 * @param {(roh: string|null) => T} lesen
 * @param {(wert: T) => string} schreiben
 * @returns {[T|null, (naechster: T) => Promise<void>]}
 */
export function useMetaWert(key, lesen, schreiben) {
  const [wert, setWert] = useState(null);

  const laden = useCallback(() => {
    const ipc = window?.electron?.ipc;
    if (!ipc?.invoke) return;
    ipc.invoke('meta:get', key).then((roh) => setWert(lesen(roh))).catch(() => {});
  }, [key, lesen]);

  useEffect(() => {
    laden();
    // Mit Wert im Ereignis direkt übernehmen: erst neu zu lesen, liess
    // eine Lücke, in der eine andere Stelle ihren veralteten Stand
    // zurückschrieb (Lines getippt, sofort Strg+X — die Lines waren weg).
    const beiAenderung = (e) => (e?.detail && 'wert' in e.detail ? setWert(e.detail.wert) : laden());
    window.addEventListener(event(key), beiAenderung);
    // Jede Kampagne hat ihre eigenen Werte.
    const ab = window?.electron?.ipc?.on?.('campaign:switched', laden);
    return () => {
      window.removeEventListener(event(key), beiAenderung);
      if (typeof ab === 'function') ab();
    };
  }, [key, laden]);

  const speichern = useCallback(async (naechster) => {
    setWert(naechster);
    // Vor dem Schreiben verteilen, nicht danach: sonst arbeiten die anderen
    // Stellen bis zum Ende des IPC-Aufrufs mit dem alten Stand weiter.
    window.dispatchEvent(new CustomEvent(event(key), { detail: { wert: naechster } }));
    await window?.electron?.ipc?.invoke('meta:set', { key, value: schreiben(naechster) }).catch(() => {});
  }, [key, schreiben]);

  return [wert, speichern];
}
