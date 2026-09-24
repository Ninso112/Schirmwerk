// Heftet einen Eintrag an die Pinnwand oder wieder ab.

import React from 'react';
import { useT } from '../hooks/useT.js';
import { usePinnwand } from '../hooks/usePinnwand.js';

export default function PinKnopf({ type, id, className = '' }) {
  const t = useT();
  const { angeheftet, umschalten } = usePinnwand();
  if (!Number.isInteger(id)) return null;
  const an = angeheftet(type, id);
  return (
    <button
      type="button"
      className={`${className} pin-knopf ${an ? 'is-angeheftet' : ''}`}
      aria-pressed={an}
      title={an ? t('pinRemoveTitle') : t('pinAddTitle')}
      onClick={(e) => { e.stopPropagation(); void umschalten(type, id); }}
    >
      {an ? t('pinRemove') : t('pinAdd')}
    </button>
  );
}
