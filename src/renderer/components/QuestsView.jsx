// Quests-Sub-View in StoryTab.

import React, { useState } from 'react';
import { useT } from '../hooks/useT.js';
import { showToast } from '../hooks/useToast.js';
import { setzeZeit, zeitTeile } from '../../shared/kalender.js';
import EditorKopf from './EditorKopf.jsx';
import { QUEST_STATUSES, QUEST_PRIORITIES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';

/**
 * Frist in Spielwelt-Zeit als Text ("5 23:59"). Übernommen wird beim
 * Verlassen des Feldes; leer heisst "keine Frist".
 */
function FristFeld({ minuten, onChange }) {
  const t = useT();
  const alsText = (m) => {
    if (!Number.isInteger(m)) return '';
    const { tag, uhrzeit } = zeitTeile({ minuten: m });
    return `${tag} ${uhrzeit}`;
  };
  const [text, setText] = useState(() => alsText(minuten));
  const uebernehmen = () => {
    if (!text.trim()) return onChange(null);
    const k = setzeZeit({ minuten: 0 }, text);
    if (k) onChange(k.minuten);
    else {
      showToast(t('kalSetInvalid'), 'error');
      setText(alsText(minuten));
    }
  };
  return (
    <input
      className="story-input"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={uebernehmen}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      placeholder={t('deadlinePlaceholder')}
    />
  );
}

export default function QuestsView({ quests, bearbeitung, onNewQuest, onReorderQuest }) {
  const t = useT();
  const { edit: local, aendern: update, auswahlId: selectedQuestId, waehle: onSelectQuest } = bearbeitung;

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>{t('questsCount', { n: quests.length })}</span>
            <button type="button" className="story-add-btn" onClick={onNewQuest} title={t('questNew')}>+</button>
          </div>
          <div className="story-tree">
            {quests.map((quest) => {
              return (
                <button
                  key={quest.id}
                  type="button"
                  className={`story-scene-item ${quest.id === selectedQuestId ? 'is-selected' : ''}`}
                  onClick={() => onSelectQuest(quest.id)}
                  draggable
                  onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(quest.id)); e.dataTransfer.effectAllowed = 'move'; }}
                  onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const fromId = Number(e.dataTransfer.getData('text/plain'));
                    if (Number.isInteger(fromId) && fromId !== quest.id) onReorderQuest?.(fromId, quest.id);
                  }}
                >
                  <span className={`quest-priority-badge quest-priority-badge--${(quest.priority || 'Normal').toLowerCase()}`}>{quest.priority || 'Normal'}</span>
                  <span className="story-scene-title">{quest.title}</span>
                  <span className="story-scene-status-icon">{quest.status === 'Abgeschlossen' ? '✓' : quest.status === 'Fehlgeschlagen' ? '✕' : '●'}</span>
                </button>
              );
            })}
            {quests.length === 0 && <div className="story-empty">{t('noQuests')}</div>}
          </div>
        </div>
      </aside>

      <main className="story-main">
        {local ? (
          <div className="story-editor">
            <EditorKopf bearbeitung={bearbeitung} titelNeu={t('questNew')} titelBearbeiten={t('questEdit')} pinTyp="quests" />
            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label">{t('questTitle')}</label>
                <input className="story-input" value={local.title || ''} onChange={(e) => update({ title: e.target.value })} placeholder={t('placeholderQuestName')} />
              </div>
              <div className="story-field-row">
                <div className="story-field">
                  <label className="story-label">{t('questStatus')}</label>
                  <select className="story-select" value={local.status || 'Aktiv'} onChange={(e) => update({ status: e.target.value })}>
                    {QUEST_STATUSES.map((s) => <option key={s} value={s}>{t(enumKey(s))}</option>)}
                  </select>
                </div>
                <div className="story-field">
                  <label className="story-label">{t('questPriority')}</label>
                  <select className="story-select" value={local.priority || 'Normal'} onChange={(e) => update({ priority: e.target.value })}>
                    {QUEST_PRIORITIES.map((p) => <option key={p} value={p}>{t(enumKey(p))}</option>)}
                  </select>
                </div>
              </div>
              <div className="story-field">
                <label className="story-label">{t('questDescription')}</label>
                <textarea className="story-textarea" rows={4} value={local.description || ''} onChange={(e) => update({ description: e.target.value })} placeholder={t('placeholderQuestDesc')} />
              </div>
              <div className="story-field">
                <label className="story-label">{t('questRewardLabel')}</label>
                <input className="story-input" value={local.reward || ''} onChange={(e) => update({ reward: e.target.value })} placeholder={t('placeholderQuestReward')} />
              </div>
              <div className="story-field">
                <label className="story-label">{t('deadlineLabel')}</label>
                {/* key: beim Wechsel der Quest das Feld neu aufsetzen */}
                <FristFeld key={local.id ?? 'neu'} minuten={local.deadline_minutes} onChange={(m) => update({ deadline_minutes: m })} />
                <div className="story-hint">{t('deadlineHint')}</div>
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder">
            <p>{t('questPick')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
