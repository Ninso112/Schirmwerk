// Grenzen am Tisch im Dashboard: Lines & Veils der Gruppe und die X-Karte.
// Die KI bekommt beides in den Prompt (systemPrompt.js), das
// Spielerfenster zeigt die X-Karte.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useSicherheit } from '../hooks/useSicherheit.js';

export default function SicherheitKarte() {
  const t = useT();
  const [sicherheit, speichern] = useSicherheit();
  // Gespeichert wird beim Verlassen des Feldes, nicht je Taste.
  const [lines, setLines] = useState('');
  const [veils, setVeils] = useState('');

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setLines(sicherheit?.lines ?? ''); setVeils(sicherheit?.veils ?? ''); }, [sicherheit?.lines, sicherheit?.veils]);

  if (!sicherheit) return null;
  const sichern = (feld, wert) => { if (sicherheit[feld] !== wert) void speichern({ ...sicherheit, [feld]: wert }); };

  return (
    <div className="dashboard-card dashboard-kal">
      <div className="dashboard-card-title">{t('safetyTitle')}</div>
      <div className="dashboard-card-empty">{t('safetyHint')}</div>
      <div className="sicherheit-felder">
        <label className="sicherheit-feld">
          <span>{t('safetyLines')}</span>
          <textarea className="dashboard-kal-input" rows={3} value={lines} placeholder={t('safetyLinesPlaceholder')}
            onChange={(e) => setLines(e.target.value)} onBlur={() => sichern('lines', lines)} />
        </label>
        <label className="sicherheit-feld">
          <span>{t('safetyVeils')}</span>
          <textarea className="dashboard-kal-input" rows={3} value={veils} placeholder={t('safetyVeilsPlaceholder')}
            onChange={(e) => setVeils(e.target.value)} onBlur={() => sichern('veils', veils)} />
        </label>
      </div>
      <div className="dashboard-kal-actions">
        <button type="button" className={`dashboard-kal-btn ${sicherheit.xKarte ? 'is-active' : ''}`}
          aria-pressed={sicherheit.xKarte} title={t('safetyXTitle')}
          onClick={() => speichern({ ...sicherheit, xKarte: !sicherheit.xKarte })}>
          {sicherheit.xKarte ? t('safetyXClear') : t('safetyXShow')}
        </button>
      </div>
    </div>
  );
}
