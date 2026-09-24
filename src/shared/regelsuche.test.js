import { describe, it, expect } from 'vitest';
import { sucheImText, markiereTreffer } from './regelsuche.js';

const regeln = [
  'Einleitung. Hier geht es um Helden.',
  'Fernkampf: Wer schiesst, würfelt auf Schusswaffen. Fernkampf über 50 Meter ist erschwert.',
  'Nahkampf: Wer zuschlägt, würfelt auf Handgemenge. Deckung hilft auch im Fernkampf.',
].join('\n\n');

describe('Regelwerk-Suche', () => {
  it('findet Absätze mit allen Wörtern, meistgenannte zuerst', () => {
    const treffer = sucheImText(regeln, 'fernkampf');
    expect(treffer).toHaveLength(2);
    expect(treffer[0].ausschnitt).toMatch(/^Fernkampf: Wer schiesst/);
    expect(sucheImText(regeln, 'Fernkampf Deckung')).toHaveLength(1);
  });

  it('kürzt lange Absätze auf einen Ausschnitt um den Treffer', () => {
    const lang = `${'x '.repeat(500)}Initiative ist W10.${' y'.repeat(500)}`;
    const [t] = sucheImText(lang, 'initiative', { umfeld: 40 });
    expect(t.ausschnitt.startsWith('…')).toBe(true);
    expect(t.ausschnitt.endsWith('…')).toBe(true);
    expect(t.ausschnitt).toContain('Initiative ist W10.');
  });

  it('liefert nichts für zu kurze Anfragen oder ohne Text', () => {
    expect(sucheImText(regeln, 'a')).toEqual([]);
    expect(sucheImText('', 'Fernkampf')).toEqual([]);
  });

  it('markiert die Suchwörter', () => {
    expect(markiereTreffer('Im Fernkampf zählt', 'fernkampf')).toEqual([
      { text: 'Im ', treffer: false }, { text: 'Fernkampf', treffer: true }, { text: ' zählt', treffer: false },
    ]);
  });
});
