import React, { useState, useEffect, useCallback } from 'react';

const STATUS_ICONS = { Geplant: '⏳', Aktiv: '▶', Abgeschlossen: '✅' };
const STATUSES = ['Geplant', 'Aktiv', 'Abgeschlossen'];

export default function StoryTab() {
  const [scenes, setScenes] = useState([]);
  const [plotHooks, setPlotHooks] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [locations, setLocations] = useState([]);
  const [selectedSceneId, setSelectedSceneId] = useState(null);
  const [view, setView] = useState('tree');
  const [editData, setEditData] = useState(null);
  const [saving, setSaving] = useState(false);
  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [s, ph, n, l] = await Promise.all([
        ipc.invoke('story:getAll').catch(() => []),
        ipc.invoke('plotHooks:getAll').catch(() => []),
        ipc.invoke('npcs:getAll').catch(() => []),
        ipc.invoke('locations:getAll').catch(() => []),
      ]);
      setScenes(s || []);
      setPlotHooks(ph || []);
      setNpcs(n || []);
      setLocations(l || []);
    } catch (e) {
      console.error('StoryTab load error:', e);
    }
  }, [ipc]);

  useEffect(() => { loadData(); }, [loadData]);

  const selectedScene = scenes.find(s => s.id === selectedSceneId) || null;

  useEffect(() => {
    if (selectedScene) {
      setEditData({ ...selectedScene });
    } else if (selectedSceneId === null && editData?.id) {
      setEditData(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSceneId, scenes]);

  // Group scenes by act → chapter
  const tree = {};
  for (const scene of scenes) {
    const act = scene.act || 1;
    const chapter = scene.chapter || 1;
    if (!tree[act]) tree[act] = {};
    if (!tree[act][chapter]) tree[act][chapter] = [];
    tree[act][chapter].push(scene);
  }

  const handleSaveScene = async () => {
    if (!editData || !ipc?.invoke) return;
    setSaving(true);
    try {
      if (editData.id) {
        await ipc.invoke('story:update', { id: editData.id, data: editData });
      } else {
        const newId = await ipc.invoke('story:create', editData);
        setSelectedSceneId(newId);
      }
      await loadData();
    } finally {
      setSaving(false);
    }
  };

  const handleNewScene = () => {
    setSelectedSceneId(null);
    setEditData({ title: '', description: '', act: 1, chapter: 1, sort_order: 0, status: 'Geplant', dm_notes: '', linked_npc_ids: [], linked_location_id: null });
  };

  const handleDeleteScene = async () => {
    if (!selectedSceneId || !ipc?.invoke) return;
    if (!window.confirm('Szene wirklich löschen?')) return;
    await ipc.invoke('story:delete', selectedSceneId);
    setSelectedSceneId(null);
    setEditData(null);
    await loadData();
  };

  const handleResolveHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:resolve', hookId);
    await loadData();
  };

  const handleNewHook = async () => {
    const desc = window.prompt('Plot-Hook Beschreibung:');
    if (!desc?.trim()) return;
    await ipc.invoke('plotHooks:create', { description: desc.trim() });
    await loadData();
  };

  const handleDeleteHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:delete', hookId);
    await loadData();
  };

  const openHooks = plotHooks.filter(h => !h.resolved);
  const closedHooks = plotHooks.filter(h => h.resolved);

  const toggleNpc = (npcId) => {
    if (!editData) return;
    const ids = Array.isArray(editData.linked_npc_ids) ? editData.linked_npc_ids : [];
    const newIds = ids.includes(npcId) ? ids.filter(id => id !== npcId) : [...ids, npcId];
    setEditData(d => ({ ...d, linked_npc_ids: newIds }));
  };

  return (
    <section className="tab-page story-tab">
      <header className="story-header">
        <h1 className="tab-page-title">📖 Story</h1>
        <div className="story-view-toggle">
          <button type="button" className={`story-view-btn ${view === 'tree' ? 'is-active' : ''}`} onClick={() => setView('tree')}>Baum</button>
          <button type="button" className={`story-view-btn ${view === 'timeline' ? 'is-active' : ''}`} onClick={() => setView('timeline')}>Timeline</button>
        </div>
      </header>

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
                      className={`story-timeline-item story-timeline-item--${(scene.status || 'Geplant').toLowerCase()}`}
                      onClick={() => { setSelectedSceneId(scene.id); setView('tree'); }}
                      role="button"
                      tabIndex={0}
                      onKeyDown={e => e.key === 'Enter' && setSelectedSceneId(scene.id)}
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
    </section>
  );
}
