// Beziehungsnetz: wer mit wem zu tun hat. Baut aus den vorhandenen
// Verknüpfungen (Ort eines NSC, Fraktion, verknüpfte NSCs an Orten,
// Szenen und Fraktionen) Knoten und Kanten und legt sie aus.

/** Knotentyp → Treffer-Typ der Suche (für den Sprung zum Eintrag). */
export const NETZ_TYPEN = {
  character: 'characters',
  npc: 'npcs',
  location: 'locations',
  faction: 'factions',
  scene: 'story_scenes',
};

const ids = (wert) => (Array.isArray(wert) ? wert : []).filter(Number.isInteger);

// Worauf eine Beziehung (eines Spielercharakters oder NSC) zeigen darf.
export const BEZIEHUNGS_ZIELE = ['character', 'npc', 'faction', 'location'];

/**
 * Beziehungen einer Figur (Spalte characters.relationships bzw. npcs.relationships):
 * [{typ, id, text}], z.B. {typ: 'npc', id: 2, text: 'schuldet ihr Geld'}.
 * Unbrauchbare Einträge (auch aus alten Freitext-Listen) fallen weg.
 */
export function leseBeziehungen(roh) {
  let liste = roh;
  if (typeof liste === 'string') {
    try { liste = JSON.parse(liste); } catch { liste = []; }
  }
  return (Array.isArray(liste) ? liste : [])
    .filter((b) => b && BEZIEHUNGS_ZIELE.includes(b.typ) && Number.isInteger(b.id))
    .map((b) => ({ typ: b.typ, id: b.id, text: String(b.text ?? '').trim() }));
}

/** Name des Ziels einer Beziehung, oder null, wenn es nicht (mehr) existiert. */
export function beziehungsZielName(b, { characters = [], npcs = [], factions = [], locations = [] }) {
  const liste = { character: characters, npc: npcs, faction: factions, location: locations }[b.typ] || [];
  return liste.find((e) => e.id === b.id)?.name ?? null;
}

/**
 * @param {{npcs?: object[], locations?: object[], factions?: object[], scenes?: object[]}} daten
 * @returns {{knoten: Array<{id: string, typ: string, name: string, eintragId: number}>, kanten: Array<[string, string]>}}
 */
export function baueNetz({ characters = [], npcs = [], locations = [], factions = [], scenes = [] } = {}) {
  const knoten = [
    ...characters.map((c) => ({ id: `character:${c.id}`, typ: 'character', name: c.name, eintragId: c.id })),
    ...npcs.map((n) => ({ id: `npc:${n.id}`, typ: 'npc', name: n.name, eintragId: n.id })),
    ...locations.map((l) => ({ id: `location:${l.id}`, typ: 'location', name: l.name, eintragId: l.id })),
    ...factions.map((f) => ({ id: `faction:${f.id}`, typ: 'faction', name: f.name, eintragId: f.id })),
    ...scenes.map((s) => ({ id: `scene:${s.id}`, typ: 'scene', name: s.title, eintragId: s.id })),
  ];
  const vorhanden = new Set(knoten.map((k) => k.id));

  // Ungerichtet und ohne Doppel: "NSC am Ort" steht oft auf beiden Seiten.
  const kanten = new Map();
  const verbinde = (a, b) => {
    if (a === b || !vorhanden.has(a) || !vorhanden.has(b)) return;
    kanten.set(a < b ? `${a}|${b}` : `${b}|${a}`, a < b ? [a, b] : [b, a]);
  };

  // NSCs nennen ihre Fraktion nur beim Namen.
  const fraktionNachName = new Map(factions.map((f) => [String(f.name).trim().toLowerCase(), f.id]));
  for (const n of npcs) {
    if (Number.isInteger(n.location_id)) verbinde(`npc:${n.id}`, `location:${n.location_id}`);
    const fraktion = fraktionNachName.get(String(n.faction ?? '').trim().toLowerCase());
    if (fraktion !== undefined) verbinde(`npc:${n.id}`, `faction:${fraktion}`);
  }
  for (const l of locations) for (const id of ids(l.linked_npc_ids)) verbinde(`location:${l.id}`, `npc:${id}`);
  for (const f of factions) for (const id of ids(f.related_npc_ids)) verbinde(`faction:${f.id}`, `npc:${id}`);
  for (const c of characters) {
    for (const b of leseBeziehungen(c.relationships)) verbinde(`character:${c.id}`, `${b.typ}:${b.id}`);
  }
  for (const n of npcs) {
    for (const b of leseBeziehungen(n.relationships)) verbinde(`npc:${n.id}`, `${b.typ}:${b.id}`);
  }
  for (const s of scenes) {
    for (const id of ids(s.linked_npc_ids)) verbinde(`scene:${s.id}`, `npc:${id}`);
    if (Number.isInteger(s.linked_location_id)) verbinde(`scene:${s.id}`, `location:${s.linked_location_id}`);
  }
  return { knoten, kanten: [...kanten.values()] };
}

/**
 * Kräftebasiertes Layout (Fruchterman-Reingold): verbundene Knoten ziehen
 * sich an, alle stossen sich ab. Deterministisch — gleiche Daten, gleiches
 * Bild —, weil die Startpositionen auf einem Kreis liegen statt zufällig.
 *
 * ponytail: O(n²) je Schritt; bei einigen hundert Knoten noch flink, für
 * tausende bräuchte es ein Gitter oder Barnes-Hut.
 *
 * @returns {Map<string, {x: number, y: number}>}
 */
export function layoutNetz(knoten, kanten, { breite = 1000, hoehe = 700, schritte = 300 } = {}) {
  const n = knoten.length;
  const pos = new Map();
  if (n === 0) return pos;
  knoten.forEach((k, i) => {
    const winkel = (2 * Math.PI * i) / n;
    pos.set(k.id, { x: breite / 2 + (breite / 3) * Math.cos(winkel), y: hoehe / 2 + (hoehe / 3) * Math.sin(winkel) });
  });
  if (n === 1) return pos;

  // Gedeckelt: bei wenigen Knoten flögen sie sonst bis an die Ränder.
  const ideal = Math.min(160, Math.sqrt((breite * hoehe) / n) * 0.8);
  let temperatur = breite / 10;
  const rand = 40;

  for (let schritt = 0; schritt < schritte; schritt++) {
    const verschiebung = new Map(knoten.map((k) => [k.id, { x: 0, y: 0 }]));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = pos.get(knoten[i].id);
        const b = pos.get(knoten[j].id);
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        // Deckungsgleiche Knoten auseinanderschubsen, ohne Zufall.
        if (dx === 0 && dy === 0) { dx = 0.01 * (i - j); dy = 0.01; }
        const abstand = Math.hypot(dx, dy);
        const kraft = (ideal * ideal) / abstand;
        const va = verschiebung.get(knoten[i].id);
        const vb = verschiebung.get(knoten[j].id);
        va.x += (dx / abstand) * kraft; va.y += (dy / abstand) * kraft;
        vb.x -= (dx / abstand) * kraft; vb.y -= (dy / abstand) * kraft;
      }
    }
    for (const [von, zu] of kanten) {
      const a = pos.get(von);
      const b = pos.get(zu);
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const abstand = Math.max(0.01, Math.hypot(dx, dy));
      const kraft = (abstand * abstand) / ideal;
      const va = verschiebung.get(von);
      const vb = verschiebung.get(zu);
      va.x -= (dx / abstand) * kraft; va.y -= (dy / abstand) * kraft;
      vb.x += (dx / abstand) * kraft; vb.y += (dy / abstand) * kraft;
    }
    for (const k of knoten) {
      const v = verschiebung.get(k.id);
      const laenge = Math.max(0.01, Math.hypot(v.x, v.y));
      const p = pos.get(k.id);
      p.x = Math.min(breite - rand, Math.max(rand, p.x + (v.x / laenge) * Math.min(laenge, temperatur)));
      p.y = Math.min(hoehe - rand, Math.max(rand, p.y + (v.y / laenge) * Math.min(laenge, temperatur)));
    }
    temperatur = Math.max(1, temperatur * 0.98);
  }
  return pos;
}
