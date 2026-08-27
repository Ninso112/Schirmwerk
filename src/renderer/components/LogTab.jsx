import React, { useState, useEffect, useCallback } from 'react';
import SafeMarkdown from './SafeMarkdown.jsx';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import { useAutoSave } from '../hooks/useAutoSave.js';
import PrepView from './PrepView.jsx';
import SessionsView from './SessionsView.jsx';
import '../styles/log.css';
import '../styles/prep.css';

export default function LogTab() {
  const [activeSubTab, setActiveSubTab] = useState('sessions');

  // Prep state
  const [prepSession, setPrepSession] = useState(null);
  const [prepQuests, setPrepQuests] = useState([]);
  const [prepHooks, setPrepHooks] = useState([]);
  const [prepNextScene, setPrepNextScene] = useState(null);
  const [prepNotes, setPrepNotes] = useState([]);

  // Sessions state
  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [sessionEdit, setSessionEdit] = useState(null);
  const [savingSession, setSavingSession] = useState(false);
  const [generatingRecap, setGeneratingRecap] = useState(false);

  // Notes state
  const [notes, setNotes] = useState([]);
  const [folders, setFolders] = useState(['Allgemein']);
  const [activeFolder, setActiveFolder] = useState(null);
  const [selectedNoteId, setSelectedNoteId] = useState(null);
  const [noteEdit, setNoteEdit] = useState(null);
  const [noteSearch, setNoteSearch] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [notePreview, setNotePreview] = useState(false);

  const ipc = window?.electron?.ipc;

  const loadSessions = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const s = await ipc.invoke('sessions:getAll').catch(() => []);
      setSessions(s || []);
    } catch {}
  }, [ipc]);

  const loadNotes = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const filters = {};
      if (activeFolder) filters.folder = activeFolder;
      if (noteSearch.trim()) filters.search = noteSearch.trim();
      const n = await ipc.invoke('notes:getAll', filters).catch(() => []);
      setNotes(n || []);
      // Extract unique folders
      const allNotes = await ipc.invoke('notes:getAll', {}).catch(() => []);
      const uniqueFolders = [...new Set((allNotes || []).map(n => n.folder || 'Allgemein'))];
      setFolders(uniqueFolders.length > 0 ? uniqueFolders : ['Allgemein']);
    } catch {}
  }, [ipc, activeFolder, noteSearch]);

  const loadPrepData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [sessions, quests, hooks, scenes, notes] = await Promise.all([
        ipc.invoke('sessions:getAll').catch(() => []),
        ipc.invoke('quests:getAll', { status: 'Aktiv' }).catch(() => []),
        ipc.invoke('plotHooks:getAll', { resolved: false }).catch(() => []),
        ipc.invoke('story:getAll').catch(() => []),
        ipc.invoke('notes:getAll', { folder: 'Vorbereitung' }).catch(() => []),
      ]);
      const sortedSessions = (sessions || []).sort((a, b) => (b.session_number || 0) - (a.session_number || 0));
      setPrepSession(sortedSessions[0] || null);
      setPrepQuests(quests || []);
      setPrepHooks((hooks || []).filter(h => !h.resolved));
      const nextScene = (scenes || []).find(s => s.status === 'Geplant' || s.status === 'Aktiv') || null;
      setPrepNextScene(nextScene);
      setPrepNotes(notes || []);
    } catch {}
  }, [ipc]);

  useEffect(() => { loadSessions(); }, [loadSessions]);
  useEffect(() => { loadNotes(); }, [loadNotes]);
  useEffect(() => { if (activeSubTab === 'prep') loadPrepData(); }, [activeSubTab, loadPrepData]);

  // Auf Undo-Event reagieren: Daten neu laden, statt Page-Reload
  useEffect(() => {
    const handler = () => {
      loadSessions();
      loadNotes();
      if (activeSubTab === 'prep') loadPrepData();
    };
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadSessions, loadNotes, loadPrepData, activeSubTab]);

  const selectedSession = sessions.find(s => s.id === selectedSessionId) || null;
  const selectedNote = notes.find(n => n.id === selectedNoteId) || null;

  useEffect(() => {
    if (selectedSession) setSessionEdit({ ...selectedSession });
  }, [selectedSessionId, sessions]);

  useEffect(() => {
    if (selectedNote) setNoteEdit({ ...selectedNote });
  }, [selectedNoteId, notes]);

  // Sessions handlers
  const handleNewSession = () => {
    const nextNumber = sessions.length > 0 ? Math.max(...sessions.map(s => s.session_number || 0)) + 1 : 1;
    setSelectedSessionId(null);
    setSessionEdit({
      session_number: nextNumber,
      date: new Date().toISOString().slice(0, 10),
      players_present: [],
      summary: '',
      decisions: '',
      cliffhanger: '',
      linked_scene_ids: [],
    });
  };

  const handleSaveSession = async () => {
    if (!sessionEdit || !ipc?.invoke) return;
    setSavingSession(true);
    try {
      if (sessionEdit.id) {
        await ipc.invoke('sessions:update', { id: sessionEdit.id, data: sessionEdit });
      } else {
        const newId = await ipc.invoke('sessions:create', sessionEdit);
        setSelectedSessionId(newId);
      }
      await loadSessions();
    } finally {
      setSavingSession(false);
    }
  };

  const handleDeleteSession = async () => {
    if (!selectedSessionId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Session löschen',
      message: 'Session wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('sessions:delete', selectedSessionId);
    setSelectedSessionId(null);
    setSessionEdit(null);
    await loadSessions();
  };

  const handleGenerateRecap = async (style = 'Neutral') => {
    if (!ipc?.invoke) return;
    setGeneratingRecap(true);
    try {
      const allSessions = sessions.slice(-5);
      const prompt = `Erstelle eine "Was bisher geschah"-Zusammenfassung der letzten Sessions im Stil "${style}". Sessions:\n${allSessions.map(s => `Session ${s.session_number}: ${s.summary || 'keine Zusammenfassung'}`).join('\n')}`;
      const requestId = `recap-${Date.now()}-${Math.random().toString(16).slice(2)}`;
      await ipc.invoke('chat:sendMessage', { requestId, messages: [{ role: 'user', content: prompt }] });
      // User informieren, dass die Antwort im Chat-Panel erscheint
      window.dispatchEvent(new CustomEvent('sw:toast', {
        detail: { id: Date.now(), type: 'info', message: `Recap (${style}) wird im Chat generiert…` },
      }));
    } finally {
      setGeneratingRecap(false);
    }
  };

  // Notes handlers
  const handleNewNote = () => {
    setSelectedNoteId(null);
    setNoteEdit({
      title: '',
      content: '',
      folder: activeFolder || 'Allgemein',
      tags: [],
    });
  };

  const handleSaveNote = async () => {
    if (!noteEdit || !ipc?.invoke) return;
    setSavingNote(true);
    try {
      if (noteEdit.id) {
        await ipc.invoke('notes:update', { id: noteEdit.id, data: noteEdit });
      } else {
        const newId = await ipc.invoke('notes:create', noteEdit);
        setSelectedNoteId(newId);
      }
      await loadNotes();
    } finally {
      setSavingNote(false);
    }
  };

  // Auto-Save für Notizen, die bereits eine ID haben
  useAutoSave(noteEdit, async (value) => {
    if (!value || !value.id || !ipc?.invoke) return;
    setSavingNote(true);
    try {
      await ipc.invoke('notes:update', { id: value.id, data: value });
    } finally {
      setSavingNote(false);
    }
  }, { delay: 1500 });

  const handleDeleteNote = async () => {
    if (!selectedNoteId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Notiz löschen',
      message: 'Notiz wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('notes:delete', selectedNoteId);
    setSelectedNoteId(null);
    setNoteEdit(null);
    await loadNotes();
  };

  const handleNewFolder = async () => {
    const name = await promptDialog({
      title: 'Neuer Ordner',
      label: 'Ordnername',
      confirmLabel: 'Erstellen',
    });
    if (!name?.trim()) return;
    setFolders(prev => [...new Set([...prev, name.trim()])]);
    setActiveFolder(name.trim());
  };

  return (
    <section className="tab-page log-tab">
      <header className="log-header">
        <h1 className="tab-page-title">📝 Log & Notizen</h1>
        <div className="log-subtabs">
          <button type="button" className={`log-subtab ${activeSubTab === 'sessions' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('sessions')}>Sessions</button>
          <button type="button" className={`log-subtab ${activeSubTab === 'notes' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('notes')}>Notizen</button>
          <button type="button" className={`log-subtab ${activeSubTab === 'prep' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('prep')}>Vorbereitung</button>
        </div>
      </header>

      {activeSubTab === 'sessions' ? (
        <SessionsView
          sessions={sessions}
          selectedSessionId={selectedSessionId}
          sessionEdit={sessionEdit}
          onSelectSession={setSelectedSessionId}
          onNewSession={handleNewSession}
          onSaveSession={handleSaveSession}
          onDeleteSession={handleDeleteSession}
          onGenerateRecap={handleGenerateRecap}
          generatingRecap={generatingRecap}
          savingSession={savingSession}
        />
      ) : (
        <div className="log-body">
          {/* Notes sidebar */}
          <aside className="log-sidebar">
            <div className="log-sidebar-header">
              <span>Ordner</span>
              <button type="button" className="log-add-btn" onClick={handleNewFolder}>+</button>
            </div>
            <div className="log-folder-list">
              <button type="button" className={`log-folder-item ${activeFolder === null ? 'is-active' : ''}`} onClick={() => setActiveFolder(null)}>
                📁 Alle Notizen
              </button>
              {folders.map(folder => (
                <button key={folder} type="button" className={`log-folder-item ${activeFolder === folder ? 'is-active' : ''}`} onClick={() => setActiveFolder(folder)}>
                  📁 {folder}
                </button>
              ))}
            </div>

            <div className="log-notes-section">
              <div className="log-sidebar-header">
                <span>Notizen</span>
                <button type="button" className="log-add-btn" onClick={handleNewNote}>+</button>
              </div>
              <div className="log-search-row">
                <input className="log-search" placeholder="Suchen…" value={noteSearch} onChange={e => setNoteSearch(e.target.value)} />
              </div>
              <div className="log-note-list">
                {notes.map(note => (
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
                {notes.length === 0 && <div className="log-empty">Keine Notizen.</div>}
              </div>
            </div>
          </aside>

          {/* Note editor */}
          <main className="log-main">
            {noteEdit ? (
              <div className="log-editor">
                <div className="log-editor-header">
                  <h2 className="log-section-title">{noteEdit.id ? 'Notiz bearbeiten' : 'Neue Notiz'}</h2>
                  {noteEdit.id && (
                    <span className="log-autosave-status" aria-live="polite">
                      {savingNote ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                    </span>
                  )}
                  <div className="log-editor-actions">
                    <button type="button" className={`log-btn ${notePreview ? 'log-btn--active' : ''}`} onClick={() => setNotePreview(p => !p)}>
                      {notePreview ? 'Bearbeiten' : 'Vorschau'}
                    </button>
                    {noteEdit.id && <button type="button" className="log-btn log-btn--danger" onClick={handleDeleteNote}>Löschen</button>}
                    <button type="button" className="log-btn log-btn--primary" onClick={handleSaveNote} disabled={savingNote}>
                      {savingNote ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>

                <div className="log-editor-form">
                  <div className="log-field-row">
                    <div className="log-field" style={{ flex: 2 }}>
                      <label className="log-label">Titel</label>
                      <input className="log-input" value={noteEdit.title || ''} onChange={e => setNoteEdit(d => ({ ...d, title: e.target.value }))} placeholder="Notizname…" />
                    </div>
                    <div className="log-field">
                      <label className="log-label">Ordner</label>
                      <input className="log-input" list="note-folders" value={noteEdit.folder || 'Allgemein'} onChange={e => setNoteEdit(d => ({ ...d, folder: e.target.value }))} />
                      <datalist id="note-folders">
                        {folders.map(f => <option key={f} value={f} />)}
                      </datalist>
                    </div>
                  </div>

                  {notePreview ? (
                    <div className="log-preview">
                      <SafeMarkdown>{noteEdit.content || '*Kein Inhalt*'}</SafeMarkdown>
                    </div>
                  ) : (
                    <div className="log-field">
                      <label className="log-label">Inhalt (Markdown)</label>
                      <textarea
                        className="log-textarea log-textarea--tall"
                        value={noteEdit.content || ''}
                        onChange={e => setNoteEdit(d => ({ ...d, content: e.target.value }))}
                        placeholder="# Titel&#10;&#10;Notizinhalt…"
                      />
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="log-placeholder">
                <div className="log-placeholder-icon">📝</div>
                <p>Wähle eine Notiz aus oder erstelle eine neue.</p>
              </div>
            )}
          </main>
        </div>
      )}

      {activeSubTab === 'prep' && (
        <PrepView
          prepData={{
            prepSession, prepQuests, prepHooks, prepNextScene, prepNotes,
          }}
          ipc={ipc}
          onReload={loadPrepData}
        />
      )}
    </section>
  );
}
