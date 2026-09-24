// Porträtbild für einen Charakter, NSC oder eine Bestiarium-Vorlage.
//
// Eine Komponente für alle drei, weil sich nur der Typ unterscheidet.
// Das Bild liegt als Data-URL in der Datenbank und wird erst geladen,
// wenn ein Bogen aufgeschlagen wird — die Listen fassen es nie an.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { showToast, fehlerText } from '../hooks/useToast.js';
import '../styles/portrait.css';

/**
 * @param {{type: 'character'|'npc'|'template', id: number|null, name?: string}} props
 *   Ohne id (ein noch nicht gespeicherter Eintrag) zeigt die Komponente
 *   einen Hinweis statt eines toten Knopfs.
 */
export default function PortraitPicker({ type, id, name }) {
  const t = useT();
  const [bild, setBild] = useState(null);
  const [laedt, setLaedt] = useState(false);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke || !id) { setBild(null); return undefined; }

    // Antworten verwerfen, die nach einem Wechsel des Eintrags
    // eintreffen — sonst zeigte der Bogen kurz das falsche Gesicht.
    let veraltet = false;
    api.invoke('portrait:get', { type, id })
      .then((wert) => { if (!veraltet) setBild(typeof wert === 'string' ? wert : null); })
      .catch(() => {});
    return () => { veraltet = true; };
  }, [type, id]);

  const handleWaehlen = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke || !id) return;
    setLaedt(true);
    try {
      const res = await api.invoke('portrait:choose', { type, id });
      if (res?.canceled) return;
      if (res?.ok) {
        setBild(res.dataUrl);
        showToast(t('portraitSaved', { kb: Math.max(1, Math.round(res.bytes / 1024)) }), 'success');
      } else {
        showToast(t('errorPrefix', { message: res?.error || '' }), 'error');
      }
    } catch (err) {
      showToast(t('errorPrefix', { message: fehlerText(err) }), 'error');
    } finally {
      setLaedt(false);
    }
  }, [type, id, t]);

  const handleEntfernen = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke || !id) return;
    await api.invoke('portrait:delete', { type, id }).catch(() => {});
    setBild(null);
  }, [type, id]);

  if (!id) {
    return (
      <div className="portrait portrait--leer">
        <div className="portrait-hinweis">{t('portraitSaveFirst')}</div>
      </div>
    );
  }

  return (
    <div className="portrait">
      {bild ? (
        <img src={bild} alt={t('portraitAlt', { name: name || '' })} className="portrait-bild" />
      ) : (
        <div className="portrait-platzhalter" aria-hidden="true" />
      )}
      <div className="portrait-aktionen">
        <button type="button" className="portrait-btn" onClick={handleWaehlen} disabled={laedt}>
          {laedt ? t('portraitLoading') : (bild ? t('portraitReplace') : t('portraitChoose'))}
        </button>
        {bild && (
          <button type="button" className="portrait-btn" onClick={handleEntfernen}>
            {t('remove')}
          </button>
        )}
      </div>
    </div>
  );
}
