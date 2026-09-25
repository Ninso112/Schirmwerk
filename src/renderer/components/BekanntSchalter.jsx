// "Den Spielern bekannt" für NSCs, Orte und Fraktionen. Steuert, was die
// Spielerfassung des Kompendiums zeigt; neue Einträge sind unbekannt.

import React from 'react';
import { useT } from '../hooks/useT.js';

export default function BekanntSchalter({ wert, onChange, className = '' }) {
  const t = useT();
  return (
    <label className={`bekannt-schalter ${className}`} title={t('knownHint')}>
      <input type="checkbox" checked={Boolean(wert)} onChange={(e) => onChange(e.target.checked ? 1 : 0)} />
      {t('knownToPlayers')}
    </label>
  );
}
