// Szenen-Sub-View in StoryTab.
// Enthält Szenen-Baum (Akt/Kapitel), Plot-Hooks, Timeline-Ansicht
// und den vollständigen Szenen-Editor.

import React, { useState, useCallback, useMemo } from 'react';
import { useT } from '../hooks/useT.js';
import EditorKopf from './EditorKopf.jsx';
import { confirmDialog } from './ConfirmDialog.jsx';
import { frageKi, schnellNscAuftrag } from '../utils/kiAuftrag.js';
import { STIMMUNGEN, stimmungVon } from '../../shared/stimmung.js';
import { SCENE_STATUSES as STATUSES } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';

const STATUS_ICONS = { Geplant: '○', Aktiv: '●', Abgeschlossen: '✓' };

const STATUS_CLASS_MAP = {
  Geplant: 'geplant', Aktiv: 'aktiv', Abgeschlossen: 'abgeschlossen', Übersprungen: 'übersprungen',
};
function statusClass(status) {
  return STATUS_CLASS_MAP[status] || 'geplant';
}

/** Reihenfolge der Timeline: Akt, Kapitel, dann per Drag-and-Drop gesetzt. */
export function szenenReihenfolge(a, b) {
  return (a.act - b.act) || (a.chapter - b.chapter)
    || ((a.sort_order || 0) - (b.sort_order || 0)) || (a.id - b.id);
}

export default function ScenesView({
  scenes,
  npcs,
  locations,
  plotHooks,
  openHooks,
  closedHooks,
  tree,
  view,
  setView,
  bearbeitung,
  onNewScene,
  onNewHook,
  onResolveHook,
  onDeleteHook,
  onToggleNpc,
  onReorderScene,
  onReorderHook,
}) {
  const t = useT();
  const { edit: local, aendern: update, auswahlId: selectedSceneId, waehle: setSelectedSceneId } = bearbeitung;

  // Status-Filter: Set erlaubt Mehrfachauswahl. Leeres Set = Alle.
  const [statusFilters, setStatusFilters] = useState(() => new Set());

  const toggleStatusFilter = useCallback((status) => {
    setStatusFilters((prev) => {
      const next = new Set(prev);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  }, []);

  const clearStatusFilters = useCallback(() => setStatusFilters(new Set()), []);

  // Tree nach Status filtern (leeres Set = alle anzeigen)
  const filteredTree = useMemo(() => {
    if (statusFilters.size === 0) return tree;
    const out = {};
    for (const [act, chapters] of Object.entries(tree)) {
      const newChapters = {};
      for (const [chapter, scns] of Object.entries(chapters)) {
        const filtered = scns.filter((s) => statusFilters.has(s.status));
        if (filtered.length > 0) newChapters[chapter] = filtered;
      }
      if (Object.keys(newChapters).length > 0) out[act] = newChapters;
    }
    return out;
  }, [tree, statusFilters]);

  return (
    <div className="story-body">
      {/* Sidebar */}
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>{t('scenesCount', { n: scenes.length })}</span>
            <button type="button" className="story-add-btn" onClick={onNewScene} title={t('titleNewScene')}>+</button>
          </div>
          <div className="story-filter-row">
            <span className="story-filter-label">
              Filter{statusFilters.size > 0 ? ` (${statusFilters.size})` : ''}:
            </span>
            <div className="story-filter-checkboxes" role="group" aria-label={t('titleFilterScenes')}>
              {STATUSES.map((s) => (
                <label key={s} className="story-filter-checkbox">
                  <input
                    type="checkbox"
                    checked={statusFilters.has(s)}
                    onChange={() => toggleStatusFilter(s)}
                  />
                  <span>{s}</span>
                </label>
              ))}
              {statusFilters.size > 0 && (
                <button
                  type="button"
                  className="story-filter-clear"
                  onClick={clearStatusFilters}
                  title={t('storyFilterClearTitle')}
                >

                </button>
              )}
            </div>
          </div>
          <div className="story-tree">
            {Object.keys(filteredTree).sort((a, b) => Number(a) - Number(b)).map((act) => (
              <div key={act} className="story-act">
                <div className="story-act-header">{t('sceneAkt')} {act}</div>
                {Object.keys(filteredTree[act]).sort((a, b) => Number(a) - Number(b)).map((chapter) => (
                  <div key={chapter} className="story-chapter">
                    <div className="story-chapter-header">{t('sceneChapter')} {chapter}</div>
                    {filteredTree[act][chapter]
                      .slice()
                      .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0) || (a.id - b.id))
                      .map((scene) => (
                      <button
                        key={scene.id}
                        type="button"
                        className={`story-scene-item ${scene.id === selectedSceneId ? 'is-selected' : ''}`}
                        onClick={() => { setSelectedSceneId(scene.id); setView('tree'); }}
                      >
                        <span className="story-scene-status-icon">{STATUS_ICONS[scene.status] || '○'}</span>
                        <span className="story-scene-title">{scene.title}</span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            ))}
            {Object.keys(filteredTree).length === 0 && statusFilters.size > 0 && (
              <div className="story-empty">
                {t('sceneFilterEmpty', { list: Array.from(statusFilters).join(', ') })}
              </div>
            )}
            {scenes.length === 0 && (
              <div className="story-empty">{t('noScenesYet')}</div>
            )}
          </div>
        </div>

        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>{t('hooksCount', { n: openHooks.length })}</span>
            <button type="button" className="story-add-btn" onClick={onNewHook} title={t('titleNewPlotHook')}>+</button>
          </div>
          <div className="story-hooks">
            {openHooks.map((hook) => (
              <div
                key={hook.id}
                className="story-hook-item"
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(hook.id)); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = Number(e.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(fromId) && fromId !== hook.id) onReorderHook?.(fromId, hook.id);
                }}
              >
                <span className="story-hook-desc">{hook.description}</span>
                <div className="story-hook-actions">
                  <button type="button" className="story-hook-btn" onClick={() => onResolveHook(hook.id)} title={t('titleResolve')}>✓</button>
                  <button type="button" className="story-hook-btn story-hook-btn--danger" onClick={() => onDeleteHook(hook.id)} title={t('delete')}>✕</button>
                </div>
              </div>
            ))}
            {closedHooks.length > 0 && (
              <details className="story-hooks-resolved">
                <summary>{t('hooksResolvedCount', { n: closedHooks.length })}</summary>
                {closedHooks.map((hook) => (
                  <div key={hook.id} className="story-hook-item is-resolved">
                    <span className="story-hook-desc">{hook.description}</span>
                    <button type="button" className="story-hook-btn story-hook-btn--danger" onClick={() => onDeleteHook(hook.id)}>✕</button>
                  </div>
                ))}
              </details>
            )}
            {plotHooks.length === 0 && <div className="story-empty">{t('noHooks')}</div>}
          </div>
        </div>
      </aside>

      <main className="story-main">
        {view === 'timeline' ? (
          <div className="story-timeline">
            <h2 className="story-section-title">{t('viewTimeline')}</h2>
            {scenes.length === 0 ? (
              <div className="story-empty">{t('noScenes')}</div>
            ) : (
              <div className="story-timeline-list">
                {[...scenes].sort(szenenReihenfolge).map((scene) => (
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
                      if (scenes.find((s) => s.id === fromId)?.act !== scene.act) return;
                      await onReorderScene(fromId, scene.id);
                    }}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedSceneId(scene.id); } }}
                  >
                    <div className="story-timeline-dot" />
                    <div className="story-timeline-content">
                      <div className="story-timeline-meta">{t('actChapter', { act: scene.act, chapter: scene.chapter })}</div>
                      <div className="story-timeline-title">{STATUS_ICONS[scene.status] || '○'} {scene.title}</div>
                      {scene.description && (
                        <div className="story-timeline-desc">{scene.description.slice(0, 120)}{scene.description.length > 120 ? '…' : ''}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : local ? (
          <div className="story-editor">
            <EditorKopf bearbeitung={bearbeitung} titelNeu={t('titleNewScene')} titelBearbeiten={t('sceneEdit')} pinTyp="story_scenes">
              {local.id && (
                <button
                  type="button"
                  className="story-btn"
                  title={t('quickNpcTitle')}
                  onClick={() => frageKi(schnellNscAuftrag(t, {
                    szene: local.title,
                    ort: locations?.find((l) => l.id === local.linked_location_id)?.name,
                  }))}
                >
                  {t('quickNpc')}
                </button>
              )}
            </EditorKopf>

            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label">{t('questTitle')}</label>
                <input
                  className="story-input"
                  value={local.title || ''}
                  onChange={(e) => update({ title: e.target.value })}
                  placeholder={t('placeholderSceneName')}
                />
              </div>

              <div className="story-field-row">
                <div className="story-field">
                  <label className="story-label">{t('sceneAkt')}</label>
                  <input className="story-input story-input--small" type="number" min={1} value={local.act || 1} onChange={(e) => update({ act: Number(e.target.value) })} />
                </div>
                <div className="story-field">
                  <label className="story-label">{t('sceneChapter')}</label>
                  <input className="story-input story-input--small" type="number" min={1} value={local.chapter || 1} onChange={(e) => update({ chapter: Number(e.target.value) })} />
                </div>
                <div className="story-field">
                  <label className="story-label">{t('sceneStatus')}</label>
                  <select
                    className="story-select"
                    value={local.status || 'Geplant'}
                    onChange={(e) => {
                      const status = e.target.value;
                      update({ status });
                      // Die Erinnerung genau dann, wenn die Szene losgeht.
                      if (status === 'Aktiv' && local.status !== 'Aktiv' && local.reminder?.trim()) {
                        confirmDialog({ title: t('sceneReminderTitle', { title: local.title }), message: local.reminder, confirmLabel: t('ok'), cancelLabel: t('close') });
                      }
                    }}
                  >
                    {STATUSES.map((s) => <option key={s} value={s}>{t(enumKey(s))}</option>)}
                  </select>
                </div>
              </div>

              <div className="story-field">
                <label className="story-label">{t('sceneDescription')}</label>
                <textarea
                  className="story-textarea"
                  rows={4}
                  value={local.description || ''}
                  onChange={(e) => update({ description: e.target.value })}
                  placeholder={t('placeholderSceneDesc')}
                />
              </div>

              <div className="story-field">
                <label className="story-label">{t('sceneOrt')}</label>
                <select
                  className="story-select"
                  value={local.linked_location_id || ''}
                  onChange={(e) => update({ linked_location_id: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">{t('sceneNoLocation')}</option>
                  {locations.map((loc) => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                </select>
              </div>

              <div className="story-field">
                <label className="story-label">{t('sceneNPCs')}</label>
                <div className="story-npc-multi">
                  {npcs.map((npc) => {
                    const ids = Array.isArray(local.linked_npc_ids) ? local.linked_npc_ids : [];
                    return (
                      <label key={npc.id} className="story-npc-checkbox">
                        <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => onToggleNpc(npc.id)} />
                        {npc.name}
                      </label>
                    );
                  })}
                  {npcs.length === 0 && <span className="story-hint">{t('noNpcsYet')}</span>}
                </div>
              </div>

              <div className="story-field">
                <label className="story-label">{t('storyDM')}</label>
                <textarea
                  className="story-textarea"
                  rows={3}
                  value={local.dm_notes || ''}
                  onChange={(e) => update({ dm_notes: e.target.value })}
                  placeholder={t('placeholderSceneDMNotes')}
                />
              </div>

              <div className="story-field">
                <label className="story-label" htmlFor="szene-stimmung">{t('sceneMood')}</label>
                <select id="szene-stimmung" className="story-select" value={stimmungVon(local.mood)} onChange={(e) => update({ mood: e.target.value })}>
                  <option value="">{t('moodNone')}</option>
                  {STIMMUNGEN.map((m) => <option key={m} value={m}>{t(`mood_${m}`)}</option>)}
                </select>
              </div>
              <div className="story-field">
                <label className="story-label">{t('sceneReminder')}</label>
                <textarea
                  className="story-textarea"
                  rows={2}
                  value={local.reminder || ''}
                  onChange={(e) => update({ reminder: e.target.value })}
                  placeholder={t('sceneReminderPlaceholder')}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder">
            <p>{t('scenePick')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
