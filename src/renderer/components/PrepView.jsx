// Vorbereitungs-Sub-View in LogTab.
// Zeigt Cliffhanger, aktive Quests, offene Plot-Hooks und nächste Szene.
// Plus einfache Checkliste mit lokalen Notizen.

import React, { useState, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { confirmDialog } from './ConfirmDialog.jsx';
import { zeigeFehler } from '../hooks/useToast.js';
import VorbereitungsPruefung from './VorbereitungsPruefung.jsx';

export default function PrepView({ prepData, ipc, onReload }) {
  const t = useT();
  const {
    prepSession, prepQuests, prepHooks, prepNextScene, prepNotes,
  } = prepData;
  const [localEdit, setLocalEdit] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleNew = useCallback(() => {
    setLocalEdit({ title: '', content: '', folder: 'Vorbereitung', tags: [] });
  }, []);

  const handleSelect = useCallback((note) => {
    setLocalEdit({ ...note });
  }, []);

  const handleSave = useCallback(async () => {
    if (!localEdit) return;
    setSaving(true);
    try {
      if (localEdit.id) {
        await ipc.invoke('notes:update', { id: localEdit.id, data: localEdit });
      } else {
        await ipc.invoke('notes:create', localEdit);
      }
      setLocalEdit(null);
      onReload?.();
    } catch (err) {
      zeigeFehler(err);
    } finally {
      setSaving(false);
    }
  }, [localEdit, ipc, onReload]);

  const handleDelete = useCallback(async () => {
    if (!localEdit?.id) return;
    // Wie überall sonst erst nachfragen — hier löschte ein Klick sofort.
    const ok = await confirmDialog({
      title: t('dialogDeleteNote'), message: t('dialogDeleteNoteMsg'), confirmLabel: t('delete'), danger: true,
    });
    if (!ok) return;
    await ipc.invoke('notes:delete', localEdit.id);
    setLocalEdit(null);
    onReload?.();
  }, [localEdit, ipc, onReload, t]);

  return (
    <div className="log-body prep-panel">
      <aside className="log-sidebar">
        <div className="log-sidebar-header">
          <span>{t('checklistCount', { n: prepNotes.length })}</span>
          <button type="button" className="log-add-btn" onClick={handleNew}>+</button>
        </div>
        <div className="log-note-list">
          {prepNotes.map(note => (
            <button
              key={note.id}
              type="button"
              className={`log-note-item ${localEdit?.id === note.id ? 'is-selected' : ''}`}
              onClick={() => handleSelect(note)}
            >
              <span className="log-note-title">{note.title || t('untitled')}</span>
            </button>
          ))}
          {prepNotes.length === 0 && <div className="log-empty">{t('noEntries')}</div>}
        </div>
        {localEdit && (
          <div className="prep-note-editor">
            <input
              className="log-input"
              placeholder={t('placeholderPrepTitle')}
              value={localEdit.title || ''}
              onChange={e => setLocalEdit(d => ({ ...d, title: e.target.value }))}
            />
            <textarea
              className="log-textarea"
              rows={4}
              placeholder={t('placeholderPrepContent')}
              value={localEdit.content || ''}
              onChange={e => setLocalEdit(d => ({ ...d, content: e.target.value }))}
            />
            <div className="prep-note-actions">
              {localEdit.id && (
                <button type="button" className="log-btn log-btn--danger" onClick={handleDelete}>{t('delete')}</button>
              )}
              <button type="button" className="log-btn" onClick={() => setLocalEdit(null)}>{t('cancel')}</button>
              <button type="button" className="log-btn log-btn--primary" disabled={saving} onClick={handleSave}>
                {saving ? t('saving') : t('save')}
              </button>
            </div>
          </div>
        )}
      </aside>

      <main className="log-main">
        <div className="prep-sections">
          <VorbereitungsPruefung />

          <div className="prep-section">
            <h3 className="prep-section-title">{t('prepCliffhanger')}</h3>
            {prepSession ? (
              <div className="prep-section-content">
                <div className="prep-session-meta">{t('sessionTitle', { n: prepSession.session_number })} · {prepSession.date || '?'}</div>
                <p className="prep-text">{prepSession.cliffhanger || <em>{t('noCliffhanger')}</em>}</p>
              </div>
            ) : (
              <div className="prep-empty">{t('noSessionsAvailable')}</div>
            )}
          </div>

          <div className="prep-section">
            <h3 className="prep-section-title">{t('dashboardActiveQuests')} ({prepQuests.length})</h3>
            <div className="prep-section-content">
              {prepQuests.length > 0 ? prepQuests.map(q => (
                <div key={q.id} className="prep-item">
                  <span className={`quest-priority-badge quest-priority-badge--${(q.priority || 'Normal').toLowerCase()}`}>{q.priority}</span>
                  <span className="prep-item-title">{q.title}</span>
                </div>
              )) : <div className="prep-empty">{t('noOpenQuests')}</div>}
            </div>
          </div>

          <div className="prep-section">
            <h3 className="prep-section-title">{t('dashboardOpenHooks')} ({prepHooks.length})</h3>
            <div className="prep-section-content">
              {prepHooks.length > 0 ? prepHooks.map(h => (
                <div key={h.id} className="prep-item">
                  <span className="prep-item-title">{h.description}</span>
                </div>
              )) : <div className="prep-empty">{t('noOpenHooks')}</div>}
            </div>
          </div>

          <div className="prep-section">
            <h3 className="prep-section-title">{t('prepNextScene')}</h3>
            {prepNextScene ? (
              <div className="prep-section-content">
                <div className="prep-session-meta">{t('actChapter', { act: prepNextScene.act, chapter: prepNextScene.chapter })}</div>
                <p className="prep-item-title">{prepNextScene.title}</p>
                {prepNextScene.description && <p className="prep-text">{prepNextScene.description}</p>}
                {prepNextScene.dm_notes && <p className="prep-text prep-text--private">{prepNextScene.dm_notes}</p>}
              </div>
            ) : (
              <div className="prep-empty">{t('noNextScene')}</div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
