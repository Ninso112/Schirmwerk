export function showToast(message, type = 'info') {
  window.dispatchEvent(new CustomEvent('sw:toast', { detail: { message, type, id: Date.now() + Math.random() } }));
}

/**
 * Lesbarer Text eines Fehlers. Fehler aus ipcMain.handle kommen als
 * "Error invoking remote method 'x:y': Error: …" an — der Anfang sagt
 * niemandem am Spieltisch etwas.
 */
export function fehlerText(err) {
  const text = err instanceof Error ? err.message : String(err ?? '');
  return text.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, '');
}

/** Zeigt einen Fehler als Toast. */
export const zeigeFehler = (err) => showToast(fehlerText(err), 'error');
