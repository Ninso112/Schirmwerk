// Ansehen der Gruppe bei den Fraktionen, im Dashboard. Feindliche zuerst.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { klemmeAnsehen, ansehenKey, istFeindlich } from '../../shared/ansehen.js';

export default function AnsehenKarte() {
  const t = useT();
  const [fraktionen, setFraktionen] = useState([]);

  useEffect(() => {
    window?.electron?.ipc?.invoke('factions:getAll')
      .then((l) => setFraktionen((Array.isArray(l) ? l : [])
        .map((f) => ({ ...f, reputation: klemmeAnsehen(f.reputation) }))
        .sort((a, b) => a.reputation - b.reputation)))
      .catch(() => {});
  }, []);

  if (fraktionen.length === 0) return null;
  const feindlich = fraktionen.filter((f) => istFeindlich(f.reputation));

  return (
    <div className="dashboard-card">
      <div className="dashboard-card-title">{t('reputationTitle')}</div>
      <div className="dashboard-card-body">
        {feindlich.length > 0 && (
          <div className="dashboard-card-cliffhanger">{t('reputationHostile', { namen: feindlich.map((f) => f.name).join(', ') })}</div>
        )}
        {fraktionen.map((f) => (
          <div key={f.id} className="dashboard-card-item ansehen-zeile">
            <span className="dashboard-card-item-title">{f.name}</span>
            <span className={`ansehen-wert ${istFeindlich(f.reputation) ? 'is-feindlich' : f.reputation > 0 ? 'is-freundlich' : ''}`}>
              {f.reputation > 0 ? '+' : ''}{f.reputation} · {t(ansehenKey(f.reputation))}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
