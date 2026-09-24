// Spielwelt-Kalender im Dashboard: einschalten, Zeit vorstellen, Wetter.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useKalender } from '../hooks/useKalender.js';
import { promptDialog } from './ConfirmDialog.jsx';
import { showToast } from '../hooks/useToast.js';
import { vorstellen, naechsterMorgen, setzeZeit, zeitTeile, naechsteFrist, zeitText } from '../../shared/kalender.js';
import { wuerfleTabelle, tabellenLogEintrag } from '../../shared/randomTables.js';

const SCHRITTE = [['kalPlus10m', 10], ['kalPlus1h', 60], ['kalPlus4h', 240]];

export default function KalenderKarte() {
  const t = useT();
  const [kalender, speichern] = useKalender();
  const [tabellen, setTabellen] = useState([]);
  const [quests, setQuests] = useState([]);
  const [tabellenId, setTabellenId] = useState('');
  // Wetter wird beim Verlassen des Feldes gespeichert, nicht je Taste.
  const [wetter, setWetter] = useState('');

  const ipc = window?.electron?.ipc;

  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('randomTables:getAll').then((l) => setTabellen(Array.isArray(l) ? l : [])).catch(() => {});
    ipc.invoke('quests:getAll').then((l) => setQuests(Array.isArray(l) ? l : [])).catch(() => {});
  }, [ipc]);

  // Nachziehen, wenn der Kalender von aussen kommt (Laden, andere Stelle).
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setWetter(kalender?.wetter ?? ''); }, [kalender?.wetter]);

  if (!kalender) return null;

  if (!kalender.enabled) {
    return (
      <div className="dashboard-card dashboard-kal">
        <div className="dashboard-card-title">{t('kalTitle')}</div>
        <div className="dashboard-card-empty">{t('kalOffHint')}</div>
        <div className="dashboard-kal-actions">
          <button type="button" className="dashboard-kal-btn" onClick={() => speichern({ ...kalender, enabled: true })}>
            {t('kalEnable')}
          </button>
        </div>
      </div>
    );
  }

  const { tag, uhrzeit, tageszeit } = zeitTeile(kalender);
  const frist = naechsteFrist(quests, kalender.minuten);

  const zeitSetzen = async () => {
    const text = await promptDialog({ title: t('kalSet'), label: t('kalSetLabel'), defaultValue: `${tag} ${uhrzeit}`, confirmLabel: t('save') });
    if (text == null) return;
    const naechster = setzeZeit(kalender, text);
    if (naechster) await speichern(naechster);
    else showToast(t('kalSetInvalid'), 'error');
  };

  const wetterWuerfeln = async () => {
    const tabelle = tabellen.find((tab) => tab.id === Number(tabellenId)) ?? tabellen[0];
    const wurf = tabelle && wuerfleTabelle(tabelle.entries);
    if (!wurf) return;
    ipc?.invoke('diceLog:append', tabellenLogEintrag(tabelle.name, wurf)).catch(() => {});
    await speichern({ ...kalender, wetter: wurf.text });
  };

  return (
    <div className="dashboard-card dashboard-kal">
      <div className="dashboard-card-title">{t('kalTitle')}</div>
      <div className="dashboard-kal-zeit">
        <span className="dashboard-kal-tag">{t('kalLine', { tag, uhrzeit, tageszeit: t(tageszeit) })}</span>
      </div>
      {frist && (
        <div className="dashboard-kal-frist">
          {t('deadlineNext', { titel: frist.title, zeit: zeitText(frist.deadline_minutes, t), stunden: Math.ceil((frist.deadline_minutes - kalender.minuten) / 60) })}
        </div>
      )}
      <div className="dashboard-kal-actions">
        {SCHRITTE.map(([key, minuten]) => (
          <button key={key} type="button" className="dashboard-kal-btn" onClick={() => speichern(vorstellen(kalender, minuten))}>{t(key)}</button>
        ))}
        <button type="button" className="dashboard-kal-btn" onClick={() => speichern(naechsterMorgen(kalender))}>{t('kalNextMorning')}</button>
        <button type="button" className="dashboard-kal-btn" onClick={() => speichern(vorstellen(kalender, 24 * 60))}>{t('kalPlus1d')}</button>
        <button type="button" className="dashboard-kal-btn" onClick={zeitSetzen}>{t('kalSet')}</button>
      </div>
      <label className="dashboard-kal-wetter">
        <span className="dashboard-card-label">{t('kalWeather')}</span>
        <input
          type="text"
          className="dashboard-kal-input"
          value={wetter}
          placeholder={t('kalWeatherPlaceholder')}
          onChange={(e) => setWetter(e.target.value)}
          onBlur={() => { if (wetter.trim() !== kalender.wetter) void speichern({ ...kalender, wetter: wetter.trim() }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
      </label>
      {tabellen.length > 0 && (
        <div className="dashboard-kal-actions">
          <select className="dashboard-kal-input" value={tabellenId} onChange={(e) => setTabellenId(e.target.value)} aria-label={t('randomTablesTitle')}>
            {tabellen.map((tab) => <option key={tab.id} value={tab.id}>{tab.name}</option>)}
          </select>
          <button type="button" className="dashboard-kal-btn" onClick={wetterWuerfeln}>{t('kalWeatherRoll')}</button>
        </div>
      )}
      <div className="dashboard-kal-actions dashboard-kal-aus">
        <button type="button" className="dashboard-kal-btn dashboard-kal-btn--leise" onClick={() => speichern({ ...kalender, enabled: false })}>
          {t('kalDisable')}
        </button>
      </div>
    </div>
  );
}
