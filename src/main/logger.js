// Zentraler Logger für Fehler, die wir schlucken (z.B. weil der Pfad
// optional ist oder ein Default-Verhalten greift). Statt `catch {}` rufen
// die Aufrufer `swallowError(err, context)`, was das Error-Objekt mit
// Kontext ins console.warn schreibt — sichtbar in DevTools, ohne dass
// der Render- oder Main-Pfad abstürzt.

export function swallowError(err, context = '') {
  if (!err) return;
  const message = err instanceof Error ? err.message : String(err);
  const where = context ? ` [${context}]` : '';
  // eslint-disable-next-line no-console
  console.warn(`[swallow]${where} ${message}`);
}
