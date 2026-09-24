// Zwei Abschnitte im Kampagnen-Dialog: Inhalte aus einer anderen Kampagne
// übernehmen und die offene Kampagne aufräumen (verwaiste Bilder).

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { fehlerText } from '../hooks/useToast.js';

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
