// Wrapper um try/catch, der Fehler an console.warn weiterleitet
// statt sie zu schlucken. Optional kann ein Fallback-Wert
// zurückgegeben werden.

/**
 * @template T
 * @param {() => Promise<T> | T} fn
 * @param {T} [fallback]
 * @returns {Promise<T>}
 */
export async function swallow(fn, fallback) {
  try {
    return await fn();
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[swallow]', err?.message || String(err));
    return fallback;
  }
}
