// Persönliche Ziele am Charakterbogen: Text, Fortschritt in Schritten.
// Jede Bewegung merkt sich die Zeit — daraus zählen Spotlight und
// Vorbereitung, seit wie vielen Abenden nichts passiert ist.

import React, { useState } from 'react';
import { useT } from '../hooks/useT.js';
import { leseZiele, neuesZiel, schritt, istErreicht } from '../../shared/ziele.js';

export default function ZieleFeld({ ziele: roh, onChange }) {
  const t = useT();
  const [text, setText] = useState('');
  const ziele = leseZiele(roh);
  const ersetze = (id, neu) => onChange(ziele.map((z) => (z.id === id ? neu : z)));

  const hinzufuegen = () => {
    if (!text.trim()) return;
    onChange([...ziele, neuesZiel(text)]);
    setText('');
  };

  return (
    <div>
      {ziele.length === 0 && <div className="char-ziel-leer">{t('goalsEmpty')}</div>}
      {ziele.map((z) => (
        <div className="char-relation-row char-ziel-row" key={z.id}>
          <span className={`char-ziel-text ${istErreicht(z) ? 'is-erreicht' : ''}`}>{z.text}</span>
          <button className="char-btn char-btn--small" onClick={() => ersetze(z.id, schritt(z, -1))} disabled={z.erreicht <= 0} aria-label={t('goalBack', { ziel: z.text })}>−</button>
          <span className="char-ziel-fortschritt" aria-label={t('goalProgress', { n: z.erreicht, von: z.schritte })}>
            {Array.from({ length: z.schritte }, (_, i) => <span key={i} className={i < z.erreicht ? 'is-voll' : ''} />)}
          </span>
          <button className="char-btn char-btn--small" onClick={() => ersetze(z.id, schritt(z, 1))} disabled={istErreicht(z)} aria-label={t('goalForward', { ziel: z.text })}>+</button>
          <select className="char-add-input char-ziel-schritte" value={z.schritte} aria-label={t('goalSteps')}
            onChange={(e) => ersetze(z.id, { ...z, schritte: Number(e.target.value), erreicht: Math.min(z.erreicht, Number(e.target.value)) })}>
            {[1, 2, 3, 4, 5, 6, 8, 10].map((n) => <option key={n} value={n}>{t('goalStepsN', { n })}</option>)}
          </select>
          <button className="char-remove-btn" onClick={() => onChange(ziele.filter((x) => x.id !== z.id))} title={t('remove')}>✕</button>
        </div>
      ))}
      <div className="char-add-row">
        <input className="char-add-input" value={text} placeholder={t('goalPlaceholder')} aria-label={t('goalNew')}
          onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') hinzufuegen(); }} />
        <button className="char-btn char-btn--small" onClick={hinzufuegen} disabled={!text.trim()}>{t('add')}</button>
      </div>
    </div>
  );
}
