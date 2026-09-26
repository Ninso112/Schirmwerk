import { describe, it, expect, vi, afterEach } from 'vitest';
import { htmlZuText, listeWikiAbenteuer, ladeWikiAbenteuer } from './wikiAbenteuer.js';

afterEach(() => vi.unstubAllGlobals());

describe('htmlZuText', () => {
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
      expect(new URL(url).searchParams.get('page')).toBe('Wo ist Waldemar?');
      return { ok: true, json: async () => ({ parse: { title: 'Wo ist Waldemar?', text: '<p>Oink.</p>' } }) };
    });
    const a = await ladeWikiAbenteuer('Wo ist Waldemar?');
    expect(a).toMatchObject({ titel: 'Wo ist Waldemar?', text: 'Oink.' });
    expect(a.quelle).toBe('https://howtobeahero.de/index.php?title=Wo_ist_Waldemar%3F');
    expect(a.lizenz).toContain('CC BY-NC-SA 4.0');
  });

  it('lehnt leere Titel ab und meldet Wiki-Fehler', async () => {
    await expect(ladeWikiAbenteuer('')).rejects.toThrow(/Titel/);
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ error: { info: "The page you specified doesn't exist." } }) }));
    await expect(ladeWikiAbenteuer('Gibtsnicht')).rejects.toThrow(/HTBAH-Wiki/);
  });
});
