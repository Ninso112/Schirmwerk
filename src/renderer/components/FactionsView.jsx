// Fraktionen-Sub-View in StoryTab.

import React, { useState, useCallback, useEffect } from 'react';

const ALIGNMENTS = ['Gut', 'Neutral', 'Böse', 'Unbekannt'];

export default function FactionsView({
  factions,
  npcs,
  selectedFactionId,
  factionEdit,
  setFactionEdit,
  savingFaction,
  onSelectFaction,
  onNewFaction,
  onSaveFaction,
  onDeleteFaction,
  onToggleFactionNpc,
  onReorderFaction,
}) {
  const [local, setLocal] = useState(factionEdit);
  useEffect(() => { setLocal(factionEdit); }, [factionEdit]);

  const update = useCallback((patch) => {
    setLocal((d) => ({ ...(d || {}), ...patch }));
    setFactionEdit((d) => ({ ...(d || {}), ...patch }));
  }, [setFactionEdit]);

  const handleSave = useCallback(() => { if (local) onSaveFaction(local); }, [local, onSaveFaction]);

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>Fraktionen ({factions.length})</span>
            <button type="button" className="story-add-btn" onClick={onNewFaction} title="Neue Fraktion">+</button>
          </div>
          <div className="story-tree">
            {factions.map((faction) => (
              <button
                key={faction.id}
                type="button"
                className={`story-scene-item ${faction.id === selectedFactionId ? 'is-selected' : ''}`}
                onClick={() => onSelectFaction(faction.id)}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(faction.id)); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = Number(e.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(fromId) && fromId !== faction.id) onReorderFaction?.(fromId, faction.id);
                }}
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
        {local ? (
          <div className="story-editor">
            <div className="story-editor-header">
              <h2 className="story-section-title">{local.id ? 'Fraktion bearbeiten' : 'Neue Fraktion'}</h2>
              {local.id && (
                <span className="log-autosave-status" aria-live="polite">
                  {savingFaction ? '💾 Speichere…' : '✓ Auto-Save aktiv'}
                </span>
              )}
              <div className="story-editor-actions">
                {local.id && <button type="button" className="story-btn story-btn--danger" onClick={onDeleteFaction}>Löschen</button>}
                <button type="button" className="story-btn" onClick={() => { onSelectFaction(null); }}>Abbrechen</button>
                <button type="button" className="story-btn story-btn--primary" onClick={handleSave} disabled={savingFaction}>
                  {savingFaction ? 'Speichere…' : 'Speichern'}
                </button>
              </div>
            </div>
            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label">Name *</label>
                <input className="story-input" value={local.name || ''} onChange={(e) => update({ name: e.target.value })} placeholder="Fraktionsname…" />
              </div>
              <div className="story-field">
                <label className="story-label">Gesinnung</label>
                <select className="story-select" value={local.alignment || 'Unbekannt'} onChange={(e) => update({ alignment: e.target.value })}>
                  {ALIGNMENTS.map((a) => <option key={a}>{a}</option>)}
                </select>
              </div>
              <div className="story-field">
                <label className="story-label">Beschreibung</label>
                <textarea className="story-textarea" rows={3} value={local.description || ''} onChange={(e) => update({ description: e.target.value })} placeholder="Wer sind sie?" />
              </div>
              <div className="story-field">
                <label className="story-label">Ziele</label>
                <textarea className="story-textarea" rows={3} value={local.goals || ''} onChange={(e) => update({ goals: e.target.value })} placeholder="Was wollen sie erreichen?" />
              </div>
              <div className="story-field">
                <label className="story-label">Geheimnisse (SL)</label>
                <textarea className="story-textarea" rows={3} value={local.secrets || ''} onChange={(e) => update({ secrets: e.target.value })} placeholder="Was verbergen sie?" />
              </div>
              <div className="story-field">
                <label className="story-label">Zugehörige NPCs</label>
                <div className="story-npc-multi">
                  {npcs.map((npc) => {
                    const ids = Array.isArray(local.related_npc_ids) ? local.related_npc_ids : [];
                    return (
                      <label key={npc.id} className="story-npc-checkbox">
                        <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => onToggleFactionNpc(npc.id)} />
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
  );
}
