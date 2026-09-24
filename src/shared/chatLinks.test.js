import { describe, it, expect } from 'vitest';
import { verlinkeNamen, leseLinkZiel, linkZiel } from './chatLinks.js';

const eintraege = [
  { name: 'Bela Krämer', type: 'npcs', id: 2 },
  { name: 'Bela', type: 'characters', id: 9 },
  { name: 'Ravenna', type: 'locations', id: 4 },
  { name: 'Ed', type: 'npcs', id: 5 },
  { name: 'Wache', type: 'npcs', id: 6 },
  { name: 'Wache', type: 'npcs', id: 7 },
];

describe('Chat-Links', () => {
  it('verlinkt die erste Erwähnung, längere Namen zuerst', () => {
    expect(verlinkeNamen('Bela Krämer wartet in Ravenna. Bela Krämer lächelt. Bela nickt.', eintraege)).toBe(
      '[Bela Krämer](schirmwerk:npcs/2) wartet in [Ravenna](schirmwerk:locations/4). Bela Krämer lächelt. '
      + '[Bela](schirmwerk:characters/9) nickt.',
    );
  });

  it('trifft nur ganze Wörter und keine kurzen oder doppelten Namen', () => {
    expect(verlinkeNamen('Ravennas Hafen, Edda und die Wache.', eintraege)).toBe('Ravennas Hafen, Edda und die Wache.');
  });

  it('lässt Code und vorhandene Links unberührt', () => {
    const text = '`Ravenna` und [Ravenna](https://x.de) und ```\nRavenna\n```, danach Ravenna.';
    expect(verlinkeNamen(text, eintraege)).toBe(
      '`Ravenna` und [Ravenna](https://x.de) und ```\nRavenna\n```, danach [Ravenna](schirmwerk:locations/4).',
    );
  });

  it('lässt nackte URLs heil', () => {
    expect(verlinkeNamen('Siehe https://wiki.de/Ravenna und Ravenna.', eintraege))
      .toBe('Siehe https://wiki.de/Ravenna und [Ravenna](schirmwerk:locations/4).');
  });

  it('liest nur eigene Links zurück', () => {
    expect(leseLinkZiel(linkZiel('npcs', 2))).toEqual({ type: 'npcs', id: 2 });
    expect(leseLinkZiel('https://x.de')).toBeNull();
    expect(leseLinkZiel('schirmwerk:npcs/abc')).toBeNull();
  });
});
