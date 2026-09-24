import { describe, it, expect } from 'vitest';
import { registriereAnfrage, beendeAnfrage, brecheAnfrageAb, brecheAlleAnfragenAb } from './laufendeAnfragen.js';

describe('laufende KI-Anfragen', () => {
  it('bricht einzeln und alle ab, beendete nicht mehr', () => {
    const a = registriereAnfrage('a');
    const b = registriereAnfrage('b');
    expect(brecheAnfrageAb('a')).toBe(true);
    expect(a.signal.aborted).toBe(true);
    expect(b.signal.aborted).toBe(false);

    beendeAnfrage('a');
    expect(brecheAnfrageAb('a')).toBe(false);

    brecheAlleAnfragenAb();
    expect(b.signal.aborted).toBe(true);
    beendeAnfrage('b');
  });
});
