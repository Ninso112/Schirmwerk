// Welche Adressen ein Schirmwerk-Fenster laden darf. Alles andere bekäme
// über das Preload-Skript Zugriff auf die IPC-Kanäle.

/**
 * @param {string} url Ziel der Navigation
 * @param {{devOrigin?: string|null, rendererUrl: string}} erlaubt
 *   devOrigin nur im Dev-Modus; rendererUrl = file://…/index.html
 */
export function istEigeneSeite(url, { devOrigin = null, rendererUrl }) {
  let ziel;
  try { ziel = new URL(String(url)); } catch { return false; }
  if (devOrigin && ziel.origin === new URL(devOrigin).origin) return true;
  // Nur die eigene Oberfläche, nicht jede lokale Datei: eine fremde
  // HTML-Datei bekäme sonst dasselbe Preload-Skript.
  const eigene = new URL(rendererUrl);
  return ziel.protocol === 'file:' && ziel.pathname === eigene.pathname;
}
