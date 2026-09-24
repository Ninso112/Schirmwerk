// Hinweis-Tracker im Story-Tab: was die Gruppe entdecken kann, und was sie
// schon weiss. Enthüllen per Häkchen in der Liste oder im Editor.

import React from 'react';
import { useT } from '../hooks/useT.js';
import EditorKopf from './EditorKopf.jsx';

export default function CluesView({ clues, scenes, locations, bearbeitung, onNewClue, onToggleRevealed }) {
  const t = useT();
  const { edit: local, aendern: update, auswahlId, waehle } = bearbeitung;
  const offen = clues.filter((c) => !c.revealed).length;

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>{t('cluesCount', { offen, gesamt: clues.length })}</span>
            <button type="button" className="story-add-btn" onClick={onNewClue} title={t('clueNew')}>+</button>
          </div>
          <div className="story-tree">
            {clues.map((clue) => (
              <div key={clue.id} className={`story-scene-item clue-item ${clue.id === auswahlId ? 'is-selected' : ''} ${clue.revealed ? 'is-revealed' : ''}`}>
                <input
                  type="checkbox"
                  checked={Boolean(clue.revealed)}
                  onChange={() => onToggleRevealed(clue)}
                  title={clue.revealed ? t('clueHideAgain') : t('clueReveal')}
                  aria-label={t('clueRevealedFor', { name: clue.title })}
                />
                <button type="button" className="clue-name" onClick={() => waehle(clue.id)}>{clue.title}</button>
              </div>
            ))}
            {clues.length === 0 && <div className="story-empty">{t('cluesEmpty')}</div>}
          </div>
        </div>
      </aside>

      <main className="story-main">
        {local ? (
          <div className="story-editor">
            <EditorKopf bearbeitung={bearbeitung} titelNeu={t('clueNew')} titelBearbeiten={t('clueEdit')} pinTyp="clues" />
            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label" htmlFor="clue-titel">{t('questTitle')}</label>
                <input id="clue-titel" className="story-input" value={local.title || ''} onChange={(e) => update({ title: e.target.value })} placeholder={t('clueTitlePlaceholder')} />
              </div>
              <label className="story-label clue-status">
                <input type="checkbox" checked={Boolean(local.revealed)} onChange={(e) => update({ revealed: e.target.checked ? 1 : 0 })} />
                {local.revealed ? t('clueRevealed') : t('clueHidden')}
                {local.revealed && local.revealed_at ? ` (${local.revealed_at})` : ''}
              </label>
              <div className="story-field">
                <label className="story-label" htmlFor="clue-text">{t('clueText')}</label>
                <textarea id="clue-text" className="story-textarea" rows={4} value={local.text || ''} onChange={(e) => update({ text: e.target.value })} placeholder={t('clueTextPlaceholder')} />
              </div>
              <div className="story-field-row">
                <div className="story-field">
                  <label className="story-label" htmlFor="clue-szene">{t('clueScene')}</label>
                  <select id="clue-szene" className="story-select" value={local.linked_scene_id ?? ''} onChange={(e) => update({ linked_scene_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">—</option>
                    {scenes.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
                  </select>
                </div>
                <div className="story-field">
                  <label className="story-label" htmlFor="clue-ort">{t('clueLocation')}</label>
                  <select id="clue-ort" className="story-select" value={local.linked_location_id ?? ''} onChange={(e) => update({ linked_location_id: e.target.value ? Number(e.target.value) : null })}>
                    <option value="">—</option>
                    {locations.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="story-field">
                <label className="story-label" htmlFor="clue-notizen">{t('clueNotes')}</label>
                <textarea id="clue-notizen" className="story-textarea" rows={3} value={local.notes || ''} onChange={(e) => update({ notes: e.target.value })} placeholder={t('clueNotesPlaceholder')} />
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder"><p>{t('cluePick')}</p></div>
        )}
      </main>
    </div>
  );
}
