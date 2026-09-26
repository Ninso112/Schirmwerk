// Beute nach dem Kampf: aus Zufallstabelle, Katalog oder frei vorschlagen,
// per Auswahl an die Charaktere verteilen. Neues landet im Katalog.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { showToast } from '../hooks/useToast.js';
import { verteileBeute } from '../../shared/inventory.js';
import { wuerfleTabelle, tabellenLogEintrag } from '../../shared/randomTables.js';

export default function BeuteSchritt({ charaktere, onFertig }) {
  const t = useT();
  const [katalog, setKatalog] = useState([]);
  const [tabellen, setTabellen] = useState([]);
  const [tabellenId, setTabellenId] = useState('');
  const [eingabe, setEingabe] = useState('');
  const [beute, setBeute] = useState([]); // [{schluessel, name, an}]
  const [speichert, setSpeichert] = useState(false);

  const ipc = window?.electron?.ipc;
  const gruppe = charaktere.filter((c) => c.is_player_character !== 0);

  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('items:getAll').then((l) => setKatalog(Array.isArray(l) ? l : [])).catch(() => {});
    ipc.invoke('randomTables:getAll').then((l) => setTabellen(Array.isArray(l) ? l : [])).catch(() => {});
  }, [ipc]);

  const hinzu = (name) => {
    const sauber = String(name ?? '').trim();
    if (!sauber) return;
    setBeute((b) => [...b, { schluessel: `${Date.now()}-${b.length}`, name: sauber, an: null }]);
  };

  const ausTabelle = () => {
    const tabelle = tabellen.find((tab) => tab.id === Number(tabellenId)) ?? tabellen[0];
    const wurf = tabelle && wuerfleTabelle(tabelle.entries);
    if (!wurf) return;
    hinzu(wurf.text);
    ipc?.invoke('diceLog:append', tabellenLogEintrag(tabelle.name, wurf)).catch(() => {});
  };

  const verteilen = async () => {
    setSpeichert(true);
    try {
      // Frische Inventare: die Liste stammt vom Öffnen des Kampf-Trackers.
      // Was seitdem dazukam (KI im Chat, Charakterbogen), überschrieb die
      // Verteilung sonst.
      const frisch = await ipc.invoke('characters:getAll').catch(() => null);
      const aktuell = Array.isArray(frisch) ? gruppe.map((c) => frisch.find((f) => f.id === c.id) ?? c) : gruppe;
      const { inventare, neueImKatalog } = verteileBeute(beute, aktuell, katalog);
      for (const { id, inventory } of inventare) await ipc.invoke('characters:update', { id, data: { inventory } });
      for (const name of neueImKatalog) {
        await ipc.invoke('items:create', { name, category: 'Ausrüstung', rarity: 'Gewöhnlich', quantity: 1, description: '', effect: '', value: '', notes: '' });
      }
      const n = beute.filter((b) => b.an != null).length;
      if (n > 0) showToast(t('lootDone', { n }), 'success');
      window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
      onFertig();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
      setSpeichert(false);
    }
  };

  return (
    <div className="combat-beute">
      <div className="combat-beute-inhalt">
        <h3 className="combat-beute-titel">{t('lootTitle')}</h3>
        <p className="combat-beute-hinweis">{t('lootHint')}</p>

        <div className="combat-beute-quellen">
          {tabellen.length > 0 && (
            <>
              <select className="combat-input" value={tabellenId} onChange={(e) => setTabellenId(e.target.value)} aria-label={t('randomTablesTitle')}>
                {tabellen.map((tab) => <option key={tab.id} value={tab.id}>{tab.name}</option>)}
              </select>
              <button type="button" className="combat-btn" onClick={ausTabelle}>{t('lootRoll')}</button>
            </>
          )}
          <input
            className="combat-input"
            list="beute-katalog"
            value={eingabe}
            onChange={(e) => setEingabe(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { hinzu(eingabe); setEingabe(''); } }}
            placeholder={t('lootPlaceholder')}
            aria-label={t('lootItem')}
          />
          <datalist id="beute-katalog">{katalog.map((i) => <option key={i.id} value={i.name} />)}</datalist>
          <button type="button" className="combat-btn" onClick={() => { hinzu(eingabe); setEingabe(''); }} disabled={!eingabe.trim()}>{t('add')}</button>
        </div>

        {beute.length === 0 ? (
          <div className="combat-empty">{t('lootEmpty')}</div>
        ) : (
          <ul className="combat-beute-liste">
            {beute.map((b) => (
              <li key={b.schluessel} className="combat-beute-zeile">
                <span className="combat-beute-name">{b.name}</span>
                <select
                  className="combat-input"
                  value={b.an ?? ''}
                  onChange={(e) => setBeute((alle) => alle.map((x) => (x.schluessel === b.schluessel ? { ...x, an: e.target.value ? Number(e.target.value) : null } : x)))}
                  aria-label={t('lootTo', { name: b.name })}
                >
                  <option value="">{t('lootNobody')}</option>
                  {gruppe.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <button type="button" className="combat-btn" onClick={() => setBeute((alle) => alle.filter((x) => x.schluessel !== b.schluessel))} aria-label={t('remove')}>×</button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="combat-setup-footer">
        <button type="button" className="combat-btn" onClick={onFertig} disabled={speichert}>{t('lootSkip')}</button>
        <button type="button" className="combat-btn combat-btn--primary" onClick={verteilen} disabled={speichert || !beute.some((b) => b.an != null)}>
          {t('lootDistribute')}
        </button>
      </div>
    </div>
  );
}
