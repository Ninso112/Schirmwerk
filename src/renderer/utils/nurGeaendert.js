// Bögen mit Auto-Save (Charakter, NSC) schrieben früher den ganzen Bogen.
// Hatte die KI oder ein Undo inzwischen etwas geändert, stellte die nächste
// Eingabe den alten Stand wieder her — etwa die LP vor dem Treffer.

const gleich = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Die Felder aus `daten`, die vom zuletzt gespeicherten Stand abweichen. */
export function nurGeaendert(daten, gespeichert) {
  return Object.fromEntries(Object.entries(daten).filter(([k, v]) => !gleich(v, gespeichert?.[k])));
}

/**
 * Neuer Stand von aussen, ohne laufende Eingaben zu verwerfen: Felder, die
 * hier seit dem letzten Speichern geändert wurden, bleiben stehen.
 * @param {object} form aktueller Bogen
 * @param {object} gespeichert zuletzt gespeicherter Stand (Form wie `form`)
 * @param {object} aussen neuer Stand aus der Datenbank (Form wie `form`)
 */
export function fuehreZusammen(form, gespeichert, aussen) {
  const lokal = Object.keys(nurGeaendert(form, gespeichert));
  return { ...aussen, ...Object.fromEntries(lokal.map((k) => [k, form[k]])) };
}
