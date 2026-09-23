// Quests-Sub-View in StoryTab.

import React, { useState, useCallback, useEffect } from 'react';
import { useT } from '../hooks/useT.js';
import { QUEST_STATUSES, QUEST_PRIORITIES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';

export default function QuestsView({
  quests,
  selectedQuestId,
  questEdit,
  setQuestEdit,
  savingQuest,
  onSelectQuest,
  onNewQuest,
  onSaveQuest,
  onDeleteQuest,
  onReorderQuest,
}) {
  const t = useT();
  const [local, setLocal] = useState(questEdit);
  useEffect(() => { setLocal(questEdit); }, [questEdit]);

  const update = useCallback((patch) => {
    setLocal((d) => ({ ...(d || {}), ...patch }));
    setQuestEdit((d) => ({ ...(d || {}), ...patch }));
  }, [setQuestEdit]);

  const handleSave = useCallback(() => { if (local) onSaveQuest(local); }, [local, onSaveQuest]);

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>Quests ({quests.length})</span>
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
            <div className="story-editor-header">
              <h2 className="story-section-title">{local.id ? 'Quest bearbeiten' : 'Neue Quest'}</h2>
              {local.id && (
                <span className="log-autosave-status" aria-live="polite">
                  {savingQuest ? 'Speichere…' : 'Auto-Save aktiv'}
                </span>
              )}
              <div className="story-editor-actions">
                {local.id && <button type="button" className="story-btn story-btn--danger" onClick={onDeleteQuest}>{t('delete')}</button>}
                <button type="button" className="story-btn" onClick={() => onSelectQuest(null)}>{t('cancel')}</button>
                <button type="button" className="story-btn story-btn--primary" onClick={handleSave} disabled={savingQuest}>
                  {savingQuest ? t('saving') : t('save')}
                </button>
              </div>
            </div>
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
