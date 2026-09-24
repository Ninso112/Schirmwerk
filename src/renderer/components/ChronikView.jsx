// Chronik der Spielwelt im Log-Tab: Ereignisse festhalten, mit der Zeit
// des Spielwelt-Kalenders, falls er läuft.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useKalender } from '../hooks/useKalender.js';
import { showToast } from '../hooks/useToast.js';
import { zeitText } from '../../shared/kalender.js';

export default function ChronikView() {
  const t = useT();
  const [kalender] = useKalender();
  const [eintraege, setEintraege] = useState([]);
  const [text, setText] = useState('');

  const ipc = window?.electron?.ipc;

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const liste = await ipc.invoke('chronicle:getAll').catch(() => []);
    setEintraege(Array.isArray(liste) ? liste : []);
  }, [ipc]);

  // laden setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { laden(); }, [laden]);

  useEffect(() => {
    window.addEventListener('schirmwerk:undo', laden);
    return () => window.removeEventListener('schirmwerk:undo', laden);
  }, [laden]);

  const festhalten = async () => {
    const inhalt = text.trim();
    if (!inhalt || !ipc?.invoke) return;
    try {
      await ipc.invoke('chronicle:create', { text: inhalt, world_minutes: kalender?.enabled ? kalender.minuten : null });
      setText('');
      await laden();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  };

  const loeschen = async (id) => {
    await ipc?.invoke('chronicle:delete', id).catch(() => {});
    await laden();
  };

  return (
    <div className="chronik-view">
      <div className="chronik-eingabe">
        <input
          className="log-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') void festhalten(); }}
          placeholder={t('chronikPlaceholder')}
          aria-label={t('chronikNew')}
        />
        <button type="button" className="log-btn log-btn--primary" onClick={festhalten} disabled={!text.trim()}>
          {t('chronikAdd')}
        </button>
      </div>
      <div className="log-hint">
        {kalender?.enabled ? t('chronikHintTime', { zeit: zeitText(kalender.minuten, t) }) : t('chronikHintNoTime')}
      </div>
      {eintraege.length === 0 ? (
        <div className="log-empty">{t('chronikEmpty')}</div>
      ) : (
        <ol className="chronik-liste">
          {eintraege.map((e) => (
            <li key={e.id} className="chronik-eintrag">
              <span className="chronik-zeit">{e.world_minutes != null ? zeitText(e.world_minutes, t) : '—'}</span>
              <span className="chronik-text">{e.text}</span>
              <button type="button" className="chronik-loeschen" onClick={() => loeschen(e.id)} title={t('delete')} aria-label={t('delete')}>×</button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
