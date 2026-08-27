import React, { useState, useEffect, useCallback } from 'react';
import { SCENE_STATUS, SCENE_STATUSES, QUEST_STATUSES } from '../../shared/constants.js';
import { confirmDialog, promptDialog } from './ConfirmDialog.jsx';
import { useAutoSave } from '../hooks/useAutoSave.js';
import '../styles/story.css';

const STATUS_ICONS = { [SCENE_STATUS.PLANNED]: '⏳', [SCENE_STATUS.ACTIVE]: '▶', [SCENE_STATUS.DONE]: '✅' };
const STATUSES = SCENE_STATUSES;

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
        <h1 className="tab-page-title">📖 Story</h1>
        <div className="story-subtabs">
          <button type="button" className={`story-subtab ${activeSubTab === 'szenen' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('szenen')}>Szenen</button>
          <button type="button" className={`story-subtab ${activeSubTab === 'quests' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('quests')}>Quests ({quests.filter(q => q.status === 'Aktiv').length})</button>
          <button type="button" className={`story-subtab ${activeSubTab === 'fraktionen' ? 'is-active' : ''}`} onClick={() => setActiveSubTab('fraktionen')}>Fraktionen ({factions.length})</button>
        </div>
        {activeSubTab === 'szenen' && (
          <div className="story-view-toggle">
            <button type="button" className={`story-view-btn ${view === 'tree' ? 'is-active' : ''}`} onClick={() => setView('tree')}>Baum</button>
            <button type="button" className={`story-view-btn ${view === 'timeline' ? 'is-active' : ''}`} onClick={() => setView('timeline')}>Timeline</button>
          </div>
        )}
      </header>

      {activeSubTab === 'szenen' && (
        <div className="story-body">
          {/* Sidebar */}
          <aside className="story-sidebar">
            <div className="story-sidebar-section">
              <div className="story-sidebar-header">
                <span>Szenen ({scenes.length})</span>
                <button type="button" className="story-add-btn" onClick={handleNewScene} title="Neue Szene">+</button>
              </div>
              <div className="story-tree">
                {Object.keys(tree).sort((a, b) => Number(a) - Number(b)).map(act => (
                  <div key={act} className="story-act">
                    <div className="story-act-header">Akt {act}</div>
                    {Object.keys(tree[act]).sort((a, b) => Number(a) - Number(b)).map(chapter => (
                      <div key={chapter} className="story-chapter">
                        <div className="story-chapter-header">Kapitel {chapter}</div>
                        {tree[act][chapter].map(scene => (
                          <button
                            key={scene.id}
                            type="button"
                            className={`story-scene-item ${scene.id === selectedSceneId ? 'is-selected' : ''}`}
                            onClick={() => { setSelectedSceneId(scene.id); setView('tree'); }}
                          >
                            <span className="story-scene-status-icon">{STATUS_ICONS[scene.status] || '⏳'}</span>
                            <span className="story-scene-title">{scene.title}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                ))}
                {scenes.length === 0 && (
                  <div className="story-empty">Noch keine Szenen. Klicke + zum Erstellen.</div>
                )}
              </div>
            </div>

            <div className="story-sidebar-section">
              <div className="story-sidebar-header">
                <span>Plot-Hooks ({openHooks.length})</span>
                <button type="button" className="story-add-btn" onClick={handleNewHook} title="Neuer Plot-Hook">+</button>
              </div>
              <div className="story-hooks">
                {openHooks.map(hook => (
                  <div key={hook.id} className="story-hook-item">
                    <span className="story-hook-desc">{hook.description}</span>
                    <div className="story-hook-actions">
                      <button type="button" className="story-hook-btn" onClick={() => handleResolveHook(hook.id)} title="Aufgelöst markieren">✓</button>
                      <button type="button" className="story-hook-btn story-hook-btn--danger" onClick={() => handleDeleteHook(hook.id)} title="Löschen">✕</button>
                    </div>
                  </div>
                ))}
                {closedHooks.length > 0 && (
                  <details className="story-hooks-resolved">
                    <summary>{closedHooks.length} aufgelöst</summary>
                    {closedHooks.map(hook => (
                      <div key={hook.id} className="story-hook-item is-resolved">
                        <span className="story-hook-desc">✓ {hook.description}</span>
                        <button type="button" className="story-hook-btn story-hook-btn--danger" onClick={() => handleDeleteHook(hook.id)}>✕</button>
                      </div>
                    ))}
                  </details>
                )}
                {plotHooks.length === 0 && <div className="story-empty">Keine Plot-Hooks.</div>}
              </div>
            </div>
          </aside>

          {/* Main content */}
          <main className="story-main">
            {view === 'timeline' ? (
              <div className="story-timeline">
                <h2 className="story-section-title">Timeline</h2>
                {scenes.length === 0 ? (
                  <div className="story-empty">Noch keine Szenen.</div>
                ) : (
                  <div className="story-timeline-list">
                    {scenes.map(scene => (
                      <div
                        key={scene.id}
                        className={`story-timeline-item story-timeline-item--${statusClass(scene.status)}`}
                        onClick={() => { setSelectedSceneId(scene.id); setView('tree'); }}
                        role="button"
                        tabIndex={0}
                        draggable
                        onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(scene.id)); e.dataTransfer.effectAllowed = 'move'; }}
                        onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                        onDrop={async (e) => {
                          e.preventDefault();
                          const fromId = Number(e.dataTransfer.getData('text/plain'));
                          if (!Number.isInteger(fromId) || fromId === scene.id) return;
                          // Nur innerhalb derselben Akt/Kapitel-Gruppe sortieren
                          if (scenes.find(s => s.id === fromId)?.act !== scene.act) return;
                          await handleReorderScene(fromId, scene.id);
                        }}
                        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedSceneId(scene.id); } }}
                      >
                        <div className="story-timeline-dot" />
                        <div className="story-timeline-content">
                          <div className="story-timeline-meta">Akt {scene.act} · Kap {scene.chapter}</div>
                          <div className="story-timeline-title">{STATUS_ICONS[scene.status] || '⏳'} {scene.title}</div>
                          {scene.description && (
                            <div className="story-timeline-desc">{scene.description.slice(0, 120)}{scene.description.length > 120 ? '…' : ''}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : editData ? (
              <div className="story-editor">
                <div className="story-editor-header">
                  <h2 className="story-section-title">{editData.id ? 'Szene bearbeiten' : 'Neue Szene'}</h2>
                  {editData.id && (
                    <span className="log-autosave-status" aria-live="polite">
                      {saving ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                    </span>
                  )}
                  <div className="story-editor-actions">
                    {editData.id && (
                      <button type="button" className="story-btn story-btn--danger" onClick={handleDeleteScene}>Löschen</button>
                    )}
                    <button type="button" className="story-btn" onClick={() => { setSelectedSceneId(null); setEditData(null); }}>Abbrechen</button>
                    <button type="button" className="story-btn story-btn--primary" onClick={handleSaveScene} disabled={saving}>
                      {saving ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>

                <div className="story-editor-form">
                  <div className="story-field">
                    <label className="story-label">Titel *</label>
                    <input
                      className="story-input"
                      value={editData.title || ''}
                      onChange={e => setEditData(d => ({ ...d, title: e.target.value }))}
                      placeholder="Szenenname…"
                    />
                  </div>

                  <div className="story-field-row">
                    <div className="story-field">
                      <label className="story-label">Akt</label>
                      <input className="story-input story-input--small" type="number" min={1} value={editData.act || 1} onChange={e => setEditData(d => ({ ...d, act: Number(e.target.value) }))} />
                    </div>
                    <div className="story-field">
                      <label className="story-label">Kapitel</label>
                      <input className="story-input story-input--small" type="number" min={1} value={editData.chapter || 1} onChange={e => setEditData(d => ({ ...d, chapter: Number(e.target.value) }))} />
                    </div>
                    <div className="story-field">
                      <label className="story-label">Status</label>
                      <select className="story-select" value={editData.status || 'Geplant'} onChange={e => setEditData(d => ({ ...d, status: e.target.value }))}>
                        {STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                  </div>

                  <div className="story-field">
                    <label className="story-label">Beschreibung</label>
                    <textarea
                      className="story-textarea"
                      rows={4}
                      value={editData.description || ''}
                      onChange={e => setEditData(d => ({ ...d, description: e.target.value }))}
                      placeholder="Was passiert in dieser Szene?"
                    />
                  </div>

                  <div className="story-field">
                    <label className="story-label">Ort</label>
                    <select
                      className="story-select"
                      value={editData.linked_location_id || ''}
                      onChange={e => setEditData(d => ({ ...d, linked_location_id: e.target.value ? Number(e.target.value) : null }))}
                    >
                      <option value="">— Kein Ort —</option>
                      {locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                    </select>
                  </div>

                  <div className="story-field">
                    <label className="story-label">Beteiligte NPCs</label>
                    <div className="story-npc-multi">
                      {npcs.map(npc => {
                        const ids = Array.isArray(editData.linked_npc_ids) ? editData.linked_npc_ids : [];
                        return (
                          <label key={npc.id} className="story-npc-checkbox">
                            <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => toggleNpc(npc.id)} />
                            {npc.name}
                          </label>
                        );
                      })}
                      {npcs.length === 0 && <span className="story-hint">Noch keine NPCs angelegt.</span>}
                    </div>
                  </div>

                  <div className="story-field">
                    <label className="story-label">SL-Notizen (privat)</label>
                    <textarea
                      className="story-textarea"
                      rows={3}
                      value={editData.dm_notes || ''}
                      onChange={e => setEditData(d => ({ ...d, dm_notes: e.target.value }))}
                      placeholder="Geheimnisse, Hinweise, Pläne…"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="story-placeholder">
                <div className="story-placeholder-icon">📖</div>
                <p>Wähle eine Szene aus dem Baum oder erstelle eine neue mit dem <strong>+</strong> Button.</p>
              </div>
            )}
          </main>
        </div>
      )}

      {activeSubTab === 'quests' && (
        <div className="story-body">
          <aside className="story-sidebar">
            <div className="story-sidebar-section">
              <div className="story-sidebar-header">
                <span>Quests ({quests.length})</span>
                <button type="button" className="story-add-btn" onClick={handleNewQuest} title="Neue Quest">+</button>
              </div>
              <div className="story-tree">
                {[...quests].sort((a, b) => (priorityOrder[a.priority] ?? 1) - (priorityOrder[b.priority] ?? 1)).map(quest => (
                  <button
                    key={quest.id}
                    type="button"
                    className={`story-scene-item ${quest.id === selectedQuestId ? 'is-selected' : ''}`}
                    onClick={() => setSelectedQuestId(quest.id)}
                  >
                    <span className={`quest-priority-badge quest-priority-badge--${(quest.priority || 'Normal').toLowerCase()}`}>{quest.priority || 'Normal'}</span>
                    <span className="story-scene-title">{quest.title}</span>
                    <span className="story-scene-status-icon">{quest.status === 'Abgeschlossen' ? '✅' : quest.status === 'Fehlgeschlagen' ? '❌' : '🗡️'}</span>
                  </button>
                ))}
                {quests.length === 0 && <div className="story-empty">Noch keine Quests. Klicke + zum Erstellen.</div>}
              </div>
            </div>
          </aside>

          <main className="story-main">
            {questEdit ? (
              <div className="story-editor">
                <div className="story-editor-header">
                  <h2 className="story-section-title">{questEdit.id ? 'Quest bearbeiten' : 'Neue Quest'}</h2>
                  {questEdit.id && (
                    <span className="log-autosave-status" aria-live="polite">
                      {savingQuest ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                    </span>
                  )}
                  <div className="story-editor-actions">
                    {questEdit.id && <button type="button" className="story-btn story-btn--danger" onClick={handleDeleteQuest}>Löschen</button>}
                    <button type="button" className="story-btn" onClick={() => { setSelectedQuestId(null); setQuestEdit(null); }}>Abbrechen</button>
                    <button type="button" className="story-btn story-btn--primary" onClick={handleSaveQuest} disabled={savingQuest}>
                      {savingQuest ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>
                <div className="story-editor-form">
                  <div className="story-field">
                    <label className="story-label">Titel *</label>
                    <input className="story-input" value={questEdit.title || ''} onChange={e => setQuestEdit(d => ({ ...d, title: e.target.value }))} placeholder="Questname…" />
                  </div>
                  <div className="story-field-row">
                    <div className="story-field">
                      <label className="story-label">Status</label>
                      <select className="story-select" value={questEdit.status || 'Aktiv'} onChange={e => setQuestEdit(d => ({ ...d, status: e.target.value }))}>
                        {QUEST_STATUSES.map(s => <option key={s}>{s}</option>)}
                      </select>
                    </div>
                    <div className="story-field">
                      <label className="story-label">Priorität</label>
                      <select className="story-select" value={questEdit.priority || 'Normal'} onChange={e => setQuestEdit(d => ({ ...d, priority: e.target.value }))}>
                        {QUEST_PRIORITIES.map(p => <option key={p}>{p}</option>)}
                      </select>
                    </div>
                  </div>
                  <div className="story-field">
                    <label className="story-label">Beschreibung</label>
                    <textarea className="story-textarea" rows={4} value={questEdit.description || ''} onChange={e => setQuestEdit(d => ({ ...d, description: e.target.value }))} placeholder="Was müssen die Spieler tun?" />
                  </div>
                  <div className="story-field">
                    <label className="story-label">Belohnung</label>
                    <input className="story-input" value={questEdit.reward || ''} onChange={e => setQuestEdit(d => ({ ...d, reward: e.target.value }))} placeholder="Gold, Ruhm, Gegenstände…" />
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
      )}

      {activeSubTab === 'fraktionen' && (
        <div className="story-body">
          <aside className="story-sidebar">
            <div className="story-sidebar-section">
              <div className="story-sidebar-header">
                <span>Fraktionen ({factions.length})</span>
                <button type="button" className="story-add-btn" onClick={handleNewFaction} title="Neue Fraktion">+</button>
              </div>
              <div className="story-tree">
                {factions.map(faction => (
                  <button
                    key={faction.id}
                    type="button"
                    className={`story-scene-item ${faction.id === selectedFactionId ? 'is-selected' : ''}`}
                    onClick={() => setSelectedFactionId(faction.id)}
                  >
                    <span className={`faction-alignment-dot faction-alignment-dot--${(faction.alignment || 'Unbekannt').toLowerCase()}`} />
                    <span className="story-scene-title">{faction.name}</span>
                    <span className="story-scene-status-icon faction-alignment-label">{faction.alignment || 'Unbekannt'}</span>
                  </button>
                ))}
                {factions.length === 0 && <div className="story-empty">Noch keine Fraktionen. Klicke + zum Erstellen.</div>}
              </div>
            </div>
          </aside>

          <main className="story-main">
            {factionEdit ? (
              <div className="story-editor">
                <div className="story-editor-header">
                  <h2 className="story-section-title">{factionEdit.id ? 'Fraktion bearbeiten' : 'Neue Fraktion'}</h2>
                  {factionEdit.id && (
                    <span className="log-autosave-status" aria-live="polite">
                      {savingFaction ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                    </span>
                  )}
                  <div className="story-editor-actions">
                    {factionEdit.id && <button type="button" className="story-btn story-btn--danger" onClick={handleDeleteFaction}>Löschen</button>}
                    <button type="button" className="story-btn" onClick={() => { setSelectedFactionId(null); setFactionEdit(null); }}>Abbrechen</button>
                    <button type="button" className="story-btn story-btn--primary" onClick={handleSaveFaction} disabled={savingFaction}>
                      {savingFaction ? 'Speichere…' : 'Speichern'}
                    </button>
                  </div>
                </div>
                <div className="story-editor-form">
                  <div className="story-field">
                    <label className="story-label">Name *</label>
                    <input className="story-input" value={factionEdit.name || ''} onChange={e => setFactionEdit(d => ({ ...d, name: e.target.value }))} placeholder="Fraktionsname…" />
                  </div>
                  <div className="story-field">
                    <label className="story-label">Gesinnung</label>
                    <select className="story-select" value={factionEdit.alignment || 'Unbekannt'} onChange={e => setFactionEdit(d => ({ ...d, alignment: e.target.value }))}>
                      {ALIGNMENTS.map(a => <option key={a}>{a}</option>)}
                    </select>
                  </div>
                  <div className="story-field">
                    <label className="story-label">Beschreibung</label>
                    <textarea className="story-textarea" rows={3} value={factionEdit.description || ''} onChange={e => setFactionEdit(d => ({ ...d, description: e.target.value }))} placeholder="Wer sind sie?" />
                  </div>
                  <div className="story-field">
                    <label className="story-label">Ziele</label>
                    <textarea className="story-textarea" rows={3} value={factionEdit.goals || ''} onChange={e => setFactionEdit(d => ({ ...d, goals: e.target.value }))} placeholder="Was wollen sie erreichen?" />
                  </div>
                  <div className="story-field">
                    <label className="story-label">Geheimnisse (SL)</label>
                    <textarea className="story-textarea" rows={3} value={factionEdit.secrets || ''} onChange={e => setFactionEdit(d => ({ ...d, secrets: e.target.value }))} placeholder="Was verbergen sie?" />
                  </div>
                  <div className="story-field">
                    <label className="story-label">Zugehörige NPCs</label>
                    <div className="story-npc-multi">
                      {npcs.map(npc => {
                        const ids = Array.isArray(factionEdit.related_npc_ids) ? factionEdit.related_npc_ids : [];
                        return (
                          <label key={npc.id} className="story-npc-checkbox">
                            <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => toggleFactionNpc(npc.id)} />
                            {npc.name}
                          </label>
                        );
                      })}
                      {npcs.length === 0 && <span className="story-hint">Noch keine NPCs angelegt.</span>}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="story-placeholder">
                <div className="story-placeholder-icon">⚖️</div>
                <p>Wähle eine Fraktion aus oder erstelle eine neue mit dem <strong>+</strong> Button.</p>
              </div>
            )}
          </main>
        </div>
      )}
    </section>
  );
}
