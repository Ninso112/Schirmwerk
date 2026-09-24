import { useEffect, useState } from 'react';
import { istBildRef } from '../../shared/bilder.js';

// Einmal geladene Bilder merken: Karten sind gross, und das
// Spielerfenster fragt im Takt neu ab.
// ponytail: wächst mit jedem gezeigten Bild; bei vielen grossen Karten
// eine Obergrenze einziehen.
const cache = new Map();

/**
 * Anzeigbare Adresse zu einem Bildverweis ("bild:<id>", siehe
 * shared/bilder.js) oder einem älteren Dateipfad; null ohne Bild.
 */
export function useBildUrl(ref) {
  // Mit dem Verweis gemerkt: sonst lieferte ein Wechsel kurz das alte Bild.
  const [geladen, setGeladen] = useState({ ref: null, url: null });

  useEffect(() => {
    if (!istBildRef(ref) || cache.has(ref)) return undefined;
    let veraltet = false;
    window?.electron?.ipc?.invoke('images:get', ref)
      .then((url) => {
        if (url) cache.set(ref, url);
        if (!veraltet) setGeladen({ ref, url: url ?? null });
      })
      .catch(() => {});
    return () => { veraltet = true; };
  }, [ref]);

  if (!ref) return null;
  if (!istBildRef(ref)) return `file://${ref}`;
  return cache.get(ref) ?? (geladen.ref === ref ? geladen.url : null);
}
