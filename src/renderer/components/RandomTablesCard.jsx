// Zufallstabellen im Würfel-Tab: auswählen, würfeln, bearbeiten.
// Die Würfellogik liegt in shared/randomTables.js, damit das KI-Werkzeug
// roll_random_table genauso zieht.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { showToast } from '../hooks/useToast.js';
import { zeigeSpielern } from '../utils/handout.js';
import PinKnopf from './PinKnopf.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';
import { eintraegeAusText, wuerfleTabelle, tabellenLogEintrag } from '../../shared/randomTables.js';

export default function RandomTablesCard({ onRolled }) {
  const t = useT();
  const [tabellen, setTabellen] = useState([]);
  const [auswahlId, setAuswahlId] = useState(null);
  const [ergebnis, setErgebnis] = useState(null);
  // null = keine Bearbeitung; sonst { id|null, name, text }
  const [entwurf, setEntwurf] = useState(null);

  const ipc = window?.electron?.ipc;

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const liste = await ipc.invoke('randomTables:getAll').catch(() => []);
    setTabellen(Array.isArray(liste) ? liste : []);
  }, [ipc]);

  // laden setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { laden(); }, [laden]);

  useEffect(() => {
    const handler = () => laden();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [laden]);

  // Gelöschte oder nie gewählte Tabelle: auf die erste zurückfallen.
  const auswahl = tabellen.find((tab) => tab.id === auswahlId) ?? tabellen[0] ?? null;

  const wuerfeln = useCallback(() => {
    if (!auswahl) return;
    const wurf = wuerfleTabelle(auswahl.entries);
    if (!wurf) {
      showToast(t('randomTableEmpty'), 'error');
      return;
    }
    setErgebnis({ ...wurf, name: auswahl.name, at: Date.now() });
    ipc?.invoke('diceLog:append', tabellenLogEintrag(auswahl.name, wurf)).then(onRolled).catch(() => {});
  }, [auswahl, ipc, onRolled, t]);

  const speichern = useCallback(async () => {
    if (!ipc?.invoke || !entwurf) return;
    const name = entwurf.name.trim();
    if (!name) {
      showToast(t('randomTableNameMissing'), 'error');
      return;
    }
    const data = { name, entries: eintraegeAusText(entwurf.text) };
    try {
      if (entwurf.id) {
        await ipc.invoke('randomTables:update', { id: entwurf.id, data });
      } else {
        setAuswahlId(await ipc.invoke('randomTables:create', data));
      }
      setEntwurf(null);
      await laden();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [entwurf, ipc, laden, t]);

  const loeschen = useCallback(async () => {
    if (!ipc?.invoke || !entwurf?.id) return;
    const ok = await confirmDialog({
      title: t('randomTableDelete'),
      message: t('randomTableDeleteMsg', { name: entwurf.name }),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('randomTables:delete', entwurf.id).catch(() => {});
    setEntwurf(null);
    setErgebnis(null);
    await laden();
  }, [entwurf, ipc, laden, t]);

  return (
    <section className="dice-card dice-tables-card">
      <div className="dice-card-header">
        <div className="dice-card-title">{t('randomTablesTitle')}</div>
        <div className="dice-card-subtitle">{t('randomTablesSubtitle')}</div>
      </div>

      {entwurf ? (
        <div className="dice-tables-editor">
          <input
            className="dice-input"
            type="text"
            value={entwurf.name}
            onChange={(e) => setEntwurf({ ...entwurf, name: e.target.value })}
            placeholder={t('randomTableNamePlaceholder')}
            aria-label={t('randomTableName')}
          />
          <textarea
            className="dice-input dice-tables-textarea"
            rows={8}
            value={entwurf.text}
            onChange={(e) => setEntwurf({ ...entwurf, text: e.target.value })}
            placeholder={t('randomTableEntriesPlaceholder')}
            aria-label={t('randomTableEntries')}
          />
          <div className="dice-hint">
            {t('randomTableEntriesHint', { n: eintraegeAusText(entwurf.text).length })}
          </div>
          <div className="dice-formula-row">
            <button type="button" className="dice-button dice-button--formula" onClick={speichern}>{t('save')}</button>
            <button type="button" className="dice-button dice-button--formula" onClick={() => setEntwurf(null)}>{t('cancel')}</button>
            {entwurf.id && (
              <button type="button" className="dice-button dice-button--formula" onClick={loeschen}>{t('delete')}</button>
            )}
          </div>
        </div>
      ) : (
        <>
          <div className="dice-formula-row">
            <select
              className="dice-input dice-input--formula"
              value={auswahl?.id ?? ''}
              onChange={(e) => { setAuswahlId(Number(e.target.value)); setErgebnis(null); }}
              disabled={tabellen.length === 0}
              aria-label={t('randomTablesTitle')}
            >
              {tabellen.length === 0 && <option value="">{t('randomTablesNone')}</option>}
              {tabellen.map((tab) => (
                <option key={tab.id} value={tab.id}>{tab.name} ({tab.entries?.length ?? 0})</option>
              ))}
            </select>
            <button type="button" className="dice-button dice-button--formula" onClick={wuerfeln} disabled={!auswahl}>
              {t('diceRollButton')}
            </button>
            {auswahl && (
              <button
                type="button"
                className="dice-button dice-button--formula"
                onClick={() => setEntwurf({ id: auswahl.id, name: auswahl.name, text: (auswahl.entries || []).join('\n') })}
              >
                {t('edit')}
              </button>
            )}
            {auswahl && <PinKnopf type="random_tables" id={auswahl.id} className="dice-button dice-button--formula" />}
            {auswahl && <VerlaufKnopf table="random_tables" id={auswahl.id} className="dice-button dice-button--formula" />}
            <button type="button" className="dice-button dice-button--formula" onClick={() => setEntwurf({ id: null, name: '', text: '' })}>
              {t('randomTableNew')}
            </button>
          </div>

          {ergebnis && (
            <div className="dice-formula-result" key={ergebnis.at}>
              <div className="dice-tables-result">
                <span className="dice-formula-die">W{ergebnis.seiten}→{ergebnis.wurf}</span>
                <span className="dice-formula-total">{ergebnis.text}</span>
              </div>
              <button
                type="button"
                className="dice-button dice-button--small"
                onClick={() => zeigeSpielern({ title: ergebnis.name, text: ergebnis.text }, t)}
                title={t('handoutShowTitle')}
              >
                {t('handoutShow')}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
