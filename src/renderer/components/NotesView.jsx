// Notes-Sub-View in LogTab.
// Liste nach Ordnern + Suche, vollständiger Notiz-Editor mit
// Markdown-Vorschau und Auto-Save-Status.

import React, { useState, useCallback, useEffect } from 'react';
import SafeMarkdown from './SafeMarkdown.jsx';
import { useT } from '../hooks/useT.js';
import { zeigeSpielern } from '../utils/handout.js';

export default function NotesView({
  notes,
  folders,
  activeFolder,
  setActiveFolder,
  noteSearch,
  setNoteSearch,
  noteEdit,
  setNoteEdit,
  notePreview,
  setNotePreview,
  selectedNoteId,
  setSelectedNoteId,
  onNewNote,
  onSaveNote,
  onDeleteNote,
  onNewFolder,
  savingNote,
}) {
  const t = useT();
  // Lokaler Edit-State, der bei jedem noteEdit-Reset synchronisiert wird
  const [local, setLocal] = useState(noteEdit);
  useEffect(() => {
    setLocal(noteEdit);
  }, [noteEdit]);

  const update = useCallback((patch) => {
    setLocal((d) => ({ ...(d || {}), ...patch }));
    setNoteEdit((d) => ({ ...(d || {}), ...patch }));
  }, [setNoteEdit]);

  const handleSave = useCallback(() => {
    if (local) onSaveNote(local);
  }, [local, onSaveNote]);

  return (
    <div className="log-body">
      <aside className="log-sidebar">
        <div className="log-sidebar-header">
          <span>{t('folders')}</span>
          <button type="button" className="log-add-btn" onClick={onNewFolder}>+</button>
        </div>
        <div className="log-folder-list">
          <button type="button" className={`log-folder-item ${activeFolder === null ? 'is-active' : ''}`} onClick={() => setActiveFolder(null)}>
            {t('allNotes')}
          </button>
          {folders.map((folder) => (
            <button key={folder} type="button" className={`log-folder-item ${activeFolder === folder ? 'is-active' : ''}`} onClick={() => setActiveFolder(folder)}>
              {folder}
            </button>
          ))}
        </div>

        <div className="log-notes-section">
          <div className="log-sidebar-header">
            <span>{t('tabNotes')}</span>
            <button type="button" className="log-add-btn" onClick={onNewNote}>+</button>
          </div>
          <div className="log-search-row">
            <input className="log-search" placeholder={t('notesSearchPlaceholder')} value={noteSearch} onChange={(e) => setNoteSearch(e.target.value)} />
          </div>
          <div className="log-note-list">
            {notes.map((note) => (
              <button
                key={note.id}
                type="button"
                className={`log-note-item ${note.id === selectedNoteId ? 'is-selected' : ''}`}
                onClick={() => setSelectedNoteId(note.id)}
              >
                <span className="log-note-title">{note.title || '(unbenannt)'}</span>
                <span className="log-note-folder">{note.folder}</span>
              </button>
            ))}
            {notes.length === 0 && <div className="log-empty">{t('noNotes')}</div>}
          </div>
        </div>
      </aside>

      <main className="log-main">
        {local ? (
          <div className="log-editor">
            <div className="log-editor-header">
              <h2 className="log-section-title">{local.id ? 'Notiz bearbeiten' : 'Neue Notiz'}</h2>
              {local.id && (
                <span className="log-autosave-status" aria-live="polite">
                  {savingNote ? 'Speichere…' : 'Auto-Save aktiv'}
                </span>
              )}
              <div className="log-editor-actions">
                {local.id && (
                  <button
                    type="button"
                    className="log-btn"
                    onClick={() => zeigeSpielern({ title: local.title, text: local.content }, t)}
                    title={t('handoutShowTitle')}
                  >
                    {t('handoutShow')}
                  </button>
                )}
                <button type="button" className={`log-btn ${notePreview ? 'log-btn--active' : ''}`} onClick={() => setNotePreview((p) => !p)}>
                  {notePreview ? 'Bearbeiten' : 'Vorschau'}
                </button>
                {local.id && <button type="button" className="log-btn log-btn--danger" onClick={onDeleteNote}>{t('delete')}</button>}
                <button type="button" className="log-btn log-btn--primary" onClick={handleSave} disabled={savingNote}>
                  {savingNote ? t('saving') : t('save')}
                </button>
              </div>
            </div>

            <div className="log-editor-form">
              <div className="log-field-row">
                <div className="log-field" style={{ flex: 2 }}>
                  <label className="log-label">{t('noteTitle')}</label>
                  <input className="log-input" value={local.title || ''} onChange={(e) => update({ title: e.target.value })} placeholder={t('noteNamePlaceholder')} />
                </div>
                <div className="log-field">
                  <label className="log-label">{t('folders')}</label>
                  <input className="log-input" list="note-folders" value={local.folder || 'Allgemein'} onChange={(e) => update({ folder: e.target.value })} />
                  <datalist id="note-folders">
                    {folders.map((f) => <option key={f} value={f} />)}
                  </datalist>
                </div>
              </div>

              {notePreview ? (
                <div className="log-preview">
                  <SafeMarkdown>{local.content || '*Kein Inhalt*'}</SafeMarkdown>
                </div>
              ) : (
                <div className="log-field">
                  <label className="log-label">{t('noteContent')}</label>
                  <textarea
                    className="log-textarea log-textarea--tall"
                    value={local.content || ''}
                    onChange={(e) => update({ content: e.target.value })}
                    placeholder={t('noteBodyPlaceholder')}
                  />
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="log-placeholder">
            <p>{t('pickNote')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
