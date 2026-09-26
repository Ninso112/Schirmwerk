import { describe, it, expect, vi, afterEach } from 'vitest';
import { htmlZuText, listeWikiAbenteuer, ladeWikiAbenteuer, ladeWikiBild } from './wikiAbenteuer.js';

afterEach(() => vi.unstubAllGlobals());

describe('htmlZuText', () => {
  it('lässt ungültige Zeichenverweise stehen, statt zu werfen', () => {
    expect(htmlZuText('<p>a &#99999999; &#x41;</p>')).toBe('a &#99999999; A');
  });

  it('macht aus Wiki-HTML lesbaren Text mit Überschriften und Listen', () => {
    const html = '<h2><span class="mw-headline">Setting</span></h2><p>Nebel &amp; Regen.<br>Zweite Zeile</p>'
      + '<ul><li>Laterne</li><li>Seil</li></ul><script>boese()</script>'
      + '<div>Video laden</div><div>YouTube</div><table><tr><td>A</td><td>B</td></tr></table>';
    expect(htmlZuText(html)).toBe('## Setting\n\nNebel & Regen.\nZweite Zeile\n\n- Laterne\n- Seil\n\nA B');
  });
});

describe('Wiki-Abfragen', () => {
  it('fragt nur howtobeahero.de, listet ohne Doppel und mit Vorrang der offiziellen', async () => {
    const urls = [];
    vi.stubGlobal('fetch', async (url) => {
      urls.push(url);
      const kategorie = new URL(url).searchParams.get('cmtitle');
      const titel = kategorie === 'Kategorie:Offizielle Abenteuer' ? ['Dysnomia'] : ['Dysnomia', 'Nordlichter'];
      return { ok: true, json: async () => ({ query: { categorymembers: titel.map((title) => ({ title })) } }) };
    });
    expect(await listeWikiAbenteuer()).toEqual([
      { titel: 'Dysnomia', art: 'offiziell' },
      { titel: 'Nordlichter', art: 'bestaetigt' },
    ]);
    expect(urls.every((u) => u.startsWith('https://howtobeahero.de/api.php?'))).toBe(true);
  });

  it('lädt ein Abenteuer mit Quelle und Lizenz', async () => {
    vi.stubGlobal('fetch', async (url) => {
      const p = new URL(url).searchParams;
      if (p.get('action') === 'query') {
        expect(p.get('titles')).toBe('Wo ist Waldemar?');
        return { ok: true, json: async () => ({ query: { pages: [
          { title: 'Datei:Waldemar.png', imageinfo: [{ mime: 'image/png', width: 600, height: 600 }] },
          // Symbol, kein Spielmaterial:
          { title: 'Datei:Offiziell klein.png', imageinfo: [{ mime: 'image/png', width: 107, height: 29 }] },
          { title: 'Datei:Plan.pdf', imageinfo: [{ mime: 'application/pdf', width: 900, height: 900 }] },
        ] } }) };
      }
      expect(p.get('page')).toBe('Wo ist Waldemar?');
      return { ok: true, json: async () => ({ parse: { title: 'Wo ist Waldemar?', text: '<p>Oink.</p>' } }) };
    });
    const a = await ladeWikiAbenteuer('Wo ist Waldemar?');
    expect(a).toMatchObject({ titel: 'Wo ist Waldemar?', text: 'Oink.' });
    expect(a.bilder).toEqual([{ name: 'Waldemar.png', breite: 600, hoehe: 600, seite: 'https://howtobeahero.de/index.php?title=Datei%3AWaldemar.png' }]);
    expect(a.quelle).toBe('https://howtobeahero.de/index.php?title=Wo_ist_Waldemar%3F');
    expect(a.lizenz).toContain('CC BY-NC-SA 4.0');
  });

  it('lehnt leere Titel ab und meldet Wiki-Fehler', async () => {
    await expect(ladeWikiAbenteuer('')).rejects.toThrow(/Titel/);
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ error: { info: "The page you specified doesn't exist." } }) }));
    await expect(ladeWikiAbenteuer('Gibtsnicht')).rejects.toThrow(/HTBAH-Wiki/);
  });
});

describe('Wiki-Bilder laden', () => {
  const info = (url, extra = {}) => async (u) => (String(u).includes('api.php')
    ? { ok: true, json: async () => ({ query: { pages: [{ imageinfo: [{ url, mime: 'image/png', size: 10, ...extra }] }] } }) }
    : { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });

  it('lädt nur von howtobeahero.de, die Adresse fragt es selbst ab', async () => {
    vi.stubGlobal('fetch', info('https://howtobeahero.de/images/5/52/Waldemar.png'));
    expect([...await ladeWikiBild('Waldemar.png')]).toEqual([1, 2, 3]);
    vi.stubGlobal('fetch', info('https://boese.example/x.png'));
    await expect(ladeWikiBild('Waldemar.png')).rejects.toThrow(/ausserhalb/);
    vi.stubGlobal('fetch', info('http://howtobeahero.de/images/x.png'));
    await expect(ladeWikiBild('Waldemar.png')).rejects.toThrow(/ausserhalb/);
  });

  it('lehnt Nicht-Bilder und zu Grosses ab', async () => {
    vi.stubGlobal('fetch', info('https://howtobeahero.de/images/x.pdf', { mime: 'application/pdf' }));
    await expect(ladeWikiBild('x.pdf')).rejects.toThrow(/nicht gefunden/);
    vi.stubGlobal('fetch', info('https://howtobeahero.de/images/x.png', { size: 50 * 1024 * 1024 }));
    await expect(ladeWikiBild('x.png')).rejects.toThrow(/zu gross/);
    await expect(ladeWikiBild('')).rejects.toThrow(/Ungültig/);
  });
});
