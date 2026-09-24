import { describe, it, expect } from 'vitest';
import { baueNetz, layoutNetz, leseBeziehungen, beziehungsZielName } from './beziehungsnetz.js';

const daten = {
  npcs: [
    { id: 1, name: 'Bela', location_id: 10, faction: ' krämergilde ' },
    { id: 2, name: 'Bram', location_id: 99 },
  ],
  locations: [{ id: 10, name: 'Ravenna', linked_npc_ids: [1, 2] }],
  factions: [{ id: 20, name: 'Krämergilde', related_npc_ids: [1, 'x'] }],
  scenes: [{ id: 30, title: 'Hafen', linked_npc_ids: [2], linked_location_id: 10 }],
};

describe('Beziehungsnetz', () => {
  it('verbindet über alle vorhandenen Verknüpfungen, ohne Doppel', () => {
    const { knoten, kanten } = baueNetz(daten);
    expect(knoten).toHaveLength(5);
    expect(kanten.map((k) => k.join(' ')).sort()).toEqual([
      'faction:20 npc:1', // Fraktion per Name (Gross/Klein, Leerzeichen egal) und per related_npc_ids — einmal
      'location:10 npc:1', // location_id und linked_npc_ids — einmal
      'location:10 npc:2',
      'location:10 scene:30',
      'npc:2 scene:30',
    ]);
  });

  it('ignoriert Verweise auf gelöschte Einträge', () => {
    // Bram steht an Ort 99, den es nicht (mehr) gibt.
    const { kanten } = baueNetz(daten);
    expect(kanten.flat()).not.toContain('location:99');
  });

  it('legt deterministisch und innerhalb der Fläche aus', () => {
    const { knoten, kanten } = baueNetz(daten);
    const a = layoutNetz(knoten, kanten, { breite: 800, hoehe: 600 });
    const b = layoutNetz(knoten, kanten, { breite: 800, hoehe: 600 });
    expect([...a.entries()]).toEqual([...b.entries()]);
    for (const { x, y } of a.values()) {
      expect(x).toBeGreaterThanOrEqual(40); expect(x).toBeLessThanOrEqual(760);
      expect(y).toBeGreaterThanOrEqual(40); expect(y).toBeLessThanOrEqual(560);
    }
  });

  it('zieht Verbundene näher zusammen als Unverbundene', () => {
    const knoten = ['a', 'b', 'c'].map((id) => ({ id }));
    const pos = layoutNetz(knoten, [['a', 'b']]);
    const d = (p, q) => Math.hypot(pos.get(p).x - pos.get(q).x, pos.get(p).y - pos.get(q).y);
    expect(d('a', 'b')).toBeLessThan(d('a', 'c'));
  });
});

describe('Beziehungen der Spielercharaktere', () => {
  it('liest nur gültige Einträge, auch aus JSON-Text', () => {
    const roh = JSON.stringify([{ typ: 'npc', id: 1, text: ' schuldet Geld ' }, { typ: 'item', id: 2 }, 'Freitext', { typ: 'npc', id: '3' }]);
    expect(leseBeziehungen(roh)).toEqual([{ typ: 'npc', id: 1, text: 'schuldet Geld' }]);
    expect(leseBeziehungen('kaputt')).toEqual([]);
  });

  it('verbindet Charaktere mit ihren Zielen im Netz', () => {
    const { knoten, kanten } = baueNetz({
      ...daten,
      characters: [
        { id: 7, name: 'Alrik', relationships: [{ typ: 'npc', id: 1 }, { typ: 'character', id: 8 }, { typ: 'faction', id: 99 }] },
        { id: 8, name: 'Bela', relationships: [] },
      ],
    });
    expect(knoten.filter((k) => k.typ === 'character')).toHaveLength(2);
    const vonAlrik = kanten.filter((k) => k.includes('character:7')).map((k) => k.join(' ')).sort();
    expect(vonAlrik).toEqual(['character:7 character:8', 'character:7 npc:1']);
  });

  it('nennt das Ziel beim Namen', () => {
    expect(beziehungsZielName({ typ: 'npc', id: 1 }, daten)).toBe('Bela');
    expect(beziehungsZielName({ typ: 'npc', id: 42 }, daten)).toBeNull();
  });
});
