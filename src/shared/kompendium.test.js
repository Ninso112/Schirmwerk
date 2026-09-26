import { describe, it, expect } from 'vitest';
import { baueKompendium, kompendiumAlsMarkdown } from './kompendium.js';

const t = (key, p) => (p ? `${key}${JSON.stringify(p)}` : key);

const daten = {
  scenes: [
    { id: 2, title: 'Später', act: 1, chapter: 2, status: 'Geplant', description: 'GEPLANT' },
    { id: 1, title: 'Hafen', act: 1, chapter: 1, status: 'Aktiv', description: 'Nebel.', dm_notes: 'GEHEIM-SZENE' },
  ],
  plotHooks: [{ id: 1, description: 'GEHEIM-HOOK', resolved: 0 }],
  npcs: [{ id: 1, name: 'Bela', role: 'Händlerin', description: 'Freundlich.', motivation: 'GEHEIM-MOTIV', notes: 'GEHEIM-NPC', bekannt: 1 }],
  locations: [{ id: 1, name: 'Ravenna', type: 'Stadt', secrets: 'GEHEIM-ORT', bekannt: 1 }],
  factions: [{ id: 1, name: 'Gilde', goals: 'GEHEIM-ZIEL', secrets: 'GEHEIM-FRAKTION', bekannt: 1 }],
  items: [{ id: 1, name: 'Laterne', quantity: 2, notes: 'GEHEIM-ITEM' }],
  notes: [{ id: 1, title: 'GEHEIM-NOTIZ', content: 'x' }],
  randomTables: [{ id: 1, name: 'GEHEIM-TABELLE', entries: ['a'] }],
  sessions: [{ id: 1, session_number: 2, summary: 'Zweite' }, { id: 2, session_number: 1, summary: 'Erste' }],
};

describe('Kompendium', () => {
  it('nimmt für die Spielleitung alles mit, in Spielreihenfolge', () => {
    const md = kompendiumAlsMarkdown('Ravenna', 'Stand', baueKompendium(daten, { t }));
    for (const geheim of ['GEHEIM-SZENE', 'GEHEIM-HOOK', 'GEHEIM-MOTIV', 'GEHEIM-ORT', 'GEHEIM-FRAKTION', 'GEHEIM-ITEM', 'GEHEIM-NOTIZ', 'GEHEIM-TABELLE', 'GEPLANT']) {
      expect(md).toContain(geheim);
    }
    expect(md.indexOf('### Hafen')).toBeLessThan(md.indexOf('### Später'));
    expect(md.indexOf('Erste')).toBeLessThan(md.indexOf('Zweite'));
  });

  it('lässt in der Spielerfassung alles hinter dem Schirm weg', () => {
    const md = kompendiumAlsMarkdown('Ravenna', 'Stand', baueKompendium(daten, { t, fuerSpieler: true }));
    expect(md).not.toMatch(/GEHEIM|GEPLANT/);
    expect(md).toContain('### Hafen');
    expect(md).toContain('Freundlich.');
  });

  it('lässt leere Felder und leere Kapitel weg', () => {
    const kapitel = baueKompendium({ locations: [{ id: 1, name: 'Leer', description: '  ' }] }, { t });
    expect(kapitel).toEqual([{ titel: 'netzLocations', eintraege: [{ titel: 'Leer', untertitel: '', felder: [] }] }]);
  });
});

describe('Kompendium – Beziehungen', () => {
  it('nennt die Beziehungen eines Charakters beim Namen und lässt Gelöschtes weg', () => {
    const kapitel = baueKompendium({
      npcs: [{ id: 1, name: 'Bela' }],
      characters: [{ id: 7, name: 'Alrik', relationships: [{ typ: 'npc', id: 1, text: 'schuldet ihr Geld' }, { typ: 'npc', id: 9, text: 'weg' }] }],
    }, { t });
    const alrik = kapitel.find((k) => k.titel === 'tabCharacters').eintraege[0];
    expect(alrik.felder).toContainEqual(['charRelations', 'Bela — schuldet ihr Geld']);
  });
});

describe('Kompendium – Hinweise', () => {
  it('zeigt Spielern nur enthüllte Hinweise', () => {
    const daten = { clues: [{ title: 'Offen', text: 'a', revealed: 1 }, { title: 'GEHEIM-HINWEIS', text: 'b', revealed: 0, notes: 'x' }] };
    expect(kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t, fuerSpieler: true }))).not.toContain('GEHEIM-HINWEIS');
    expect(kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t }))).toContain('GEHEIM-HINWEIS');
  });
});

describe('Kompendium – Gegenstände', () => {
  it('zeigt Spielern nur, was die Gruppe trägt — nicht die noch versteckte Beute', () => {
    const daten = {
      characters: [{ id: 1, name: 'Alrik', inventory: ['laterne'] }],
      items: [{ id: 1, name: 'Laterne' }, { id: 2, name: 'GEHEIM-SCHATZ', location_id: 4 }],
    };
    const spieler = kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t, fuerSpieler: true }));
    expect(spieler).toContain('### Laterne');
    expect(spieler).not.toContain('GEHEIM-SCHATZ');
    expect(kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t }))).toContain('GEHEIM-SCHATZ');
  });
});

describe('Kompendium – den Spielern bekannt', () => {
  it('lässt unbekannte NSCs, Orte und Fraktionen aus der Spielerfassung weg', () => {
    const daten = {
      npcs: [{ id: 1, name: 'Wirt', bekannt: 1 }, { id: 2, name: 'GEHEIM-SCHURKE', bekannt: 0 }],
      locations: [{ id: 1, name: 'Markt', bekannt: 1 }, { id: 2, name: 'GEHEIM-VERSTECK' }],
      factions: [{ id: 1, name: 'Gilde', bekannt: 1 }, { id: 2, name: 'GEHEIM-KULT', bekannt: 0 }],
    };
    const spieler = kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t, fuerSpieler: true }));
    expect(spieler).toContain('### Wirt');
    expect(spieler).toContain('### Markt');
    expect(spieler).toContain('### Gilde');
    expect(spieler).not.toContain('GEHEIM');
    const sl = kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t }));
    for (const g of ['GEHEIM-SCHURKE', 'GEHEIM-VERSTECK', 'GEHEIM-KULT']) expect(sl).toContain(g);
  });
});

describe('Kompendium – Spielerfassung verrät Unbekanntes nicht über Umwege', () => {
  it('weder als Fraktion eines bekannten NSC noch als Beziehungsziel', () => {
    const daten = {
      characters: [{ id: 1, name: 'Alrik', relationships: [{ typ: 'npc', id: 2, text: 'wird beschattet' }, { typ: 'npc', id: 3, text: 'Freund' }] }],
      npcs: [{ id: 2, name: 'GEHEIM-SCHURKE', bekannt: 0 }, { id: 3, name: 'Wirt', faction: 'GEHEIM-KULT', bekannt: 1 }],
      factions: [{ id: 1, name: 'GEHEIM-KULT', bekannt: 0 }],
    };
    const spieler = kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t, fuerSpieler: true }));
    expect(spieler).toContain('Wirt');
    expect(spieler).not.toContain('GEHEIM');
    const sl = kompendiumAlsMarkdown('K', 'S', baueKompendium(daten, { t }));
    expect(sl).toContain('GEHEIM-SCHURKE');
    expect(sl).toContain('GEHEIM-KULT');
  });
});
