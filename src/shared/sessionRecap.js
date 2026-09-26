// Entwurf eines Sitzungsprotokolls aus dem Änderungsprotokoll.
//
// Der Changelog weiss ohnehin, was an einem Abend passiert ist: welche
// NSCs entstanden, welche Szenen ihren Status wechselten, wer Schaden
// nahm. Bisher musste man das nach dem Spielen aus dem Gedächtnis
// abtippen. Hier wird daraus ein Vorschlag — ausdrücklich ein Entwurf,
// den die Spielleitung überschreibt.

import { heuteLokal } from './constants.js';

/**
 * Anzeigenamen der Entitätstypen aus dem Changelog, [Einzahl, Mehrzahl].
 * Vorher wurde die Mehrzahl mit angehängtem "e" gebildet ("Szenee",
 * "NSCe"), und Plot-Hooks standen unter dem falschen Schlüssel.
 */
const TYP_LABEL = {
  character: ['Charakter', 'Charaktere'],
  npc: ['NSC', 'NSCs'],
  scene: ['Szene', 'Szenen'],
  location: ['Ort', 'Orte'],
  quest: ['Quest', 'Quests'],
  faction: ['Fraktion', 'Fraktionen'],
  item: ['Gegenstand', 'Gegenstände'],
  note: ['Notiz', 'Notizen'],
  clue: ['Hinweis', 'Hinweise'],
  plot_hook: ['Plot-Hook', 'Plot-Hooks'],
  handout: ['Handout', 'Handouts'],
};

const AKTION_LABEL = {
  create: 'angelegt',
  update: 'geändert',
  delete: 'gelöscht',
};

/**
 * Die Sitzung selbst ist kein Ereignis des Abends — sie ist der Eintrag,
 * mit dem er festgehalten wird. Im Protokoll hat sie nichts zu suchen.
 */
// Zufallstabellen sind Vorbereitung, kein Geschehen am Spieltisch.
// Die Chronik ist selbst schon das Protokoll der Spielwelt.
const NICHT_PROTOKOLLIEREN = new Set(['session', 'random_table', 'chronicle_entry']);

/** Ordner der Schnellnotizen (Strg+N am Spieltisch). */
export const SCHNELLNOTIZ_ORDNER = 'Schnellnotizen';

/**
 * Schnellnotizen gehören mit ihrem Text ins Protokoll, nicht als
 * "Notiz angelegt: …". Der Text steht im Changelog-Eintrag des Anlegens.
 */
function istSchnellnotiz(e) {
  return e?.entity_type === 'note' && e?.action === 'create' && alsObjekt(e?.new_value)?.folder === SCHNELLNOTIZ_ORDNER;
}

function alsObjekt(roh) {
  if (roh && typeof roh === 'object') return roh;
  if (typeof roh === 'string' && roh.trim()) {
    try { return JSON.parse(roh); } catch { return null; }
  }
  return null;
}

/** Bester verfügbarer Name eines Eintrags. */
function nameVon(eintrag) {
  const neu = alsObjekt(eintrag?.new_value);
  const alt = alsObjekt(eintrag?.old_value);
  const name = String(neu?.name || neu?.title || alt?.name || alt?.title || '').trim();
  if (name) return name;
  // Plot-Hooks haben nur eine Beschreibung — gekürzt, sonst fehlten sie ganz.
  const text = String(neu?.description || alt?.description || '').trim().replace(/\s+/g, ' ');
  return text.length > 60 ? `${text.slice(0, 57)}…` : text;
}

/**
 * Einträge seit einem Zeitpunkt. Ohne Zeitpunkt zählt alles.
 *
 * Der Changelog kommt neueste zuerst; hier wird chronologisch gedreht,
 * damit sich das Protokoll wie ein Abend liest und nicht rückwärts.
 */
export function eintraegeSeit(changelog, seit) {
  const liste = Array.isArray(changelog) ? changelog : [];
  const grenze = seit ? Date.parse(String(seit).replace(' ', 'T') + 'Z') : NaN;
  const gefiltert = Number.isFinite(grenze)
    ? liste.filter((e) => {
      const t = Date.parse(String(e?.timestamp ?? '').replace(' ', 'T') + 'Z');
      return Number.isFinite(t) ? t > grenze : true;
    })
    : liste;
  return [...gefiltert].sort((a, b) => (a.id ?? 0) - (b.id ?? 0));
}

/**
 * Fasst Einträge zu lesbaren Zeilen zusammen, gruppiert nach Typ.
 *
 * Bewusst grob: eine Zeile je Typ und Aktion mit den Namen dahinter.
 * Ein Protokoll mit siebzig Einzelzeilen liest niemand.
 *
 * @returns {string[]}
 */
export function fasseZusammen(eintraege) {
  const gruppen = new Map();
  for (const e of Array.isArray(eintraege) ? eintraege : []) {
    const typ = String(e?.entity_type ?? '').trim();
    const aktion = String(e?.action ?? '').trim();
    if (!typ || NICHT_PROTOKOLLIEREN.has(typ) || !AKTION_LABEL[aktion]) continue;
    // Per "KI-Änderungen zurücknehmen" verworfen (undoQuelle): nicht geschehen.
    if (String(e?.source ?? '').endsWith(':zurueck')) continue;
    const name = nameVon(e);
    if (!name) continue;

    const schluessel = `${typ}|${aktion}`;
    if (!gruppen.has(schluessel)) gruppen.set(schluessel, new Set());
    gruppen.get(schluessel).add(name);
  }

  const zeilen = [];
  for (const [schluessel, namen] of gruppen) {
    const [typ, aktion] = schluessel.split('|');
    const [einzahl, mehrzahl] = TYP_LABEL[typ] || [typ, typ];
    zeilen.push(`${namen.size > 1 ? mehrzahl : einzahl} ${AKTION_LABEL[aktion]}: ${[...namen].join(', ')}`);
  }
  return zeilen;
}

/**
 * Findet die Grenze, ab der ein Abend "neu" ist.
 *
 * Bevorzugt die ID des Changelog-Eintrags, mit dem die letzte Sitzung
 * angelegt wurde: Zeitstempel lösen in SQLite nur auf Sekunden auf, und
 * alles, was in derselben Sekunde wie die Sitzung passiert, fiele bei
 * einem Vergleich über die Zeit unter den Tisch. IDs sind eindeutig.
 *
 * @returns {{id: number}|{seit: string|null}}
 */
export function protokollGrenze(changelog) {
  const liste = Array.isArray(changelog) ? changelog : [];
  const sitzungen = liste.filter(
    (e) => e?.entity_type === 'session' && e?.action === 'create' && Number.isFinite(e?.id),
  );
  if (sitzungen.length > 0) {
    return { id: Math.max(...sitzungen.map((e) => e.id)) };
  }
  // Kein Eintrag mehr da (der Changelog ist gedeckelt): über die Zeit.
  return { seit: null };
}

/**
 * Baut den Entwurf einer neuen Sitzung.
 *
 * @param {object[]} sessions Bisherige Sitzungen
 * @param {object[]} changelog Änderungsprotokoll (neueste zuerst)
 * @param {string} [heute] ISO-Datum, sonst der heutige Tag
 */
export function entwurfAusChangelog(sessions, changelog, heute) {
  const liste = Array.isArray(sessions) ? sessions : [];
  const letzte = liste.reduce(
    (a, b) => ((b?.session_number ?? 0) > (a?.session_number ?? 0) ? b : a),
    null,
  );

  // Nur, was seit der letzten Sitzung passiert ist. Ohne diese Grenze
  // stünde bei der zweiten Sitzung noch einmal alles aus der ersten drin.
  const grenze = protokollGrenze(changelog);
  const relevant = typeof grenze.id === 'number'
    ? eintraegeSeit(changelog).filter((e) => (e?.id ?? 0) > grenze.id)
    : eintraegeSeit(changelog, letzte?.created_at);
  const notizen = relevant.filter(istSchnellnotiz).map((e) => `- ${alsObjekt(e.new_value).content}`);
  const zeilen = fasseZusammen(relevant.filter((e) => !istSchnellnotiz(e)));
  if (notizen.length) zeilen.push(`${SCHNELLNOTIZ_ORDNER}:\n${notizen.join('\n')}`);

  return {
    session_number: (letzte?.session_number ?? 0) + 1,
    date: heute || heuteLokal(),
    players_present: Array.isArray(letzte?.players_present) ? [...letzte.players_present] : [],
    summary: zeilen.join('\n'),
    decisions: '',
    cliffhanger: '',
    linked_scene_ids: [],
    // Kein Treffer heisst nicht "nichts passiert", sondern nur: aus dem
    // Protokoll liess sich nichts ableiten. Die Oberfläche sagt das.
    ausProtokoll: zeilen.length,
  };
}

/**
 * Entwurf für "Abend abschliessen": der Protokollentwurf aus den
 * Änderungen, ergänzt um die Chronik-Einträge und eine Würfelbilanz des
 * Abends (alles seit der letzten Sitzung).
 *
 * @param {{sessions: object[], changelog: object[], chronik?: object[], wuerfe?: object[], t: Function, heute?: string}} daten
 */
export function abendEntwurf({ sessions, changelog, chronik = [], wuerfe = [], t, heute }) {
  const { ausProtokoll, ...entwurf } = entwurfAusChangelog(sessions, changelog, heute);
  const seit = (Array.isArray(sessions) ? sessions : [])
    .map((s) => s?.created_at).filter(Boolean).sort().at(-1) ?? null;
  const neu = (zeit) => !seit || String(zeit ?? '') > seit;

  const teile = [];
  if (entwurf.summary) teile.push(entwurf.summary);

  const ereignisse = chronik.filter((e) => neu(e.created_at)).map((e) => `- ${e.text}`);
  if (ereignisse.length) teile.push(`${t('eveningChronicle')}\n${ereignisse.join('\n')}`);

  const abend = wuerfe.filter((w) => neu(w.timestamp));
  if (abend.length) {
    const zaehle = (anfang) => abend.filter((w) => String(w.outcome ?? '').startsWith(anfang)).length;
    teile.push(t('eveningDice', { n: abend.length, gold: zaehle('Kritischer Erfolg'), schwarz: zaehle('Kritischer Misserfolg') }));
  }

  return { ...entwurf, summary: teile.join('\n\n'), ausProtokoll };
}
