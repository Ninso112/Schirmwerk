import { describe, it, expect } from 'vitest';
import { feldAenderungen, anzeigeWert } from './verlauf.js';

describe('Verlauf', () => {
  it('nennt nur tatsächlich geänderte, inhaltliche Felder', () => {
    const eintrag = {
      action: 'update',
      old_value: JSON.stringify({ id: 2, name: 'Bela', disposition: 'Freundlich', notes: '', updated_at: 'x', linked_npc_ids: '[1]' }),
      new_value: JSON.stringify({ name: 'Bela', disposition: 'Feindselig', notes: 'Verrat!', updated_at: 'y', linked_npc_ids: [1] }),
    };
    expect(feldAenderungen(eintrag)).toEqual([
      { feld: 'disposition', alt: 'Freundlich', neu: 'Feindselig' },
      { feld: 'notes', alt: '—', neu: 'Verrat!' },
    ]);
  });

  it('liefert für Anlegen und Löschen keine Feldliste', () => {
    expect(feldAenderungen({ action: 'create', new_value: '{"name":"x"}' })).toEqual([]);
  });

  it('kürzt lange Werte', () => {
    expect(anzeigeWert('x'.repeat(200), 10)).toBe('xxxxxxxxx…');
    expect(anzeigeWert(null)).toBe('—');
  });
});
