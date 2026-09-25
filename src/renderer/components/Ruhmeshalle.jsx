// Ruhmeshalle: gestorbene und verabschiedete Spielercharaktere bleiben mit
// letzten Worten und Taten erhalten (database/ruhmeshalle.js).

import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { zeigeFehler } from '../hooks/useToast.js';

/** Formular für Abschied oder nachträgliche Bearbeitung. */
export function AbschiedDialog({ name, anfang = {}, bestaetigen, onSpeichern, onClose }) {
  const t = useT();
  const [daten, setDaten] = useState({ art: 'tot', datum: '', letzte_worte: '', taten: '', ...anfang });
  const feld = (key) => ({ value: daten[key] ?? '', onChange: (e) => setDaten({ ...daten, [key]: e.target.value }) });

  return createPortal(
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('hallFarewellTitle', { name })}>
      <div className="confirm-dialog abschied-dialog">
        <h2 className="confirm-title">{t('hallFarewellTitle', { name })}</h2>
        <label className="abschied-feld">
          <span>{t('hallKind')}</span>
          <select className="abend-feld" {...feld('art')}>
            <option value="tot">{t('hallKind_tot')}</option>
            <option value="ruhestand">{t('hallKind_ruhestand')}</option>
          </select>
        </label>
        <label className="abschied-feld">
          <span>{t('hallDate')}</span>
          <input className="abend-feld" {...feld('datum')} placeholder={t('hallDatePlaceholder')} />
        </label>
        <label className="abschied-feld">
          <span>{t('hallLastWords')}</span>
          <textarea className="abend-text" rows={2} {...feld('letzte_worte')} />
        </label>
        <label className="abschied-feld">
          <span>{t('hallDeeds')}</span>
          <textarea className="abend-text" rows={4} {...feld('taten')} placeholder={t('hallDeedsPlaceholder')} />
        </label>
        <div className="confirm-actions">
          <button type="button" className="confirm-btn confirm-btn--deny" onClick={onClose}>{t('cancel')}</button>
          <button type="button" className="confirm-btn confirm-btn--allow" onClick={() => onSpeichern(daten)}>{bestaetigen}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function HallenKarte({ eintrag, onBearbeiten, onZurueck, onLoeschen }) {
  const t = useT();
  const [bild, setBild] = useState(null);
  useEffect(() => {
    window?.electron?.ipc?.invoke('portrait:get', { type: 'hall', id: eintrag.id }).then(setBild).catch(() => {});
  }, [eintrag.id]);
  const beruf = eintrag.charakter?.profession;

  return (
    <article className={`halle-karte halle-karte--${eintrag.art}`}>
      {bild && <img className="halle-bild" src={bild} alt="" />}
      <div className="halle-inhalt">
        <h3 className="halle-name">{eintrag.name}</h3>
        <div className="halle-meta">
          {[t(`hallKind_${eintrag.art}`), beruf, eintrag.datum].filter(Boolean).join(' · ')}
        </div>
        {eintrag.letzte_worte && <blockquote className="halle-worte">„{eintrag.letzte_worte}“</blockquote>}
        {eintrag.taten && <p className="halle-taten">{eintrag.taten}</p>}
        <div className="halle-aktionen">
          <button type="button" className="char-btn char-btn--small" onClick={onBearbeiten}>{t('edit')}</button>
          <button type="button" className="char-btn char-btn--small" onClick={onZurueck}>{t('hallRestore')}</button>
          <button type="button" className="char-btn char-btn--small char-btn--danger" onClick={onLoeschen}>{t('delete')}</button>
        </div>
      </div>
    </article>
  );
}

/** Die Halle unter der Charakter-Übersicht. */
export function RuhmeshalleListe({ onZurueckgeholt, aktualisierung }) {
  const t = useT();
  const ipc = window?.electron?.ipc;
  const [eintraege, setEintraege] = useState([]);
  const [bearbeitet, setBearbeitet] = useState(null);

  const laden = useCallback(() => {
    ipc?.invoke('hall:getAll').then((l) => setEintraege(Array.isArray(l) ? l : [])).catch(() => {});
  }, [ipc]);
  useEffect(() => { laden(); }, [laden, aktualisierung]);

  const aktion = async (kanal, arg) => {
    try {
      await ipc.invoke(kanal, arg);
      laden();
      if (kanal === 'hall:restore') onZurueckgeholt?.();
    } catch (err) { zeigeFehler(err); }
  };

  if (eintraege.length === 0) return null;
  return (
    <section className="halle">
      <h2 className="halle-titel">{t('hallTitle', { n: eintraege.length })}</h2>
      <div className="halle-liste">
        {eintraege.map((e) => (
          <HallenKarte
            key={e.id}
            eintrag={e}
            onBearbeiten={() => setBearbeitet(e)}
            onZurueck={() => aktion('hall:restore', e.id)}
            onLoeschen={async () => {
              const ok = await confirmDialog({ title: t('hallDeleteTitle'), message: t('hallDeleteMsg', { name: e.name }), confirmLabel: t('delete'), danger: true });
              if (ok) void aktion('hall:delete', e.id);
            }}
          />
        ))}
      </div>
      {bearbeitet && (
        <AbschiedDialog
          name={bearbeitet.name}
          anfang={bearbeitet}
          bestaetigen={t('save')}
          onClose={() => setBearbeitet(null)}
          onSpeichern={async (daten) => {
            const { art, datum, letzte_worte, taten } = daten;
            await aktion('hall:update', { id: bearbeitet.id, data: { art, datum, letzte_worte, taten } });
            setBearbeitet(null);
          }}
        />
      )}
    </section>
  );
}
