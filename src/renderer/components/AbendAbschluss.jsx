// "Abend abschliessen": die Handgriffe am Sitzungsende an einer Stelle —
// Steigerung, Sitzungsprotokoll, Spotlight, Geistesblitze, Sicherung. Die
// Steigerung steht zuerst: sie zählt Proben seit dem letzten Protokoll,
// nach dem Speichern wären die dieses Abends nicht mehr dabei.

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../hooks/useT.js';
import { useSpotlight } from '../hooks/useSpotlight.js';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { abendEntwurf } from '../../shared/sessionRecap.js';
import { auswertung } from '../../shared/spotlight.js';
import SteigerungDialog from './SteigerungDialog.jsx';
import '../styles/confirm.css';

// Ausserhalb der Komponente: innen definiert wäre es bei jedem Rendern ein
// neuer Typ — React baute die Kinder neu auf, das Textfeld verlöre beim
// Tippen den Fokus.
function Schritt({ nummer, titel, fertig, children }) {
  return (
    <section className={`abend-schritt ${fertig ? 'is-erledigt' : ''}`}>
      <h3 className="abend-titel"><span className="abend-nummer">{fertig ? '✓' : nummer}</span>{titel}</h3>
      {children}
    </section>
  );
}

export default function AbendAbschluss({ onClose }) {
  const t = useT();
  const [erledigt, setErledigt] = useState({});
  const [charaktere, setCharaktere] = useState([]);
  const [entwurf, setEntwurf] = useState(null);
  const [steigerungOffen, setSteigerungOffen] = useState(false);
  const [spotlight, speichereSpotlight] = useSpotlight();
  const ipc = window?.electron?.ipc;

  useEffect(() => {
    if (!ipc?.invoke) return;
    const hole = (k, a) => ipc.invoke(k, a).catch(() => []);
    Promise.all([hole('sessions:getAll'), hole('changelog:getAll'), hole('chronicle:getAll'), hole('diceLog:list', { limit: 1000 }), hole('characters:getAll')])
      .then(([sessions, changelog, chronik, wuerfe, chars]) => {
        setCharaktere((chars || []).filter((c) => c.is_player_character !== 0));
        setEntwurf(abendEntwurf({ sessions, changelog, chronik, wuerfe, t }));
      });
  }, [ipc, t]);

  useEffect(() => {
    const beiTaste = (e) => { if (e.key === 'Escape' && !steigerungOffen) onClose(); };
    window.addEventListener('keydown', beiTaste);
    return () => window.removeEventListener('keydown', beiTaste);
  }, [onClose, steigerungOffen]);

  const fertig = (schritt) => setErledigt((e) => ({ ...e, [schritt]: true }));

  const sitzungSpeichern = async () => {
    try {
      await ipc.invoke('sessions:create', entwurf);
      window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
      fertig('protokoll');
    } catch (err) { zeigeFehler(err); }
  };

  const sichern = async () => {
    try {
      const name = await ipc.invoke('campaign:getActive');
      const res = await ipc.invoke('backups:create', name);
      if (!res?.ok) throw new Error(res?.error || t('eveningBackupFailed'));
      fertig('sicherung');
      showToast(t('backupCreated', { path: res.path }), 'success');
    } catch (err) { zeigeFehler(err); }
  };

  // Geistesblitzpunkte regenerieren laut Regelwerk zu jedem Spielabend.
  const geistesblitzeErneuern = async () => {
    try {
      await Promise.all(charaktere.map((c) => ipc.invoke('characters:update', { id: c.id, data: { geistesblitz_verbraucht: {} } })));
      window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
      fertig('geistesblitz');
    } catch (err) { zeigeFehler(err); }
  };

  const spot = spotlight && charaktere.length ? auswertung(spotlight, charaktere) : null;

  return createPortal(
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('eveningTitle')}>
      <div className="confirm-dialog verlauf-dialog abend-dialog">
        <div className="verlauf-kopf">
          <h2 className="confirm-title">{t('eveningTitle')}</h2>
          <button type="button" className="verlauf-zu" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <div className="verlauf-liste">
          <Schritt fertig={erledigt.steigerung} nummer="1" titel={t('eveningStepAdvance')}>
            <p className="steigerung-hinweis">{t('eveningAdvanceHint')}</p>
            <button type="button" className="confirm-btn" onClick={() => setSteigerungOffen(true)} disabled={erledigt.protokoll}>
              {t('advanceButton')}
            </button>
          </Schritt>

          <Schritt fertig={erledigt.protokoll} nummer="2" titel={t('eveningStepLog')}>
            {entwurf ? (
              <>
                <textarea
                  className="abend-text"
                  rows={8}
                  value={entwurf.summary}
                  onChange={(e) => setEntwurf({ ...entwurf, summary: e.target.value })}
                  disabled={erledigt.protokoll}
                  aria-label={t('eveningSummary')}
                />
                <input
                  className="abend-feld"
                  value={entwurf.cliffhanger}
                  onChange={(e) => setEntwurf({ ...entwurf, cliffhanger: e.target.value })}
                  placeholder={t('eveningCliffhanger')}
                  disabled={erledigt.protokoll}
                  aria-label={t('eveningCliffhanger')}
                />
                <button type="button" className="confirm-btn confirm-btn--allow" onClick={sitzungSpeichern} disabled={erledigt.protokoll}>
                  {t('eveningSaveSession', { n: entwurf.session_number })}
                </button>
              </>
            ) : <div className="verlauf-leer">{t('loading')}</div>}
          </Schritt>

          <Schritt fertig={erledigt.spotlight} nummer="3" titel={t('spotlightTitle')}>
            {spot && spot.zeilen.some((z) => z.n > 0) ? (
              <p className="steigerung-hinweis">
                {spot.zeilen.map((z) => `${z.name}: ${z.n}`).join(' · ')}
                {spot.zuKurz.length > 0 && ` — ${t('spotlightShort', { namen: spot.zuKurz.join(', ') })}`}
              </p>
            ) : <p className="steigerung-hinweis">{t('spotlightNone')}</p>}
            <button type="button" className="confirm-btn" onClick={async () => { await speichereSpotlight({ seit: null, zaehler: {} }); fertig('spotlight'); }} disabled={erledigt.spotlight}>
              {t('spotlightReset')}
            </button>
          </Schritt>

          <Schritt fertig={erledigt.geistesblitz} nummer="4" titel={t('eveningStepGbp')}>
            <p className="steigerung-hinweis">{t('eveningGbpHint')}</p>
            <button type="button" className="confirm-btn" onClick={geistesblitzeErneuern} disabled={erledigt.geistesblitz || charaktere.length === 0}>
              {t('eveningGbpReset')}
            </button>
          </Schritt>

          <Schritt fertig={erledigt.sicherung} nummer="5" titel={t('eveningStepBackup')}>
            <button type="button" className="confirm-btn" onClick={sichern} disabled={erledigt.sicherung}>{t('backupNow')}</button>
          </Schritt>
        </div>
        <div className="confirm-actions">
          <button type="button" className="confirm-btn confirm-btn--allow" onClick={onClose}>{t('eveningDone')}</button>
        </div>
      </div>
      {steigerungOffen && (
        <SteigerungDialog
          charaktere={charaktere}
          onUpdate={(id, data) => ipc.invoke('characters:update', { id, data })}
          onClose={() => { setSteigerungOffen(false); fertig('steigerung'); }}
        />
      )}
    </div>,
    document.body,
  );
}
