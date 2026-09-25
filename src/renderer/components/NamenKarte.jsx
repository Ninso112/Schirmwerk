// Namensgenerator im Würfel-Tab: Kultur wählen, würfeln, Klick kopiert.

import React, { useState } from 'react';
import { useT } from '../hooks/useT.js';
import { KULTUREN, erzeugeNamen } from '../../shared/namen.js';
import { kopiereName } from '../utils/namen.js';

export default function NamenKarte() {
  const t = useT();
  const [kultur, setKultur] = useState(KULTUREN[0]);
  const [namen, setNamen] = useState([]);

  return (
    <section className="dice-card">
      <div className="dice-card-header">
        <div className="dice-card-title">{t('namesTitle')}</div>
        <div className="dice-card-subtitle">{t('namesSubtitle')}</div>
      </div>
      <div className="dice-formula-row">
        <select className="dice-input" value={kultur} onChange={(e) => setKultur(e.target.value)} aria-label={t('namesCulture')}>
          {KULTUREN.map((k) => <option key={k} value={k}>{t(`culture_${k}`)}</option>)}
        </select>
        <button type="button" className="dice-button dice-button--formula" onClick={() => setNamen(erzeugeNamen(kultur, 6))}>
          {t('namesRoll')}
        </button>
      </div>
      {namen.length > 0 && (
        <ul className="namen-liste">
          {namen.map((n) => (
            <li key={n}>
              <button type="button" className="dice-button dice-button--small" onClick={() => kopiereName(n, t)} title={t('namesCopyTitle')}>{n}</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
