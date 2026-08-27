import React, { useState, useEffect, useCallback } from 'react';
import SafeMarkdown from './SafeMarkdown.jsx';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import { useAutoSave } from '../hooks/useAutoSave.js';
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
  const [prepNoteEdit, setPrepNoteEdit] = useState(null);
  const [savingPrepNote, setSavingPrepNote] = useState(false);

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
        <div className="log-body">
          {/* Sessions sidebar */}
          <aside className="log-sidebar">
            <div className="log-sidebar-header">
              <span>Sessions ({sessions.length})</span>
              <button type="button" className="log-add-btn" onClick={handleNewSession}>+</button>
            </div>
            <div className="log-session-list">
              {[...sessions].sort((a, b) => (b.session_number || 0) - (a.session_number || 0)).map(session => (
                <button
                  key={session.id}
                  type="button"
                  className={`log-session-item ${session.id === selectedSessionId ? 'is-selected' : ''}`}
                  onClick={() => setSelectedSessionId(session.id)}
                >
                  <span className="log-session-number">#{session.session_number || '?'}</span>
                  <span className="log-session-date">{session.date || 'kein Datum'}</span>
                  {session.cliffhanger && <span className="log-session-cliff" title={session.cliffhanger}>🎭</span>}
                </button>
              ))}
              {sessions.length === 0 && <div className="log-empty">Noch keine Sessions.</div>}
            </div>

            <div className="log-recap-section">
              <div className="log-recap-title">Was bisher geschah…</div>
              <div className="log-recap-btns">
                <button type="button" className="log-recap-btn" onClick={() => handleGenerateRecap('Neutral')} disabled={generatingRecap || sessions.length === 0}>Neutral</button>
                <button type="button" className="log-recap-btn" onClick={() => handleGenerateRecap('Episch')} disabled={generatingRecap || sessions.length === 0}>Episch</button>
                <button type="button" className="log-recap-btn" onClick={() => handleGenerateRecap('NPC-Perspektive')} disabled={generatingRecap || sessions.length === 0}>NPC</button>
              </div>
              {generatingRecap && <div className="log-generating">KI generiert…</div>}
            </div>
          </aside>

          {/* Session detail */}
          <main className="log-main">
            {sessionEdit ? (
              <div className="log-editor">
                <div className="log-editor-header">
                  <h2 className="log-section-title">{sessionEdit.id ? `Session #${sessionEdit.session_number}` : 'Neue Session'}</h2>
                  <div className="log-editor-actions">
                    {sessionEdit.id && <button type="button" className="log-btn log-btn--danger" onClick={handleDeleteSession}>Löschen</button>}
                    <button type="button" className="log-btn log-btn--primary" onClick={handleSaveSession} disabled={savingSession}>
                      {savingSession ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>

                <div className="log-editor-form">
                  <div className="log-field-row">
                    <div className="log-field">
                      <label className="log-label">Session #</label>
                      <input className="log-input log-input--small" type="number" min={1} value={sessionEdit.session_number || ''} onChange={e => setSessionEdit(d => ({ ...d, session_number: Number(e.target.value) }))} />
                    </div>
                    <div className="log-field">
                      <label className="log-label">Datum</label>
                      <input className="log-input" type="date" value={sessionEdit.date || ''} onChange={e => setSessionEdit(d => ({ ...d, date: e.target.value }))} />
                    </div>
                  </div>

                  <div className="log-field">
                    <label className="log-label">Anwesende Spieler (kommagetrennt)</label>
                    <input
                      className="log-input"
                      value={Array.isArray(sessionEdit.players_present) ? sessionEdit.players_present.join(', ') : ''}
                      onChange={e => setSessionEdit(d => ({ ...d, players_present: e.target.value.split(',').map(s => s.trim()).filter(Boolean) }))}
                      placeholder="Anna, Bob, Carol…"
                    />
                  </div>

                  <div className="log-field">
                    <label className="log-label">Zusammenfassung</label>
                    <textarea className="log-textarea" rows={5} value={sessionEdit.summary || ''} onChange={e => setSessionEdit(d => ({ ...d, summary: e.target.value }))} placeholder="Was ist passiert?" />
                  </div>

                  <div className="log-field">
                    <label className="log-label">Wichtige Entscheidungen</label>
                    <textarea className="log-textarea" rows={3} value={sessionEdit.decisions || ''} onChange={e => setSessionEdit(d => ({ ...d, decisions: e.target.value }))} placeholder="Welche Entscheidungen haben die Spieler getroffen?" />
                  </div>

                  <div className="log-field">
                    <label className="log-label">Cliffhanger</label>
                    <textarea className="log-textarea" rows={2} value={sessionEdit.cliffhanger || ''} onChange={e => setSessionEdit(d => ({ ...d, cliffhanger: e.target.value }))} placeholder="Womit endet die Session?" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="log-placeholder">
                <div className="log-placeholder-icon">📋</div>
                <p>Wähle eine Session aus oder erstelle eine neue.</p>
              </div>
            )}
          </main>
        </div>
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
        <div className="log-body prep-panel">
          <aside className="log-sidebar">
            <div className="log-sidebar-header">
              <span>Checkliste ({prepNotes.length})</span>
              <button type="button" className="log-add-btn" onClick={() => setPrepNoteEdit({ title: '', content: '', folder: 'Vorbereitung', tags: [] })}>+</button>
            </div>
            <div className="log-note-list">
              {prepNotes.map(note => (
                <button
                  key={note.id}
                  type="button"
                  className={`log-note-item ${prepNoteEdit?.id === note.id ? 'is-selected' : ''}`}
                  onClick={() => setPrepNoteEdit({ ...note })}
                >
                  <span className="log-note-title">{note.title || '(unbenannt)'}</span>
                </button>
              ))}
              {prepNotes.length === 0 && <div className="log-empty">Keine Einträge.</div>}
            </div>
            {prepNoteEdit && (
              <div className="prep-note-editor">
                <input
                  className="log-input"
                  placeholder="Titel…"
                  value={prepNoteEdit.title || ''}
                  onChange={e => setPrepNoteEdit(d => ({ ...d, title: e.target.value }))}
                />
                <textarea
                  className="log-textarea"
                  rows={4}
                  placeholder="Inhalt…"
                  value={prepNoteEdit.content || ''}
                  onChange={e => setPrepNoteEdit(d => ({ ...d, content: e.target.value }))}
                />
                <div className="prep-note-actions">
                  {prepNoteEdit.id && (
                    <button type="button" className="log-btn log-btn--danger" onClick={async () => {
                      await ipc.invoke('notes:delete', prepNoteEdit.id);
                      setPrepNoteEdit(null);
                      loadPrepData();
                    }}>Löschen</button>
                  )}
                  <button type="button" className="log-btn" onClick={() => setPrepNoteEdit(null)}>Abbrechen</button>
                  <button type="button" className="log-btn log-btn--primary" disabled={savingPrepNote} onClick={async () => {
                    setSavingPrepNote(true);
                    try {
                      if (prepNoteEdit.id) {
                        await ipc.invoke('notes:update', { id: prepNoteEdit.id, data: prepNoteEdit });
                      } else {
                        await ipc.invoke('notes:create', prepNoteEdit);
                      }
                      setPrepNoteEdit(null);
                      loadPrepData();
                    } finally { setSavingPrepNote(false); }
                  }}>{savingPrepNote ? 'Speichere…' : 'Speichern'}</button>
                </div>
              </div>
            )}
          </aside>

          <main className="log-main">
            <div className="prep-sections">
              <div className="prep-section">
                <h3 className="prep-section-title">📋 Letzter Cliffhanger</h3>
                {prepSession ? (
                  <div className="prep-section-content">
                    <div className="prep-session-meta">Session #{prepSession.session_number} · {prepSession.date || '?'}</div>
                    <p className="prep-text">{prepSession.cliffhanger || <em>Kein Cliffhanger eingetragen.</em>}</p>
                  </div>
                ) : (
                  <div className="prep-empty">Noch keine Sessions vorhanden.</div>
                )}
              </div>

              <div className="prep-section">
                <h3 className="prep-section-title">🗡️ Aktive Quests ({prepQuests.length})</h3>
                <div className="prep-section-content">
                  {prepQuests.length > 0 ? prepQuests.map(q => (
                    <div key={q.id} className="prep-item">
                      <span className={`quest-priority-badge quest-priority-badge--${(q.priority || 'Normal').toLowerCase()}`}>{q.priority}</span>
                      <span className="prep-item-title">{q.title}</span>
                    </div>
                  )) : <div className="prep-empty">Keine aktiven Quests.</div>}
                </div>
              </div>

              <div className="prep-section">
                <h3 className="prep-section-title">🎭 Offene Plot-Hooks ({prepHooks.length})</h3>
                <div className="prep-section-content">
                  {prepHooks.length > 0 ? prepHooks.map(h => (
                    <div key={h.id} className="prep-item">
                      <span className="prep-item-title">{h.description}</span>
                    </div>
                  )) : <div className="prep-empty">Keine offenen Plot-Hooks.</div>}
                </div>
              </div>

              <div className="prep-section">
                <h3 className="prep-section-title">▶ Nächste Szene</h3>
                {prepNextScene ? (
                  <div className="prep-section-content">
                    <div className="prep-session-meta">Akt {prepNextScene.act} · Kapitel {prepNextScene.chapter}</div>
                    <p className="prep-item-title">{prepNextScene.title}</p>
                    {prepNextScene.description && <p className="prep-text">{prepNextScene.description}</p>}
                    {prepNextScene.dm_notes && <p className="prep-text prep-text--private">🔒 {prepNextScene.dm_notes}</p>}
                  </div>
                ) : (
                  <div className="prep-empty">Keine geplante Szene vorhanden.</div>
                )}
              </div>
            </div>
          </main>
        </div>
      )}
    </section>
  );
}
