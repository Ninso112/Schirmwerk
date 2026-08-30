// Quests-Sub-View in StoryTab.

import React, { useState, useCallback, useEffect } from 'react';
import { useT } from '../hooks/useT.js';

const QUEST_STATUSES = ['Aktiv', 'Abgeschlossen', 'Fehlgeschlagen', 'Pausiert'];
const QUEST_PRIORITIES = ['Niedrig', 'Normal', 'Kritisch'];
const PRIORITY_ORDER = { Kritisch: 0, Normal: 1, Niedrig: 2 };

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

  // Lokale DnD-Reihenfolge (ueberschreibt die sortierte Liste)
  const [reorderedIds, setReorderedIds] = useState(null);
  const orderedQuests = reorderedIds
    ? reorderedIds.map((id) => quests.find((q) => q.id === id)).filter(Boolean)
    : [...quests]
        .sort((a, b) => (PRIORITY_ORDER[a.priority] ?? 1) - (PRIORITY_ORDER[b.priority] ?? 1))
        .map((q) => q.id);

  const handleReorder = useCallback((fromId, toId) => {
    setReorderedIds((prev) => {
      const ids = prev || orderedQuests;
      const fromIdx = ids.indexOf(fromId);
      const toIdx = ids.indexOf(toId);
      if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
      const next = [...ids];
      next.splice(fromIdx, 1);
      next.splice(toIdx, 0, fromId);
      return next;
    });
    onReorderQuest?.(fromId, toId);
  }, [orderedQuests, onReorderQuest]);

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>Quests ({quests.length})</span>
            <button type="button" className="story-add-btn" onClick={onNewQuest} title="Neue Quest">+</button>
          </div>
          <div className="story-tree">
            {orderedQuests.map((id) => {
              const quest = quests.find((q) => q.id === id);
              if (!quest) return null;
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
                    if (Number.isInteger(fromId) && fromId !== quest.id) handleReorder(fromId, quest.id);
                  }}
                >
                  <span className={`quest-priority-badge quest-priority-badge--${(quest.priority || 'Normal').toLowerCase()}`}>{quest.priority || 'Normal'}</span>
                  <span className="story-scene-title">{quest.title}</span>
                  <span className="story-scene-status-icon">{quest.status === 'Abgeschlossen' ? '✅' : quest.status === 'Fehlgeschlagen' ? '❌' : '🗡️'}</span>
                </button>
              );
            })}
            {quests.length === 0 && <div className="story-empty">Noch keine Quests. Klicke + zum Erstellen.</div>}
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
                  {savingQuest ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                </span>
              )}
              <div className="story-editor-actions">
                {local.id && <button type="button" className="story-btn story-btn--danger" onClick={onDeleteQuest}>{t('delete')}</button>}
                <button type="button" className="story-btn" onClick={() => onSelectQuest(null)}>{t('cancel')}</button>
                <button type="button" className="story-btn story-btn--primary" onClick={handleSave} disabled={savingQuest}>
                  {savingQuest ? 'Speichere…' : 'Speichern'}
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
                    {QUEST_STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                </div>
                <div className="story-field">
                  <label className="story-label">{t('questPriority')}</label>
                  <select className="story-select" value={local.priority || 'Normal'} onChange={(e) => update({ priority: e.target.value })}>
                    {QUEST_PRIORITIES.map((p) => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="story-field">
                <label className="story-label">{t('questDescription')}</label>
                <textarea className="story-textarea" rows={4} value={local.description || ''} onChange={(e) => update({ description: e.target.value })} placeholder={t('placeholderQuestDesc')} />
              </div>
              <div className="story-field">
                <label className="story-label">Belohnung</label>
                <input className="story-input" value={local.reward || ''} onChange={(e) => update({ reward: e.target.value })} placeholder={t('placeholderQuestReward')} />
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder">
            <div className="story-placeholder-icon">🗡️</div>
            <p>Wähle eine Quest aus oder erstelle eine neue mit dem <strong>+</strong> Button.</p>
          </div>
        )}
      </main>
    </div>
  );
}
