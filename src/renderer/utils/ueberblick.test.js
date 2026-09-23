import { describe, it, expect } from 'vitest';
import { naechsteSzene } from './ueberblick.js';

describe('naechsteSzene', () => {
  it('bevorzugt die laufende vor einer früheren geplanten Szene', () => {
    const szenen = [
      { id: 1, status: 'Geplant' },
      { id: 2, status: 'Aktiv' },
    ];
    expect(naechsteSzene(szenen).id).toBe(2);
  });

  it('nimmt sonst die erste geplante und übergeht Abgeschlossenes', () => {
    expect(naechsteSzene([{ id: 1, status: 'Abgeschlossen' }, { id: 2, status: 'Geplant' }]).id).toBe(2);
    expect(naechsteSzene([])).toBeNull();
  });
});
