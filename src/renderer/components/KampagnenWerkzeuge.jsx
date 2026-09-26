// Zwei Abschnitte im Kampagnen-Dialog: Inhalte aus einer anderen Kampagne
// übernehmen und die offene Kampagne aufräumen (verwaiste Bilder).

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { fehlerText } from '../hooks/useToast.js';
import { frageKi } from '../utils/kiAuftrag.js';
import { teileText } from '../../shared/abenteuerImport.js';

const TYPEN = [
  ['random_tables', 'randomTablesTitle'],
  ['handouts', 'handoutLibTitle'],
  ['npcs', 'netzNpcs'],
  ['clues', 'cluesTitle'],
];

const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;

export function InhalteUebernehmen({ kampagnen, aktiv, onStatus }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const andere = kampagnen.filter((k) => k !== aktiv);
  const [quelle, setQuelle] = useState('');
  const [typ, setTyp] = useState('random_tables');
  const [eintraege, setEintraege] = useState([]);
  const [gewaehlt, setGewaehlt] = useState(() => new Set());
  const q = andere.includes(quelle) ? quelle : andere[0] ?? '';

  useEffect(() => {
    if (!q || !ipc?.invoke) return undefined;
    let veraltet = false;
    ipc.invoke('campaign:listFrom', { quelle: q, typ })
      .then((liste) => { if (!veraltet) { setEintraege(Array.isArray(liste) ? liste : []); setGewaehlt(new Set()); } })
      .catch((err) => { if (!veraltet) { setEintraege([]); onStatus(t('errorPrefix', { message: fehlerText(err) })); } });
    return () => { veraltet = true; };
  }, [ipc, q, typ, onStatus, t]);

  const umschalten = (id) => setGewaehlt((alt) => {
    const neu = new Set(alt);
    if (neu.has(id)) neu.delete(id); else neu.add(id);
    return neu;
  });

  const uebernehmen = async () => {
    try {
      const n = await ipc.invoke('campaign:copyFrom', { quelle: q, typ, ids: [...gewaehlt] });
      setGewaehlt(new Set());
      window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
      onStatus(t('copyFromDone', { n, quelle: q }));
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    }
  };

  return (
    <div className="settings-field">
      <label className="settings-label">{t('copyFromLabel', { name: aktiv })}</label>
      <div className="settings-help">{t('copyFromHint')}</div>
      {andere.length === 0 ? (
        <div className="settings-help">{t('copyFromNoOther')}</div>
      ) : (
        <>
          <div className="settings-row">
            <select className="settings-input" value={q} onChange={(e) => setQuelle(e.target.value)} aria-label={t('copyFromSource')}>
              {andere.map((k) => <option key={k} value={k}>{k}</option>)}
            </select>
            <select className="settings-input" value={typ} onChange={(e) => setTyp(e.target.value)} aria-label={t('copyFromType')}>
              {TYPEN.map(([wert, key]) => <option key={wert} value={wert}>{t(key)}</option>)}
            </select>
          </div>
          <div className="campaign-list campaign-uebernahme">
            {eintraege.length === 0 && <div className="settings-help">{t('copyFromEmpty')}</div>}
            {eintraege.map((e) => (
              <label key={e.id} className="campaign-item campaign-check">
                <input type="checkbox" checked={gewaehlt.has(e.id)} onChange={() => umschalten(e.id)} />
                <span className="campaign-name">{e.titel}</span>
              </label>
            ))}
          </div>
          <div className="settings-actions">
            <button type="button" className="settings-button settings-button--secondary" onClick={() => setGewaehlt(new Set(eintraege.map((e) => e.id)))} disabled={eintraege.length === 0}>
              {t('copyFromAll')}
            </button>
            <button type="button" className="settings-button settings-button--primary" onClick={uebernehmen} disabled={gewaehlt.size === 0}>
              {t('copyFromButton', { n: gewaehlt.size })}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function KampagneAufraeumen({ aktiv, onStatus }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const [stats, setStats] = useState(null);

  const laden = useCallback(() => {
    ipc?.invoke('campaign:stats').then(setStats).catch(() => setStats(null));
  }, [ipc]);
  useEffect(() => { laden(); }, [laden, aktiv]);

  const aufraeumen = async () => {
    try {
      const res = await ipc.invoke('campaign:cleanup');
      onStatus(t('cleanupDone', { n: res.entfernt, frei: mb(res.frei) }));
      laden();
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    }
  };

  return (
    <div className="settings-field">
      <label className="settings-label">{t('cleanupLabel', { name: aktiv })}</label>
      {stats ? (
        <div className="settings-help">
          {t('cleanupStats', { groesse: mb(stats.groesse), bilder: stats.bilder, bilderGroesse: mb(stats.bilderBytes) })}
          {' '}
          {stats.verwaist > 0 ? t('cleanupOrphans', { n: stats.verwaist, groesse: mb(stats.verwaistBytes) }) : t('cleanupNone')}
        </div>
      ) : <div className="settings-help">{t('loading')}</div>}
      <div className="settings-help">{t('cleanupHint')}</div>
      <div className="settings-actions">
        <button type="button" className="settings-button settings-button--secondary" onClick={aufraeumen} disabled={!stats || stats.verwaist === 0}>
          {t('cleanupButton')}
        </button>
      </div>
    </div>
  );
}

/**
 * Kaufabenteuer importieren: Text einfügen oder Datei (PDF, Markdown)
 * wählen, dann Teil für Teil an die KI. Sie legt Szenen, NSCs, Orte,
 * Hinweise und Plot-Hooks an — jeden Eintrag erst nach Bestätigung.
 */
// Der Dialog schliesst nach jedem Teil; der Stand muss das überleben.
// ponytail: nur bis zum Neustart der App, reicht für einen Import am Stück.
// Gehört zu einer Kampagne: nach einem Wechsel gingen die restlichen Teile
// sonst in die falsche.
const importStand = { kampagne: '', name: '', text: '', gesendet: 0, quelle: '', lizenz: '', bilder: [] };

// Kategorien des HTBAH-Wikis, in der Reihenfolge der Auswahlliste.
const WIKI_GRUPPEN = [['offiziell', 'importWikiOfficial'], ['bestaetigt', 'importWikiConfirmed'], ['wild', 'importWikiWild']];

export function AbenteuerImport({ kampagne, onStatus, onGesendet }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const [stand, setStandRoh] = useState(() => {
    if (importStand.kampagne !== kampagne) Object.assign(importStand, { kampagne, name: '', text: '', gesendet: 0, quelle: '', lizenz: '', bilder: [] });
    return { ...importStand };
  });
  const setStand = (aenderung) => { Object.assign(importStand, aenderung); setStandRoh({ ...importStand }); };
  const { name, text, gesendet, quelle, lizenz, bilder } = stand;
  const teile = teileText(text);
  const [wikiListe, setWikiListe] = useState(null);
  const [wikiLaedt, setWikiLaedt] = useState(false);

  // Abenteuerliste des HTBAH-Wikis; geladen wird erst auf Knopfdruck.
  const wikiOeffnen = async () => {
    setWikiLaedt(true);
    try {
      setWikiListe(await ipc.invoke('wiki:adventures'));
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    } finally {
      setWikiLaedt(false);
    }
  };

  const wikiWaehlen = async (titel) => {
    if (!titel) return;
    setWikiLaedt(true);
    try {
      const a = await ipc.invoke('wiki:adventure', titel);
      // Quelle und Lizenz reisen mit dem Text: CC BY-NC-SA verlangt die Namensnennung.
      setStand({
        name: a.titel, gesendet: 0, quelle: a.quelle, lizenz: a.lizenz, bilder: Array.isArray(a.bilder) ? a.bilder : [],
        text: `${t('importWikiHeader', { titel: a.titel, quelle: a.quelle, lizenz: a.lizenz })}\n\n${a.text}`,
      });
      if (!a.text.trim()) onStatus(t('importEmptyFile'));
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    } finally {
      setWikiLaedt(false);
    }
  };

  const oeffnen = async () => {
    try {
      const datei = await ipc.invoke('adventure:open');
      if (!datei) return;
      setStand({ name: datei.name.replace(/\.[^.]+$/, ''), text: datei.text, gesendet: 0, quelle: '', lizenz: '', bilder: [] });
      if (!datei.text.trim()) onStatus(t('importEmptyFile'));
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    }
  };

  const senden = () => {
    const nr = gesendet + 1;
    frageKi(t('importPrompt', { teil: nr, von: teile.length, name: name.trim() || t('importUnnamed'), text: teile[gesendet] }), { thread: 'vorbereitung' });
    setStand({ gesendet: nr });
    onGesendet?.();
  };

  return (
    <div className="settings-field">
      <label className="settings-label" htmlFor="abenteuer-text">{t('importLabel')}</label>
      <div className="settings-help">{t('importHint')}</div>
      <div className="settings-row">
        <input className="settings-input" value={name} onChange={(e) => setStand({ name: e.target.value })} placeholder={t('importName')} aria-label={t('importName')} />
        <button type="button" className="settings-button settings-button--secondary" onClick={oeffnen}>{t('importOpenFile')}</button>
        <button type="button" className="settings-button settings-button--secondary" onClick={wikiOeffnen} disabled={wikiLaedt}>{t('importWiki')}</button>
      </div>
      {wikiListe && (
        <div className="settings-row">
          <select className="settings-input" value="" onChange={(e) => wikiWaehlen(e.target.value)} disabled={wikiLaedt} aria-label={t('importWikiChoose')}>
            <option value="">{wikiLaedt ? t('importWikiLoading') : t('importWikiChoose')}</option>
            {WIKI_GRUPPEN.map(([art, key]) => (
              <optgroup key={art} label={t(key)}>
                {wikiListe.filter((a) => a.art === art).map((a) => <option key={a.titel} value={a.titel}>{a.titel}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      )}
      {quelle && (
        <div className="settings-help">
          {t('importWikiSource')} <a href={quelle} target="_blank" rel="noreferrer">{quelle}</a> · {lizenz}
        </div>
      )}
      {bilder.length > 0 && <WikiBilder key={quelle} bilder={bilder} abenteuer={name} onStatus={onStatus} />}
      <textarea id="abenteuer-text" className="settings-input settings-textarea" rows={5} value={text}
        onChange={(e) => setStand({ text: e.target.value, gesendet: 0 })} placeholder={t('importPlaceholder')} />
      {teile.length > 0 && <div className="settings-help">{t('importParts', { n: teile.length, gesendet })}</div>}
      <div className="settings-actions">
        <button type="button" className="settings-button settings-button--primary" onClick={senden} disabled={gesendet >= teile.length}>
          {gesendet >= teile.length && teile.length > 0 ? t('importAllSent') : t('importSend', { teil: gesendet + 1, von: Math.max(1, teile.length) })}
        </button>
      </div>
    </div>
  );
}

/**
 * Bilder eines Wiki-Abenteuers: Vorschau und Übernahme als Handout, Karte
 * oder NSC-Porträt. Die Vorschauen kommen als Data-URL aus dem Hauptprozess —
 * die CSP lässt keine fremden Bildadressen zu.
 */
function WikiBilder({ bilder, abenteuer, onStatus }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const [vorschau, setVorschau] = useState({});
  const [npcs, setNpcs] = useState([]);
  const [ziele, setZiele] = useState({});
  const [fertig, setFertig] = useState({});
  const [laeuft, setLaeuft] = useState('');

  useEffect(() => {
    let veraltet = false;
    ipc.invoke('npcs:getAll').then((l) => { if (!veraltet) setNpcs(Array.isArray(l) ? l : []); }).catch(() => {});
    // Nacheinander statt alle auf einmal: das Wiki soll nicht zwanzig
    // Anfragen gleichzeitig abbekommen.
    (async () => {
      for (const b of bilder) {
        if (veraltet) return;
        const url = await ipc.invoke('wiki:imagePreview', b.name).catch(() => null);
        if (!veraltet && url) setVorschau((v) => ({ ...v, [b.name]: url }));
      }
    })();
    return () => { veraltet = true; };
  }, [bilder, ipc]);

  // Vorschlag: quadratisch wie ein Porträt → NSC gleichen Namens, breit → Karte, sonst Handout.
  const vorschlag = (b) => {
    const npc = npcs.find((n) => b.name.toLowerCase().includes(String(n.name).toLowerCase()));
    if (npc && Math.abs(b.breite - b.hoehe) < 0.2 * b.breite) return `npc:${npc.id}`;
    return 'handout';
  };
  const zielVon = (b) => ziele[b.name] ?? vorschlag(b);

  const uebernehmen = async (b) => {
    const ziel = zielVon(b);
    setLaeuft(b.name);
    try {
      await ipc.invoke('wiki:imageImport', ziel.startsWith('npc:')
        ? { name: b.name, ziel: 'portrait', npcId: Number(ziel.slice(4)) }
        : { name: b.name, ziel, abenteuer });
      setFertig((f) => ({ ...f, [b.name]: true }));
      // Offene Tabs laden nach (dasselbe Signal wie nach Strg+Z).
      window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
    } catch (err) {
      onStatus(t('errorPrefix', { message: fehlerText(err) }));
    } finally {
      setLaeuft('');
    }
  };

  return (
    <div className="settings-field">
      <div className="settings-label">{t('importWikiImages', { n: bilder.length })}</div>
      <div className="settings-help">{t('importWikiImagesHint')}</div>
      <ul className="wiki-bilder">
        {bilder.map((b) => (
          <li key={b.name} className="wiki-bild">
            {vorschau[b.name] ? <img src={vorschau[b.name]} alt={b.name} /> : <div className="wiki-bild-platzhalter" aria-hidden="true" />}
            <a href={b.seite} target="_blank" rel="noreferrer" className="wiki-bild-name">{b.name}</a>
            <select className="settings-input" value={zielVon(b)} onChange={(e) => setZiele((z) => ({ ...z, [b.name]: e.target.value }))} aria-label={t('importWikiImageTarget', { name: b.name })}>
              <option value="handout">{t('importWikiAsHandout')}</option>
              <option value="karte">{t('importWikiAsMap')}</option>
              {npcs.map((n) => <option key={n.id} value={`npc:${n.id}`}>{t('importWikiAsPortrait', { name: n.name })}</option>)}
            </select>
            <button type="button" className="settings-button settings-button--secondary" onClick={() => uebernehmen(b)} disabled={Boolean(laeuft) || fertig[b.name]}>
              {fertig[b.name] ? t('importWikiImageDone') : laeuft === b.name ? t('importWikiLoading') : t('importWikiImageTake')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
