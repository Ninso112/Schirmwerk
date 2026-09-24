// Kopfzeile der Story-Editoren (Szene, Quest, Fraktion): Titel,
// Auto-Save-Status und Löschen/Abbrechen/Speichern — vorher dreimal gleich.

import React from 'react';
import { useT } from '../hooks/useT.js';
import PinKnopf from './PinKnopf.jsx';
import VerlaufKnopf from './VerlaufKnopf.jsx';

/** @param {{ bearbeitung: ReturnType<typeof import('../hooks/useEintragBearbeiten.js').useEintragBearbeiten>, titelNeu: string, titelBearbeiten: string, pinTyp?: string, children?: React.ReactNode }} props  children: zusätzliche Knöpfe vor Löschen; pinTyp: Typ für die Pinnwand */
export default function EditorKopf({ bearbeitung, titelNeu, titelBearbeiten, pinTyp, children }) {
  const t = useT();
  const { edit, saving, speichern, loeschen, waehle } = bearbeitung;
  return (
    <div className="story-editor-header">
      <h2 className="story-section-title">{edit.id ? titelBearbeiten : titelNeu}</h2>
      {edit.id && (
        <span className="log-autosave-status" aria-live="polite">
          {saving ? t('saving') : t('autoSaveActive')}
        </span>
      )}
      <div className="story-editor-actions">
        {children}
        {pinTyp && edit.id && <PinKnopf type={pinTyp} id={edit.id} className="story-btn" />}
        {pinTyp && edit.id && <VerlaufKnopf table={pinTyp} id={edit.id} className="story-btn" />}
        {edit.id && <button type="button" className="story-btn story-btn--danger" onClick={loeschen}>{t('delete')}</button>}
        <button type="button" className="story-btn" onClick={() => waehle(null)}>{t('cancel')}</button>
        <button type="button" className="story-btn story-btn--primary" onClick={speichern} disabled={saving}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>
    </div>
  );
}
