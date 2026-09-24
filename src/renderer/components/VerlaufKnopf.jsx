// "Verlauf": zeigt, was sich an einem Eintrag wann geändert hat — und ob
// von Hand oder durch die KI. Die Daten kommen aus dem Changelog.

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../hooks/useT.js';
import { feldAenderungen } from '../../shared/verlauf.js';
import '../styles/confirm.css';

const AKTION = { create: 'changelogCreate', update: 'changelogUpdate', delete: 'changelogDelete' };

function VerlaufDialog({ table, id, onClose }) {
  const t = useT();
  const [eintraege, setEintraege] = useState(null);

  useEffect(() => {
    window?.electron?.ipc?.invoke('changelog:forEntry', { table, id })
      .then((l) => setEintraege(Array.isArray(l) ? l : []))
      .catch(() => setEintraege([]));
  }, [table, id]);

  useEffect(() => {
    const beiTaste = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', beiTaste);
    return () => window.removeEventListener('keydown', beiTaste);
  }, [onClose]);

  // Portal: der Knopf sitzt oft in Leisten mit overflow/transform, die ein
  // fixes Overlay sonst beschneiden würden.
  return createPortal(
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('historyTitle')} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="confirm-dialog verlauf-dialog">
        <div className="verlauf-kopf">
          <h2 className="confirm-title">{t('historyTitle')}</h2>
          <button type="button" className="verlauf-zu" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        {eintraege === null && <div className="verlauf-leer">{t('loading')}</div>}
        {eintraege?.length === 0 && <div className="verlauf-leer">{t('historyEmpty')}</div>}
        <ol className="verlauf-liste">
          {(eintraege || []).map((e) => {
            const felder = feldAenderungen(e);
            const ki = String(e.source || '').startsWith('ki:');
            return (
              <li key={e.id} className="verlauf-eintrag">
                <div className="verlauf-meta">
                  <span>{new Date(`${e.timestamp}Z`).toLocaleString()}</span>
                  <span>{t(AKTION[e.action] || e.action)}</span>
                  <span className={ki ? 'verlauf-ki' : ''}>{ki ? t('historyByAi') : t('historyByHand')}</span>
                  {String(e.source || '').endsWith(':zurueck') && <span>{t('historyUndone')}</span>}
                </div>
                {felder.map((f) => (
                  <div key={f.feld} className="verlauf-feld">
                    <span className="verlauf-feldname">{t(`feld_${f.feld}`) === `feld_${f.feld}` ? f.feld : t(`feld_${f.feld}`)}</span>
                    <span className="verlauf-alt">{f.alt}</span>
                    <span aria-hidden="true">→</span>
                    <span className="verlauf-neu">{f.neu}</span>
                  </div>
                ))}
              </li>
            );
          })}
        </ol>
      </div>
    </div>,
    document.body,
  );
}

/** @param {{table: string, id: number, className?: string}} props table wie die Suchtreffer-Typen */
export default function VerlaufKnopf({ table, id, className = '' }) {
  const t = useT();
  const [offen, setOffen] = useState(false);
  if (!Number.isInteger(id)) return null;
  return (
    <>
      <button type="button" className={className} onClick={() => setOffen(true)} title={t('historyButtonTitle')}>
        {t('historyButton')}
      </button>
      {offen && <VerlaufDialog table={table} id={id} onClose={() => setOffen(false)} />}
    </>
  );
}
