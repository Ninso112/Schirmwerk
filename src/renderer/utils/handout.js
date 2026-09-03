// "An Spieler zeigen": schiebt einen Inhalt ins Spieler-Fenster.
//
// Der Weg führt über campaign_meta, weil das Spieler-Fenster ein eigener
// Renderer-Prozess ist — geteilter React-State gibt es dort nicht. Es
// fragt den Schlüssel im Sekundentakt ab und zeigt an, was drinsteht.

import { showToast } from '../hooks/useToast.js';

const SCHLUESSEL = 'playerHandout';

/**
 * @param {{title: string, text?: string, imagePath?: string}} inhalt
 */
export async function zeigeSpielern(inhalt, t) {
  const api = window?.electron?.ipc;
  if (!api?.invoke) return false;
  const wert = JSON.stringify({
    title: String(inhalt?.title ?? ''),
    text: String(inhalt?.text ?? ''),
    imagePath: String(inhalt?.imagePath ?? ''),
    at: Date.now(),
  });
  try {
    await api.invoke('meta:set', { key: SCHLUESSEL, value: wert });
    window.dispatchEvent(new CustomEvent('schirmwerk:handout', { detail: { aktiv: true } }));
    showToast(t('handoutShown', { name: inhalt?.title ?? '' }), 'success');
    return true;
  } catch (err) {
    showToast(t('errorPrefix', { message: err.message }), 'error');
    return false;
  }
}

/** Anzeige im Spieler-Fenster wieder leeren. */
export async function verbergeHandout(t) {
  const api = window?.electron?.ipc;
  if (!api?.invoke) return;
  try {
    await api.invoke('meta:set', { key: SCHLUESSEL, value: '' });
    window.dispatchEvent(new CustomEvent('schirmwerk:handout', { detail: { aktiv: false } }));
    showToast(t('handoutCleared'), 'info');
  } catch { /* nicht schlimm: das Fenster zeigt dann weiter das Alte */ }
}

/** Liest den gespeicherten Inhalt. Liefert null, wenn nichts gesetzt ist. */
export function leseHandout(roh) {
  if (typeof roh !== 'string' || !roh.trim()) return null;
  try {
    const daten = JSON.parse(roh);
    if (!daten?.title && !daten?.text && !daten?.imagePath) return null;
    return daten;
  } catch {
    return null;
  }
}
