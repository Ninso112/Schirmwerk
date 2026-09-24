// Handout-Bibliothek im Log-Tab: Briefe, Steckbriefe, Bilder mit Text
// vorbereiten und am Abend mit einem Klick ins Spielerfenster schicken.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import { zeigeSpielern } from '../utils/handout.js';
import EditorKopf from './EditorKopf.jsx';
import SafeMarkdown from './SafeMarkdown.jsx';
import { showToast } from '../hooks/useToast.js';
import { useBildUrl } from '../hooks/useBildUrl.js';
import { istBildRef } from '../../shared/bilder.js';

export default function HandoutsView({ oeffneId = null, onGeoeffnet }) {
  const t = useT();
  const [handouts, setHandouts] = useState([]);
  const ipc = window?.electron?.ipc;

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const liste = await ipc.invoke('handouts:getAll').catch(() => []);
    setHandouts(Array.isArray(liste) ? liste : []);
  }, [ipc]);

  // laden setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { laden(); }, [laden]);

  useEffect(() => {
    window.addEventListener('schirmwerk:undo', laden);
    return () => window.removeEventListener('schirmwerk:undo', laden);
  }, [laden]);

  const handout = useEintragBearbeiten({
    domaene: 'handouts', liste: handouts, setListe: setHandouts, nachSpeichern: laden,
    loeschDialog: { title: t('handoutLibDelete'), message: t('handoutLibDeleteMsg'), confirmLabel: t('delete') },
  });
  const { edit: local, aendern, waehle } = handout;

  // Von Pinnwand oder Palette geöffnet: auswählen, sobald die Liste da ist.
  useEffect(() => {
    if (oeffneId == null || !handouts.some((h) => h.id === oeffneId)) return;
    waehle(oeffneId);
    onGeoeffnet?.();
  }, [oeffneId, handouts, waehle, onGeoeffnet]);

  // In die Kampagne übernommen, damit Export und Sicherung es mitnehmen.
  const bildWaehlen = async () => {
    const res = await ipc?.invoke('images:choose', { zweck: 'handout' }).catch((err) => ({ error: err.message }));
    if (res?.ok) aendern({ image_path: res.ref });
    else if (res?.error) showToast(t('errorPrefix', { message: res.error }), 'error');
  };
  const vorschau = useBildUrl(local?.image_path);

  return (
    <div className="handouts-view">
      <aside className="handouts-liste">
        <button type="button" className="log-btn log-btn--primary" onClick={() => handout.neu({ title: '', text: '', image_path: '' })}>
          {t('handoutLibNew')}
        </button>
        {handouts.length === 0 && <div className="log-empty">{t('handoutLibEmpty')}</div>}
        {handouts.map((h) => (
          <div key={h.id} className={`handouts-eintrag ${local?.id === h.id ? 'is-active' : ''}`}>
            <button type="button" className="handouts-name" onClick={() => waehle(h.id)}>{h.title}</button>
            <button
              type="button"
              className="log-btn"
              onClick={() => zeigeSpielern({ title: h.title, text: h.text, imagePath: h.image_path }, t)}
              title={t('handoutShowTitle')}
            >
              {t('handoutShow')}
            </button>
          </div>
        ))}
      </aside>

      <main className="handouts-editor">
        {local ? (
          <div className="story-editor">
            <EditorKopf bearbeitung={handout} titelNeu={t('handoutLibNew')} titelBearbeiten={t('handoutLibEdit')} pinTyp="handouts" />
            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label" htmlFor="handout-titel">{t('questTitle')}</label>
                <input id="handout-titel" className="story-input" value={local.title || ''} onChange={(e) => aendern({ title: e.target.value })} placeholder={t('handoutLibTitlePlaceholder')} />
              </div>
              <div className="story-field">
                <label className="story-label" htmlFor="handout-text">{t('handoutLibText')}</label>
                <textarea id="handout-text" className="story-textarea" rows={8} value={local.text || ''} onChange={(e) => aendern({ text: e.target.value })} placeholder={t('handoutLibTextPlaceholder')} />
              </div>
              <div className="story-field">
                <span className="story-label">{t('handoutLibImage')}</span>
                <div className="handouts-bild-zeile">
                  <button type="button" className="story-btn" onClick={bildWaehlen}>{local.image_path ? t('mapReplaceImage') : t('handoutLibImagePick')}</button>
                  {local.image_path && (
                    <>
                      <span className="handouts-pfad">{istBildRef(local.image_path) ? t('handoutLibImageStored') : local.image_path.split(/[\\/]/).pop()}</span>
                      <button type="button" className="story-btn" onClick={() => aendern({ image_path: '' })}>{t('remove')}</button>
                    </>
                  )}
                </div>
              </div>
              <div className="story-field">
                <span className="story-label">{t('handoutLibPreview')}</span>
                <div className="handouts-vorschau">
                  {vorschau && <img src={vorschau} alt="" className="handouts-bild" />}
                  <SafeMarkdown>{local.text || ''}</SafeMarkdown>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder"><p>{t('handoutLibPick')}</p></div>
        )}
      </main>
    </div>
  );
}
