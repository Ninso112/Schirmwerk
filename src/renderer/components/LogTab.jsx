import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { entwurfAusChangelog } from '../../shared/sessionRecap.js';
import { showToast } from '../hooks/useToast.js';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import { useAutoSave } from '../hooks/useAutoSave.js';
import PrepView from './PrepView.jsx';
import SessionsView from './SessionsView.jsx';
import NotesView from './NotesView.jsx';
import '../styles/log.css';
import '../styles/prep.css';

export default function LogTab() {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('sessions');

  const [prepSession, setPrepSession] = useState(null);
  const [prepQuests, setPrepQuests] = useState([]);
  const [prepHooks, setPrepHooks] = useState([]);
  const [prepNextScene, setPrepNextScene] = useState(null);
  const [prepNotes, setPrepNotes] = useState([]);

  const [sessions, setSessions] = useState([]);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [sessionEdit, setSessionEdit] = useState(null);
  const [savingSession, setSavingSession] = useState(false);
  const [generatingRecap, setGeneratingRecap] = useState(false);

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
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
  }, [ipc]);

  const loadNotes = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const filters = {};
      if (activeFolder) filters.folder = activeFolder;
      if (noteSearch.trim()) filters.search = noteSearch.trim();
      const n = await ipc.invoke('notes:getAll', filters).catch(() => []);
      setNotes(n || []);
      // Ordnerliste immer aus allen Notizen bilden, nicht aus der gefilterten Auswahl
      const allNotes = await ipc.invoke('notes:getAll', {}).catch(() => []);
      const uniqueFolders = [...new Set((allNotes || []).map(n => n.folder || 'Allgemein'))];
      setFolders(uniqueFolders.length > 0 ? uniqueFolders : ['Allgemein']);
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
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
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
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
  }, [selectedSessionId, sessions, selectedSession]);

  useEffect(() => {
    if (selectedNote) setNoteEdit({ ...selectedNote });
  }, [selectedNoteId, notes, selectedNote]);

  /**
   * Entwurf aus dem Änderungsprotokoll. Der Changelog weiss ohnehin, was
   * an diesem Abend passiert ist — das musste man bisher nach dem Spielen
   * aus dem Gedächtnis abtippen.
   */
  const handleSessionAusProtokoll = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    try {
      const changelog = await api.invoke('changelog:getAll').catch(() => []);
      const entwurf = entwurfAusChangelog(sessions, changelog);
      setSelectedSessionId(null);
      setSessionEdit(entwurf);
      showToast(
        entwurf.ausProtokoll > 0
          ? t('sessionDraftFilled', { n: entwurf.ausProtokoll })
          : t('sessionDraftEmpty'),
        entwurf.ausProtokoll > 0 ? 'success' : 'info',
      );
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [sessions, t]);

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
      title: t('dialogDeleteSession'),
      message: t('dialogDeleteSessionMsg'),
      confirmLabel: t('delete'),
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
      title: t('dialogDeleteNote'),
      message: t('dialogDeleteNoteMsg'),
      confirmLabel: t('delete'),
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
      title: t('noteNewFolder'),
      label: t('noteFolderName'),
      confirmLabel: t('create'),
    });
    if (!name?.trim()) return;
    setFolders(prev => [...new Set([...prev, name.trim()])]);
    setActiveFolder(name.trim());
  };

  return (
    <section className="tab-page log-tab">
      <header className="log-header">
        <h1 className="tab-page-title">{t('logTitle')}</h1>
        <div className="log-subtabs">
          <button type="button" className={`log-subtab ${activeSubTab === 'sessions' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('sessions')}>{t('tabSessions')}</button>
          <button type="button" className={`log-subtab ${activeSubTab === 'notes' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('notes')}>{t('tabNotes')}</button>
          <button type="button" className={`log-subtab ${activeSubTab === 'prep' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('prep')}>{t('tabPrep')}</button>
        </div>
      </header>

      {activeSubTab === 'sessions' ? (
        <SessionsView
          sessions={sessions}
          selectedSessionId={selectedSessionId}
          sessionEdit={sessionEdit}
          onSelectSession={setSelectedSessionId}
          onNewSession={handleNewSession}
          onSessionFromLog={handleSessionAusProtokoll}
          onSaveSession={handleSaveSession}
          onDeleteSession={handleDeleteSession}
          onGenerateRecap={handleGenerateRecap}
          generatingRecap={generatingRecap}
          savingSession={savingSession}
        />
      ) : (
        <NotesView
          notes={notes}
          folders={folders}
          activeFolder={activeFolder}
          setActiveFolder={setActiveFolder}
          noteSearch={noteSearch}
          setNoteSearch={setNoteSearch}
          noteEdit={noteEdit}
          setNoteEdit={setNoteEdit}
          notePreview={notePreview}
          setNotePreview={setNotePreview}
          selectedNoteId={selectedNoteId}
          setSelectedNoteId={setSelectedNoteId}
          onNewNote={handleNewNote}
          onSaveNote={handleSaveNote}
          onDeleteNote={handleDeleteNote}
          onNewFolder={handleNewFolder}
          savingNote={savingNote}
        />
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
