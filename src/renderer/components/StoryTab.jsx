import React, { useState, useEffect, useCallback } from 'react';
import { SCENE_STATUS, SCENE_STATUSES, QUEST_STATUSES } from '../../shared/constants.js';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import { useAutoSave } from '../hooks/useAutoSave.js';
import { useT } from '../hooks/useT.js';
import FactionsView from './FactionsView.jsx';
import QuestsView from './QuestsView.jsx';
import ScenesView from './ScenesView.jsx';
import '../styles/story.css';

const STATUS_ICONS = { [SCENE_STATUS.PLANNED]: '⏳', [SCENE_STATUS.ACTIVE]: '▶', [SCENE_STATUS.DONE]: '✅' };
const STATUSES = SCENE_STATUSES;

function SubtabButton({ id, active, setActive, i18nKey, t, count }) {
  return (
    <button
      type="button"
      className={`story-subtab ${active === id ? 'is-active' : ''}`}
      onClick={() => setActive(id)}
    >
      {count !== undefined ? t(i18nKey, { count }) : t(i18nKey)}
    </button>
  );
}

// Mappt einen Status auf eine bekannte CSS-Mod-Klasse. Unbekannte Status
// (z.B. Legacy-Daten) bekommen einen neutralen Default.
const STATUS_CLASS_MAP = {
  [SCENE_STATUS.PLANNED]: 'geplant',
  [SCENE_STATUS.ACTIVE]: 'aktiv',
  [SCENE_STATUS.DONE]: 'abgeschlossen',
  [SCENE_STATUS.SKIPPED]: 'übersprungen',
};
function statusClass(status) {
  return STATUS_CLASS_MAP[status] || 'geplant';
}
const QUEST_PRIORITIES = ['Niedrig', 'Normal', 'Kritisch'];
const ALIGNMENTS = ['Gut', 'Neutral', 'Böse', 'Unbekannt'];

export default function StoryTab() {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('szenen');

  // Scenes state
  const [scenes, setScenes] = useState([]);
  const [plotHooks, setPlotHooks] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedSceneId, setSelectedSceneId] = useState(null);
  const [view, setView] = useState('tree');
  const [editData, setEditData] = useState(null);
  const [saving, setSaving] = useState(false);

  // Quests state
  const [quests, setQuests] = useState([]);
  const [selectedQuestId, setSelectedQuestId] = useState(null);
  const [questEdit, setQuestEdit] = useState(null);
  const [savingQuest, setSavingQuest] = useState(false);

  // Factions state
  const [factions, setFactions] = useState([]);
  const [selectedFactionId, setSelectedFactionId] = useState(null);
  const [factionEdit, setFactionEdit] = useState(null);
  const [savingFaction, setSavingFaction] = useState(false);

  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [s, ph, n, l, q, f] = await Promise.all([
        ipc.invoke('story:getAll').catch(() => []),
        ipc.invoke('plotHooks:getAll').catch(() => []),
        ipc.invoke('npcs:getAll').catch(() => []),
        ipc.invoke('locations:getAll').catch(() => []),
        ipc.invoke('quests:getAll').catch(() => []),
        ipc.invoke('factions:getAll').catch(() => []),
      ]);
      setScenes(s || []);
      setPlotHooks(ph || []);
      setNpcs(n || []);
      setLocations(l || []);
      setQuests(q || []);
      setFactions(f || []);
    } catch (e) {
      console.error('StoryTab load error:', e);
    }
  }, [ipc]);

  // Optimistisches Update: State direkt anpassen statt Reload nach
  // einer Mutation. Spart 6 IPC-Roundtrips pro Klick.
  const updateSceneLocal = useCallback((id, patch) => {
    setScenes((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }, []);
  const updateQuestLocal = useCallback((id, patch) => {
    setQuests((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  }, []);
  const updateFactionLocal = useCallback((id, patch) => {
    setFactions((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }, []);
  const appendSceneLocal = useCallback((scene) => {
    setScenes((prev) => [...prev, scene]);
  }, []);
  const removeSceneLocal = useCallback((id) => {
    setScenes((prev) => prev.filter((s) => s.id !== id));
  }, []);
  const appendQuestLocal = useCallback((quest) => {
    setQuests((prev) => [...prev, quest]);
  }, []);
  const removeQuestLocal = useCallback((id) => {
    setQuests((prev) => prev.filter((q) => q.id !== id));
  }, []);
  const appendFactionLocal = useCallback((faction) => {
    setFactions((prev) => [...prev, faction]);
  }, []);
  const removeFactionLocal = useCallback((id) => {
    setFactions((prev) => prev.filter((f) => f.id !== id));
  }, []);

  useEffect(() => { loadData(); }, [loadData]);

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => loadData();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadData]);

  const selectedScene = scenes.find(s => s.id === selectedSceneId) || null;

  useEffect(() => {
    if (selectedScene) {
      setEditData({ ...selectedScene });
    } else if (selectedSceneId === null && editData?.id) {
      setEditData(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSceneId, scenes]);

  useEffect(() => {
    const q = quests.find(q => q.id === selectedQuestId);
    if (q) setQuestEdit({ ...q });
  }, [selectedQuestId, quests]);

  useEffect(() => {
    const f = factions.find(f => f.id === selectedFactionId);
    if (f) setFactionEdit({ ...f });
  }, [selectedFactionId, factions]);

  // Group scenes by act → chapter
  const tree = {};
  for (const scene of scenes) {
    const act = scene.act || 1;
    const chapter = scene.chapter || 1;
    if (!tree[act]) tree[act] = {};
    if (!tree[act][chapter]) tree[act][chapter] = [];
    tree[act][chapter].push(scene);
  }

  // Scene handlers
  const handleSaveScene = async () => {
    if (!editData || !ipc?.invoke) return;
    setSaving(true);
    try {
      if (editData.id) {
        await ipc.invoke('story:update', { id: editData.id, data: editData });
        updateSceneLocal(editData.id, editData);
      } else {
        const newId = await ipc.invoke('story:create', editData);
        appendSceneLocal({ ...editData, id: newId });
        setSelectedSceneId(newId);
      }
    } finally {
      setSaving(false);
    }
  };

  // Auto-Save für existierende Szenen
  useAutoSave(editData, async (value) => {
    if (!value || !value.id || !ipc?.invoke) return;
    setSaving(true);
    try {
      await ipc.invoke('story:update', { id: value.id, data: value });
    } finally {
      setSaving(false);
    }
  }, { delay: 1500, enabled: activeSubTab === 'szenen' });

  const handleNewScene = () => {
    setSelectedSceneId(null);
    setEditData({ title: '', description: '', act: 1, chapter: 1, sort_order: 0, status: 'Geplant', dm_notes: '', linked_npc_ids: [], linked_location_id: null });
  };

  const handleDeleteScene = async () => {
    if (!selectedSceneId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Szene löschen',
      message: 'Szene wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('story:delete', selectedSceneId);
    removeSceneLocal(selectedSceneId);
    setSelectedSceneId(null);
    setEditData(null);
  };

  const handleResolveHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:resolve', hookId);
    setPlotHooks((prev) => prev.map((h) => (h.id === hookId ? { ...h, resolved: 1 } : h)));
  };

  // Drag-and-Drop: Szene A vor Szene B verschieben, sort_order neu vergeben.
  const handleReorderScene = useCallback(async (fromId, toId) => {
    if (!ipc?.invoke || fromId === toId) return;
    const ordered = [...scenes].sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
    const fromIdx = ordered.findIndex((s) => s.id === fromId);
    const toIdx = ordered.findIndex((s) => s.id === toId);
    if (fromIdx < 0 || toIdx < 0) return;
    const [moved] = ordered.splice(fromIdx, 1);
    ordered.splice(toIdx, 0, moved);
    // Optimistisch: sort_order lokal setzen
    const updates = ordered.map((s, i) => ({ id: s.id, sort_order: i }));
    for (const u of updates) {
      const original = scenes.find((s) => s.id === u.id);
      if (original && original.sort_order !== u.sort_order) {
        updateSceneLocal(u.id, { sort_order: u.sort_order });
        // Persistieren
        await ipc.invoke('story:update', { id: u.id, data: { sort_order: u.sort_order } }).catch(() => {});
      }
    }
  }, [scenes, ipc, updateSceneLocal]);

  // DnD-Reihenfolge fuer Quests: aendert die Reihenfolge der Quests
  // (rein lokal, da quests keine sort_order-Spalte haben).
  const handleReorderQuest = useCallback((fromId, toId) => {
    if (fromId === toId) return;
    setQuests((prev) => {
      const fromIdx = prev.findIndex((q) => q.id === fromId);
      const toIdx = prev.findIndex((q) => q.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // DnD-Reihenfolge fuer Fraktionen: identische Logik wie Quests
  const handleReorderFaction = useCallback((fromId, toId) => {
    if (fromId === toId) return;
    setFactions((prev) => {
      const fromIdx = prev.findIndex((f) => f.id === fromId);
      const toIdx = prev.findIndex((f) => f.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  // DnD-Reihenfolge fuer Plot-Hooks: identische Logik
  const handleReorderHook = useCallback((fromId, toId) => {
    if (fromId === toId) return;
    setPlotHooks((prev) => {
      const fromIdx = prev.findIndex((h) => h.id === fromId);
      const toIdx = prev.findIndex((h) => h.id === toId);
      if (fromIdx < 0 || toIdx < 0) return prev;
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return next;
    });
  }, []);

  const handleNewHook = async () => {
    const desc = await promptDialog({
      title: 'Neuer Plot-Hook',
      label: 'Beschreibung',
      confirmLabel: 'Erstellen',
    });
    if (!desc?.trim()) return;
    const newId = await ipc.invoke('plotHooks:create', { description: desc.trim() });
    setPlotHooks((prev) => [...prev, { id: newId, description: desc.trim(), resolved: 0 }]);
  };

  const handleDeleteHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:delete', hookId);
    setPlotHooks((prev) => prev.filter((h) => h.id !== hookId));
  };

  const openHooks = plotHooks.filter(h => !h.resolved);
  const closedHooks = plotHooks.filter(h => h.resolved);
  const questCount = quests.filter(q => q.status === 'Aktiv').length;
  const factionCount = factions.length;

  const toggleNpc = (npcId) => {
    if (!editData) return;
    const ids = Array.isArray(editData.linked_npc_ids) ? editData.linked_npc_ids : [];
    const newIds = ids.includes(npcId) ? ids.filter(id => id !== npcId) : [...ids, npcId];
    setEditData(d => ({ ...d, linked_npc_ids: newIds }));
  };

  // Quest handlers
  const handleNewQuest = () => {
    setSelectedQuestId(null);
    setQuestEdit({ title: '', description: '', status: 'Aktiv', reward: '', priority: 'Normal' });
  };

  const handleSaveQuest = async () => {
    if (!questEdit || !ipc?.invoke) return;
    setSavingQuest(true);
    try {
      if (questEdit.id) {
        await ipc.invoke('quests:update', { id: questEdit.id, data: questEdit });
        updateQuestLocal(questEdit.id, questEdit);
      } else {
        const newId = await ipc.invoke('quests:create', questEdit);
        appendQuestLocal({ ...questEdit, id: newId });
        setSelectedQuestId(newId);
      }
    } finally {
      setSavingQuest(false);
    }
  };

  // Auto-Save für existierende Quests
  useAutoSave(questEdit, async (value) => {
    if (!value || !value.id || !ipc?.invoke) return;
    setSavingQuest(true);
    try {
      await ipc.invoke('quests:update', { id: value.id, data: value });
    } finally {
      setSavingQuest(false);
    }
  }, { delay: 1500, enabled: activeSubTab === 'quests' });

  const handleDeleteQuest = async () => {
    if (!selectedQuestId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Quest löschen',
      message: 'Quest wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('quests:delete', selectedQuestId);
    removeQuestLocal(selectedQuestId);
    setSelectedQuestId(null);
    setQuestEdit(null);
  };

  // Faction handlers
  const handleNewFaction = () => {
    setSelectedFactionId(null);
    setFactionEdit({ name: '', description: '', alignment: 'Unbekannt', goals: '', secrets: '', related_npc_ids: [] });
  };

  const handleSaveFaction = async () => {
    if (!factionEdit || !ipc?.invoke) return;
    setSavingFaction(true);
    try {
      if (factionEdit.id) {
        await ipc.invoke('factions:update', { id: factionEdit.id, data: factionEdit });
        updateFactionLocal(factionEdit.id, factionEdit);
      } else {
        const newId = await ipc.invoke('factions:create', factionEdit);
        appendFactionLocal({ ...factionEdit, id: newId });
        setSelectedFactionId(newId);
      }
    } finally {
      setSavingFaction(false);
    }
  };

  // Auto-Save für existierende Fraktionen
  useAutoSave(factionEdit, async (value) => {
    if (!value || !value.id || !ipc?.invoke) return;
    setSavingFaction(true);
    try {
      await ipc.invoke('factions:update', { id: value.id, data: value });
    } finally {
      setSavingFaction(false);
    }
  }, { delay: 1500, enabled: activeSubTab === 'fraktionen' });

  const handleDeleteFaction = async () => {
    if (!selectedFactionId || !ipc?.invoke) return;
    const ok = await confirmDialog({
      title: 'Fraktion löschen',
      message: 'Fraktion wirklich löschen?',
      confirmLabel: 'Löschen',
      danger: true,
    });
    if (!ok) return;
    await ipc.invoke('factions:delete', selectedFactionId);
    removeFactionLocal(selectedFactionId);
    setSelectedFactionId(null);
    setFactionEdit(null);
  };

  const toggleFactionNpc = (npcId) => {
    if (!factionEdit) return;
    const ids = Array.isArray(factionEdit.related_npc_ids) ? factionEdit.related_npc_ids : [];
    const newIds = ids.includes(npcId) ? ids.filter(id => id !== npcId) : [...ids, npcId];
    setFactionEdit(d => ({ ...d, related_npc_ids: newIds }));
  };

  const priorityOrder = { Kritisch: 0, Normal: 1, Niedrig: 2 };

  return (
    <section className="tab-page story-tab">
      <header className="story-header">
        <h1 className="tab-page-title">📖 {t('tabStory')}</h1>
        <div className="story-subtabs">
          <SubtabButton id="szenen" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subScenes" t={t} />
          <SubtabButton id="quests" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subQuestsBtn" t={t} count={questCount} />
          <SubtabButton id="fraktionen" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subFactionsBtn" t={t} count={factionCount} />
        </div>
      </header>

      {activeSubTab === 'szenen' && (
        <ScenesView
          scenes={scenes}
          npcs={npcs}
          locations={locations}
          plotHooks={plotHooks}
          openHooks={openHooks}
          closedHooks={closedHooks}
          tree={tree}
          view={view}
          setView={setView}
          editData={editData}
          setEditData={setEditData}
          selectedSceneId={selectedSceneId}
          setSelectedSceneId={setSelectedSceneId}
          saving={saving}
          onNewScene={handleNewScene}
          onSaveScene={handleSaveScene}
          onDeleteScene={handleDeleteScene}
          onNewHook={handleNewHook}
          onResolveHook={handleResolveHook}
          onDeleteHook={handleDeleteHook}
          onToggleNpc={toggleNpc}
          onReorderScene={handleReorderScene}
          onReorderHook={handleReorderHook}
        />
      )}


      {activeSubTab === 'quests' && (
        <QuestsView
          quests={quests}
          selectedQuestId={selectedQuestId}
          questEdit={questEdit}
          setQuestEdit={setQuestEdit}
          savingQuest={savingQuest}
          onSelectQuest={setSelectedQuestId}
          onNewQuest={handleNewQuest}
          onSaveQuest={handleSaveQuest}
          onDeleteQuest={handleDeleteQuest}
          onReorderQuest={handleReorderQuest}
        />
      )}

      {activeSubTab === 'fraktionen' && (
        <FactionsView
          factions={factions}
          npcs={npcs}
          selectedFactionId={selectedFactionId}
          factionEdit={factionEdit}
          setFactionEdit={setFactionEdit}
          savingFaction={savingFaction}
          onSelectFaction={setSelectedFactionId}
          onNewFaction={handleNewFaction}
          onSaveFaction={handleSaveFaction}
          onDeleteFaction={handleDeleteFaction}
          onToggleFactionNpc={toggleFactionNpc}
          onReorderFaction={handleReorderFaction}
        />
      )}
    </section>
  );
}
