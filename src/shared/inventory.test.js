import { describe, it, expect } from 'vitest';
import {
  vergleichsName, findeImKatalog, inventarErgaenzen, inventarEntfernen, traegerNachGegenstand, verteileBeute,
} from './inventory.js';

const katalog = [
  { id: 1, name: 'Laterne des Hafenmeisters', rarity: 'Selten' },
  { id: 2, name: 'Rostiger Dietrich', rarity: 'Gewöhnlich' },
];

describe('vergleichsName', () => {
  it('ignoriert Schreibweise und doppelte Leerzeichen', () => {
    expect(vergleichsName('  Laterne   DES Hafenmeisters ')).toBe('laterne des hafenmeisters');
  });

  it('verkraftet Unfug', () => {
    expect(vergleichsName(null)).toBe('');
    expect(vergleichsName(undefined)).toBe('');
    expect(vergleichsName(42)).toBe('42');
  });
});

describe('findeImKatalog', () => {
  it('findet einen Gegenstand unabhängig von der Schreibweise', () => {
    expect(findeImKatalog('laterne des hafenmeisters', katalog)?.id).toBe(1);
    expect(findeImKatalog('  Rostiger  Dietrich ', katalog)?.id).toBe(2);
  });

  it('liefert null für einen frei eingetippten Eintrag', () => {
    // Ein Inventar darf Dinge enthalten, die nicht im Katalog stehen —
    // ohne diese Toleranz müsste man jede Kleinigkeit erst anlegen.
    expect(findeImKatalog('Zwei Kupfermünzen', katalog)).toBeNull();
  });

  it('verkraftet einen leeren Katalog und leere Namen', () => {
    expect(findeImKatalog('Laterne', [])).toBeNull();
    expect(findeImKatalog('', katalog)).toBeNull();
    expect(findeImKatalog('Laterne', null)).toBeNull();
  });
});

describe('inventarErgaenzen', () => {
  it('hängt hinten an und lässt Bestehendes stehen', () => {
    expect(inventarErgaenzen(['Seil'], 'Laterne')).toEqual(['Seil', 'Laterne']);
  });

  it('erlaubt Doppelte', () => {
    // Zwei Dolche sind zwei Einträge, kein Fehler.
    expect(inventarErgaenzen(['Dolch'], 'Dolch')).toEqual(['Dolch', 'Dolch']);
  });

  it('weist leere Namen ab', () => {
    // Sonst entstünde eine unsichtbare Zeile im Charakterbogen.
    expect(inventarErgaenzen(['Seil'], '   ')).toEqual(['Seil']);
    expect(inventarErgaenzen(['Seil'], null)).toEqual(['Seil']);
  });

  it('räumt den Namen dabei auf', () => {
    expect(inventarErgaenzen([], '  Laterne   des  Hafenmeisters ')).toEqual(['Laterne des Hafenmeisters']);
  });

  it('verkraftet ein kaputtes Inventar', () => {
    expect(inventarErgaenzen(null, 'Seil')).toEqual(['Seil']);
    expect(inventarErgaenzen(['Seil', null, 7], 'Laterne')).toEqual(['Seil', 'Laterne']);
  });
});

describe('traegerNachGegenstand', () => {
  const figuren = [
    { name: 'Alrik', inventory: ['Laterne des Hafenmeisters', 'Seil', 'Seil'] },
    { name: 'Bela', inventory: ['laterne  des hafenmeisters'] },
    { name: 'Cara', inventory: [] },
  ];

  it('nennt alle Trägerinnen eines Gegenstands', () => {
    const karte = traegerNachGegenstand(figuren);
    expect(karte.get(vergleichsName('Laterne des Hafenmeisters')))
      .toEqual([{ name: 'Alrik', anzahl: 1 }, { name: 'Bela', anzahl: 1 }]);
  });

  it('zählt Mehrfachbesitz je Figur zusammen', () => {
    const karte = traegerNachGegenstand(figuren);
    expect(karte.get('seil')).toEqual([{ name: 'Alrik', anzahl: 2 }]);
  });

  it('führt Gegenstände ohne Träger gar nicht auf', () => {
    expect(traegerNachGegenstand(figuren).has('dietrich')).toBe(false);
  });

  it('verkraftet fehlende und kaputte Inventare', () => {
    expect(traegerNachGegenstand([{ name: 'X' }]).size).toBe(0);
    expect(traegerNachGegenstand([{ name: 'X', inventory: 'kaputt' }]).size).toBe(0);
    expect(traegerNachGegenstand(null).size).toBe(0);
  });
});

describe('inventarEntfernen', () => {
  it('nimmt genau ein Exemplar weg', () => {
    // Der eigentliche Fehler: vorher fielen alle drei auf einmal weg.
    const { inventar, entfernt } = inventarEntfernen(['Dolch', 'Dolch', 'Dolch'], 'Dolch');
    expect(inventar).toEqual(['Dolch', 'Dolch']);
    expect(entfernt).toBe('Dolch');
  });

  it('bevorzugt den exakten Treffer vor dem Teiltreffer', () => {
    // "Dolch" meint den Dolch, nicht den Dolch des Verräters — auch
    // wenn der Teilstring auf beide passt.
    const { inventar, entfernt } = inventarEntfernen(
      ['Dolch des Verräters', 'Dolch'], 'Dolch',
    );
    expect(entfernt).toBe('Dolch');
    expect(inventar).toEqual(['Dolch des Verräters']);
  });

  it('fällt auf den Teiltreffer zurück, wenn es keinen exakten gibt', () => {
    const { inventar, entfernt } = inventarEntfernen(['Dolch des Verräters', 'Seil'], 'verräter');
    expect(entfernt).toBe('Dolch des Verräters');
    expect(inventar).toEqual(['Seil']);
  });

  it('nimmt beim Teiltreffer nur den ersten', () => {
    const { inventar } = inventarEntfernen(
      ['Roter Trank', 'Blauer Trank', 'Grüner Trank'], 'trank',
    );
    expect(inventar).toEqual(['Blauer Trank', 'Grüner Trank']);
  });

  it('ignoriert Schreibweise und Leerzeichen', () => {
    expect(inventarEntfernen(['Laterne des Hafenmeisters'], '  laterne   DES hafenmeisters ').entfernt)
      .toBe('Laterne des Hafenmeisters');
  });

  it('meldet, wenn nichts passt', () => {
    const { inventar, entfernt } = inventarEntfernen(['Seil'], 'Schwert');
    expect(entfernt).toBeNull();
    expect(inventar).toEqual(['Seil']);
  });

  it('verkraftet Unfug', () => {
    expect(inventarEntfernen(null, 'Seil')).toEqual({ inventar: [], entfernt: null });
    expect(inventarEntfernen(['Seil'], '  ')).toEqual({ inventar: ['Seil'], entfernt: null });
  });
});

describe('verteileBeute', () => {
  const charaktere = [{ id: 1, inventory: ['Seil'] }, { id: 2, inventory: [] }];
  const katalog = [{ name: 'Heiltrank' }];

  it('hängt an die Inventare der Beschenkten an und meldet Neues für den Katalog', () => {
    const { inventare, neueImKatalog } = verteileBeute([
      { name: 'Heiltrank', an: 1 },
      { name: ' Goldring ', an: 1 },
      { name: 'goldring', an: 2 },
      { name: 'Liegt rum', an: null },
      { name: '  ', an: 2 },
    ], charaktere, katalog);
    expect(inventare).toEqual([
      { id: 1, inventory: ['Seil', 'Heiltrank', 'Goldring'] },
      { id: 2, inventory: ['goldring'] },
    ]);
    expect(neueImKatalog).toEqual(['Goldring']);
  });

  it('ignoriert unbekannte Empfänger', () => {
    expect(verteileBeute([{ name: 'X', an: 99 }], charaktere, katalog)).toEqual({ inventare: [], neueImKatalog: [] });
  });
});
