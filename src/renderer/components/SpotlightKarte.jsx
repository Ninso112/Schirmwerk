// Spotlight-Zähler im Dashboard: antippen, wer gerade im Mittelpunkt
// steht; der Balken zeigt, wer heute Abend zu kurz kommt.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useSpotlight } from '../hooks/useSpotlight.js';
import { zaehle, auswertung } from '../../shared/spotlight.js';
import { stagnierendeZiele } from '../../shared/ziele.js';

export default function SpotlightKarte() {
  const t = useT();
  const [spotlight, speichern] = useSpotlight();
  const [charaktere, setCharaktere] = useState([]);
  const [sitzungen, setSitzungen] = useState([]);

  useEffect(() => {
    const ipc = window?.electron?.ipc;
    ipc?.invoke('characters:getAll')
      .then((l) => setCharaktere((Array.isArray(l) ? l : []).filter((c) => c.is_player_character !== 0)))
      .catch(() => {});
    ipc?.invoke('sessions:getAll').then((l) => setSitzungen(Array.isArray(l) ? l : [])).catch(() => {});
  }, []);

  if (!spotlight || charaktere.length === 0) return null;
  const { zeilen, zuKurz } = auswertung(spotlight, charaktere);
  // Persönliche Ziele, für die seit drei Abenden nichts passiert ist.
  const stillstand = stagnierendeZiele(charaktere, sitzungen);

  return (
    <div className="dashboard-card dashboard-kal">
      <div className="dashboard-card-title">{t('spotlightTitle')}</div>
      <div className="dashboard-card-empty">{t('spotlightHint')}</div>
      <div className="spotlight-liste">
        {zeilen.map((z) => (
          <button key={z.id} type="button" className="spotlight-zeile" onClick={() => speichern(zaehle(spotlight, z.id))} title={t('spotlightCount', { name: z.name })}>
            <span className="spotlight-name">{z.name}</span>
            <span className="spotlight-balken"><span style={{ width: `${Math.round(z.anteil * 100)}%` }} /></span>
            <span className="spotlight-zahl">{z.n}</span>
          </button>
        ))}
      </div>
      {stillstand.map((s) => (
        <div key={`${s.name}:${s.ziel.id}`} className="dashboard-kal-frist">
          {t('goalStale', { name: s.name, ziel: s.ziel.text, n: s.abende })}
        </div>
      ))}
      <div className="dashboard-kal-actions">
        <span className="spotlight-fazit">
          {zuKurz.length > 0 ? t('spotlightShort', { namen: zuKurz.join(', ') }) : t('spotlightNone')}
        </span>
        <button type="button" className="dashboard-kal-btn dashboard-kal-btn--leise" onClick={() => speichern({ seit: null, zaehler: {} })}>
          {t('spotlightReset')}
        </button>
      </div>
    </div>
  );
}
