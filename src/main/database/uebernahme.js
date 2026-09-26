// Inhalte aus einer anderen Kampagne übernehmen: Zufallstabellen,
// Handouts (samt Bild), NSCs (samt Porträt) und Hinweise. Die Quelle ist
// nur lesend geöffnet. Angelegt wird über die normalen create-Funktionen,
// damit alles im Änderungsprotokoll steht und rückgängig zu machen ist.
// Verweise auf Orte und Szenen gibt es in der Zielkampagne nicht — sie
// fallen weg.

import { createRandomTable } from './randomTables.js';
import { createHandout } from './handouts.js';
import { createNpc } from './npcs.js';
import { createClue } from './clues.js';
import { speichereBild } from './images.js';
import { nurSpaltenVon } from './_core.js';
import { setPortrait } from './portraits.js';
import { bildId, bildRef } from '../../shared/bilder.js';
import { istBildDataUrl } from '../../shared/portraits.js';

const json = (wert, ersatz) => {
  try { return JSON.parse(wert); } catch { return ersatz; }
};

export const UEBERNAHME_TYPEN = Object.freeze({
  random_tables: {
    titel: 'name',
    kopiere: (quelle, z) => createRandomTable({ name: z.name, entries: json(z.entries, []) }),
  },
  handouts: {
    titel: 'title',
    kopiere: (quelle, z) => {
      let bild = z.image_path || '';
      const id = bildId(bild);
      if (id !== null) {
        const daten = quelle.prepare('SELECT data_url FROM images WHERE id = ?').pluck().get(id);
        bild = istBildDataUrl(daten) ? bildRef(speichereBild(daten)) : '';
      }
      return createHandout({ title: z.title, text: z.text || '', image_path: bild });
    },
  },
  npcs: {
    titel: 'name',
    kopiere: (quelle, z) => {
      const felder = { ...z };
      // Beziehungen zeigen auf IDs der Quelle — hier wären es fremde Einträge.
      for (const weg of ['id', 'location_id', 'created_at', 'updated_at', 'relationships']) delete felder[weg];
      // Neue Kampagne, neue Gruppe: wer ihr "bekannt" ist, entscheidet die
      // Spielleitung hier neu — sonst stünde der Schurke in der Spielerfassung.
      const neu = Number(createNpc({ ...nurSpaltenVon('npcs', felder), bekannt: 0, skills: json(z.skills, {}), attacks: json(z.attacks, []) }));
      const portrait = quelle.prepare("SELECT data_url FROM portraits WHERE entity_type = 'npc' AND entity_id = ?").pluck().get(z.id);
      if (istBildDataUrl(portrait)) setPortrait('npc', neu, portrait);
      return neu;
    },
  },
  clues: {
    titel: 'title',
    kopiere: (quelle, z) => createClue({ title: z.title, text: z.text || '', notes: z.notes || '' }),
  },
});

function typ(name) {
  const t = UEBERNAHME_TYPEN[name];
  if (!t || !Object.hasOwn(UEBERNAHME_TYPEN, name)) throw new Error(`Unbekannter Typ: ${name}`);
  return t;
}

/** Ältere Kampagnen kennen manche Tabellen noch nicht. */
const hatTabelle = (quelle, name) => Boolean(
  quelle.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name),
);

/** Einträge der Quelle zur Auswahl: [{id, titel}]. */
export function listeAusKampagne(quelle, name) {
  const { titel } = typ(name);
  if (!hatTabelle(quelle, name)) return [];
  return quelle.prepare(`SELECT id, ${titel} AS titel FROM ${name} ORDER BY ${titel} COLLATE NOCASE`).all();
}

/** Kopiert die gewählten Einträge; gibt die Anzahl zurück. */
export function kopiereAusKampagne(quelle, name, ids) {
  const t = typ(name);
  if (!hatTabelle(quelle, name)) return 0;
  const hole = quelle.prepare(`SELECT * FROM ${name} WHERE id = ?`);
  let n = 0;
  for (const id of new Set((Array.isArray(ids) ? ids : []).map(Number))) {
    const zeile = hole.get(id);
    if (!zeile) continue;
    t.kopiere(quelle, zeile);
    n += 1;
  }
  return n;
}
