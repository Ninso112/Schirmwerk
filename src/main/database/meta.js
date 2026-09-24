// Schlüssel/Wert-Ablage für kampagnenweite Kleinigkeiten.
//
// Bisher lag z.B. der Pfad zum Kartenbild ausschliesslich im React-State
// von MapTab. Beim Tab-Wechsel wird die Komponente abgebaut — die
// hochgeladene Karte war danach weg und musste neu ausgewählt werden.

import { getDb } from './_core.js';

// Whitelist statt beliebiger Keys: der Renderer schickt den Schlüssel,
// und eine offene Ablage lädt dazu ein, sie als Zweit-Datenbank zu
// missbrauchen.
export const META_KEYS = new Set([
  'mapImagePath',
  // Was die Spielleitung der Gruppe gerade gezielt zeigt (JSON).
  // Bewusst in der Kampagnen-DB: das Spieler-Fenster ist ein eigener
  // Renderer-Prozess und liest dieselbe Datenbank.
  'playerHandout',
  // Nebel des Krieges über der Karte (JSON, siehe shared/fog.js).
  'mapFog',
]);

export function getMeta(key) {
  if (!META_KEYS.has(key)) return null;
  const row = getDb().prepare('SELECT value FROM campaign_meta WHERE key = ?').get(key);
  return row?.value ?? null;
}

export function setMeta(key, value) {
  if (!META_KEYS.has(key)) throw new Error(`Unbekannter Meta-Schlüssel: ${key}`);
  const text = value == null ? '' : String(value);
  getDb()
    .prepare(
      `INSERT INTO campaign_meta (key, value, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    )
    .run(key, text);
  return text;
}
