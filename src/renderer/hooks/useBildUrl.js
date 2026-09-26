import { useEffect, useState } from 'react';
import { istBildRef } from '../../shared/bilder.js';

// Einmal geladene Bilder merken: Karten sind gross, und das
// Spielerfenster fragt im Takt neu ab.
// ponytail: wächst mit jedem gezeigten Bild; bei vielen grossen Karten
// eine Obergrenze einziehen.
const cache = new Map();

// Jede Kampagne zählt ihre Bilder ab 1: "bild:5" ist nach einem Wechsel ein
// anderes Bild. Vorher blieb der Cache stehen, und Karten und Handouts
// zeigten Bilder der vorigen Kampagne. Die Generation zwingt auch schon
// angezeigte Bilder zum Neuladen.
let generation = 0;
const beobachter = new Set();
window?.electron?.ipc?.on?.('campaign:switched', () => {
  cache.clear();
  generation += 1;
  for (const f of beobachter) f(generation);
});

/**
 * Anzeigbare Adresse zu einem Bildverweis ("bild:<id>", siehe
 * shared/bilder.js) oder einem älteren Dateipfad; null ohne Bild.
 */
export function useBildUrl(ref) {
  const [gen, setGen] = useState(generation);
  // Mit Verweis und Generation gemerkt: sonst lieferte ein Wechsel kurz das alte Bild.
  const [geladen, setGeladen] = useState({ ref: null, gen: -1, url: null });

  useEffect(() => {
    beobachter.add(setGen);
    return () => { beobachter.delete(setGen); };
  }, []);

  useEffect(() => {
    if (!istBildRef(ref) || cache.has(ref)) return undefined;
    let veraltet = false;
    window?.electron?.ipc?.invoke('images:get', ref)
      .then((url) => {
        if (veraltet) return;
        if (url) cache.set(ref, url);
        setGeladen({ ref, gen, url: url ?? null });
      })
      .catch(() => {});
    return () => { veraltet = true; };
  }, [ref, gen]);

  if (!ref) return null;
  if (!istBildRef(ref)) return `file://${ref}`;
  return cache.get(ref) ?? (geladen.ref === ref && geladen.gen === gen ? geladen.url : null);
}
