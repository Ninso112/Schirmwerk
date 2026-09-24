// Kopfzeile der Story-Editoren (Szene, Quest, Fraktion): Titel,
// Auto-Save-Status und Löschen/Abbrechen/Speichern — vorher dreimal gleich.

import React from 'react';
import { useT } from '../hooks/useT.js';

/** @param {{ bearbeitung: ReturnType<typeof import('../hooks/useEintragBearbeiten.js').useEintragBearbeiten>, titelNeu: string, titelBearbeiten: string, children?: React.ReactNode }} props  children: zusätzliche Knöpfe vor Löschen */
export default function EditorKopf({ bearbeitung, titelNeu, titelBearbeiten, children }) {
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
        {edit.id && <button type="button" className="story-btn story-btn--danger" onClick={loeschen}>{t('delete')}</button>}
        <button type="button" className="story-btn" onClick={() => waehle(null)}>{t('cancel')}</button>
        <button type="button" className="story-btn story-btn--primary" onClick={speichern} disabled={saving}>
          {saving ? t('saving') : t('save')}
        </button>
      </div>
    </div>
  );
}
