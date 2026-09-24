import React, { useState, useEffect, useCallback } from 'react';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import { entwurfAusChangelog } from '../../shared/sessionRecap.js';
import { ladeUeberblick } from '../utils/ueberblick.js';
import { showToast } from '../hooks/useToast.js';
import { promptDialog } from './ConfirmDialog.jsx';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import PrepView from './PrepView.jsx';
import SessionsView from './SessionsView.jsx';
import NotesView from './NotesView.jsx';
import ChronikView from './ChronikView.jsx';
import HandoutsView from './HandoutsView.jsx';
import '../styles/log.css';
import '../styles/prep.css';
import { frageKi } from '../utils/kiAuftrag.js';

export default function LogTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('sessions');

  const [prepSession, setPrepSession] = useState(null);
  const [prepQuests, setPrepQuests] = useState([]);
  const [prepHooks, setPrepHooks] = useState([]);
  const [prepNextScene, setPrepNextScene] = useState(null);
  const [prepNotes, setPrepNotes] = useState([]);

  const [sessions, setSessions] = useState([]);

  const [notes, setNotes] = useState([]);
  const [folders, setFolders] = useState(['Allgemein']);
  const [activeFolder, setActiveFolder] = useState(null);
  const [noteSearch, setNoteSearch] = useState('');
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

  // Sitzungen ohne Auto-Save: sie werden bewusst per Knopf abgeschlossen.
  const sitzung = useEintragBearbeiten({
    domaene: 'sessions', liste: sessions, setListe: setSessions, aktiv: false,
    loeschDialog: { title: t('dialogDeleteSession'), message: t('dialogDeleteSessionMsg'), confirmLabel: t('delete') },
  });
  // Nach dem Speichern neu laden: Ordnerliste und Suchfilter hängen am Server.
  const notiz = useEintragBearbeiten({
    domaene: 'notes', liste: notes, setListe: setNotes, aktiv: activeSubTab === 'notes', nachSpeichern: loadNotes,
    loeschDialog: { title: t('dialogDeleteNote'), message: t('dialogDeleteNoteMsg'), confirmLabel: t('delete') },
  });

  // Handouts lädt HandoutsView selbst; hier nur Reiter wechseln und das
  // Ziel weiterreichen.
  const [handoutZiel, setHandoutZiel] = useState(null);
  const handoutGeoeffnet = useCallback(() => setHandoutZiel(null), []);
  useSprungziel(sprungziel, 'handouts', null, (ziel) => {
    setActiveSubTab('handouts');
    setHandoutZiel(ziel.id);
  }, onSprungzielErledigt);

  useSprungziel(sprungziel, 'sessions', sessions, (s) => {
    setActiveSubTab('sessions');
    sitzung.waehle(s.id);
  }, onSprungzielErledigt);
  useSprungziel(sprungziel, 'notes', notes, (n) => {
    setActiveSubTab('notes');
    notiz.waehle(n.id);
  }, onSprungzielErledigt);
  // Die Notizliste ist nach Ordner und Suchbegriff gefiltert — der Treffer
  // stünde womöglich gar nicht darin.
  const zielIstNotiz = sprungziel?.type === 'notes';
  useEffect(() => {
    if (!zielIstNotiz) return;
    // Filter zurücksetzen, bevor useSprungziel den Treffer in der Liste
    // sucht — ein einmaliger Folge-Render beim Sprung, gewollt.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveFolder(null);
    setNoteSearch('');
  }, [zielIstNotiz]);

  const loadPrepData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [u, notes] = await Promise.all([
        ladeUeberblick(ipc),
        ipc.invoke('notes:getAll', { folder: 'Vorbereitung' }).catch(() => []),
      ]);
      setPrepSession(u.letzteSitzung);
      setPrepQuests(u.aktiveQuests);
      setPrepHooks(u.offeneHooks);
      setPrepNextScene(u.naechsteSzene);
      setPrepNotes(notes || []);
    } catch { /* Laden fehlgeschlagen: bestehenden State beibehalten */ }
  }, [ipc]);

  // Die Lader setzen State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadSessions(); }, [loadSessions]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadNotes(); }, [loadNotes]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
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
      // ausProtokoll ist nur für die Meldung da — als Spalte gibt es das
      // nicht, das Speichern des Entwurfs scheiterte daran.
      const { ausProtokoll, ...entwurf } = entwurfAusChangelog(sessions, changelog);
      sitzung.neu(entwurf);
      showToast(
        ausProtokoll > 0
          ? t('sessionDraftFilled', { n: ausProtokoll })
          : t('sessionDraftEmpty'),
        ausProtokoll > 0 ? 'success' : 'info',
      );
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
    }
  }, [sessions, t, sitzung]);

    const handleNewSession = () => {
    const nextNumber = sessions.length > 0 ? Math.max(...sessions.map(s => s.session_number || 0)) + 1 : 1;
    sitzung.neu({
      session_number: nextNumber,
      date: new Date().toISOString().slice(0, 10),
      players_present: [],
      summary: '',
      decisions: '',
      cliffhanger: '',
      linked_scene_ids: [],
    });
  };

  const handleGenerateRecap = (style = 'Neutral') => {
    // Neueste zuerst geliefert: die letzten fünf, chronologisch. Vorher
    // slice(-5) — das waren die fünf ältesten.
    const allSessions = sessions.slice(0, 5).reverse();
    const prompt = `Erstelle eine "Was bisher geschah"-Zusammenfassung der letzten Sessions im Stil "${style}". Sessions:\n${allSessions.map(s => `Session ${s.session_number}: ${s.summary || 'keine Zusammenfassung'}`).join('\n')}`;
    // Über den Chat, nicht direkt an chat:sendMessage: vorher lief die
    // Anfrage am Chatfenster vorbei, die Antwort tauchte dort nie auf
    // (erst nach einem Neustart aus dem Verlauf), obwohl der Toast genau
    // das versprach.
    frageKi(prompt);
    showToast(t('recapStarted', { style }), 'info');
  };

    const handleNewNote = () => {
    notiz.neu({
      title: '',
      content: '',
      folder: activeFolder || 'Allgemein',
      tags: [],
    });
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
          <button type="button" className={`log-subtab ${activeSubTab === 'chronik' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('chronik')}>{t('chronikTitle')}</button>
          <button type="button" className={`log-subtab ${activeSubTab === 'handouts' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('handouts')}>{t('handoutLibTitle')}</button>
        </div>
      </header>

      {activeSubTab === 'sessions' ? (
        <SessionsView
          sessions={sessions}
          bearbeitung={sitzung}
          onNewSession={handleNewSession}
          onSessionFromLog={handleSessionAusProtokoll}
          onGenerateRecap={handleGenerateRecap}
        />
      ) : activeSubTab === 'notes' && (
        <NotesView
          notes={notes}
          folders={folders}
          activeFolder={activeFolder}
          setActiveFolder={setActiveFolder}
          noteSearch={noteSearch}
          setNoteSearch={setNoteSearch}
          bearbeitung={notiz}
          notePreview={notePreview}
          setNotePreview={setNotePreview}
          onNewNote={handleNewNote}
          onNewFolder={handleNewFolder}
        />
      )}

      {activeSubTab === 'chronik' && <ChronikView />}
      {activeSubTab === 'handouts' && <HandoutsView oeffneId={handoutZiel} onGeoeffnet={handoutGeoeffnet} />}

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
