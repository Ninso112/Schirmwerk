import { describe, it, expect } from 'vitest';
import { leseZiele, neuesZiel, schritt, istErreicht, abendeSeit, stagnierendeZiele } from './ziele.js';
import { stimmungVon } from './stimmung.js';
import { pruefeKonsistenz } from './konsistenz.js';
import { vergesseneNpcs, vorbereitungsFakten } from './vorbereitung.js';

const sitzungen = ['2026-09-01', '2026-09-08', '2026-09-15'].map((d, i) => ({ id: i, created_at: `${d} 20:00:00` })).reverse();

describe('Persönliche Ziele', () => {
  it('liest robust und klemmt den Fortschritt', () => {
    expect(leseZiele('kaputt')).toEqual([]);
    const [z] = leseZiele([{ text: ' Rache ', schritte: 99, erreicht: -2 }, { text: '' }]);
    expect(z).toMatchObject({ text: 'Rache', schritte: 10, erreicht: 0 });
  });
  it('zählt Schritte und erkennt das Erreichen', () => {
    let z = neuesZiel('Den Vater finden', '2026-09-01T00:00:00.000Z');
    z = schritt(schritt(schritt(schritt(z, 1), 1), 1), 1);
    expect(z.erreicht).toBe(3);
    expect(istErreicht(z)).toBe(true);
  });
  it('findet Ziele, für die seit drei Abenden nichts passiert ist', () => {
    const alt = { ...neuesZiel('Rache', '2026-08-30T00:00:00.000Z') };
    const frisch = { ...neuesZiel('Schwimmen lernen', '2026-09-10T00:00:00.000Z') };
    expect(abendeSeit(alt, sitzungen)).toBe(3);
    expect(abendeSeit(frisch, sitzungen)).toBe(1);
    const chars = [{ name: 'Alrik', ziele: JSON.stringify([alt, frisch]) }, { name: 'NSC', is_player_character: 0, ziele: [alt] }];
    expect(stagnierendeZiele(chars, sitzungen).map((s) => s.ziel.text)).toEqual(['Rache']);
  });
});

describe('Stimmung', () => {
  it('lässt nur bekannte Stimmungen durch', () => {
    expect(stimmungVon('nacht')).toBe('nacht');
    expect(stimmungVon('x" onload')).toBe('');
  });
});

describe('Konsistenzprüfung', () => {
  it('findet Tote, Verwaistes und abgelaufene Fristen', () => {
    const befunde = pruefeKonsistenz({
      szenen: [
        { id: 1, title: 'Hafen', status: 'Geplant', linked_npc_ids: [5, 99], linked_location_id: 77 },
        { id: 2, title: 'Markt', status: 'Aktiv', linked_npc_ids: '[]' },
        { id: 3, title: 'Gruft', status: 'Aktiv', linked_npc_ids: [] },
        { id: 4, title: 'Alt', status: 'Abgeschlossen', linked_npc_ids: [5] },
      ],
      npcs: [{ id: 5, name: 'Bela', hp_current: 0, hp_max: 10, location_id: 42 }],
      orte: [],
      hinweise: [{ title: 'Ring', linked_scene_id: 50 }, { title: 'Brief', revealed: 1, linked_scene_id: 1 }],
      hooks: [{ description: 'Wer?', resolved: 0, linked_scene_ids: [60] }],
      quests: [{ title: 'Fährmann', status: 'Aktiv', deadline_minutes: 10 }],
      kalender: { enabled: true, minuten: 20 },
    });
    expect(befunde.map((b) => b.key).sort()).toEqual([
      'konsFristAbgelaufen', 'konsHinweisVerwaist', 'konsHinweisVorSzene', 'konsHookVerwaist',
      'konsMehrereAktiv', 'konsNpcFehlt', 'konsNpcOrtFehlt', 'konsOrtFehlt', 'konsTotInSzene',
    ]);
  });
  it('ist bei stimmigen Daten still', () => {
    expect(pruefeKonsistenz({ szenen: [{ id: 1, title: 'A', status: 'Aktiv', linked_npc_ids: [] }] })).toEqual([]);
  });
});

describe('Sitzungsvorbereitung', () => {
  const npcs = [
    { id: 1, name: 'Vergessen', category: 'Story-NPC', hp_current: 10, hp_max: 10, updated_at: '2026-08-01 10:00:00' },
    { id: 2, name: 'In Szene', category: 'Story-NPC', hp_current: 10, hp_max: 10, updated_at: '2026-08-01 10:00:00' },
    { id: 3, name: 'Frisch', category: 'Story-NPC', hp_current: 10, hp_max: 10, updated_at: '2026-09-16 10:00:00' },
    { id: 4, name: 'Tot', category: 'Story-NPC', hp_current: 0, hp_max: 10, updated_at: '2026-08-01 10:00:00' },
  ];
  it('findet lange nicht gesehene NSCs', () => {
    const szenen = [{ status: 'Geplant', linked_npc_ids: [2] }];
    expect(vergesseneNpcs(npcs, szenen, sitzungen).map((n) => n.name)).toEqual(['Vergessen']);
    expect(vergesseneNpcs(npcs, szenen, sitzungen.slice(0, 2))).toEqual([]);
  });
  it('baut Faktenzeilen', () => {
    const t = (key, p) => `${key}:${JSON.stringify(p ?? {})}`;
    const zeilen = vorbereitungsFakten({
      sessions: [{ ...sitzungen[0], cliffhanger: 'Ein Schuss' }, ...sitzungen.slice(1)],
      hooks: [{ description: 'Wer zahlt?', resolved: 0 }], quests: [], npcs, szenen: [],
      charaktere: [{ name: 'Alrik', ziele: [{ text: 'Rache', geaendert: '2026-08-01T00:00:00.000Z' }] }],
      befunde: [{ key: 'konsOrtFehlt', params: { szene: 'X' } }],
    }, t);
    expect(zeilen.map((z) => z.split(':')[0])).toEqual(['prepFactCliff', 'prepFactHooks', 'prepFactNpcs', 'prepFactGoals', 'prepFactStale', 'prepFactIssues']);
  });
});

describe('Abenteuer-Import', async () => {
  const { teileText } = await import('./abenteuerImport.js');
  it('schneidet an Absatzgrenzen und hält die Obergrenze ein', () => {
    const text = ['a'.repeat(40), 'b'.repeat(40), 'c'.repeat(40)].join('\n\n');
    expect(teileText(text, 90)).toEqual([`${'a'.repeat(40)}\n\n${'b'.repeat(40)}`, 'c'.repeat(40)]);
  });
  it('zerlegt Riesenabsätze hart und verliert nichts', () => {
    const teile = teileText('x'.repeat(250), 100);
    expect(teile.map((t) => t.length)).toEqual([100, 100, 50]);
    expect(teileText('  \n\n ')).toEqual([]);
  });
});
