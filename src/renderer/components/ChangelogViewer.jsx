import React, { useCallback, useEffect, useState } from 'react';
import { swallow } from '../hooks/useSwallowError.js';
import '../styles/changelog.css';

function formatTimestamp(ts) {
  try {
    const d = new Date(ts);
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }).format(d);
  } catch { return ts || ''; }
}

function actionLabel(action) {
  if (action === 'create') return 'Erstellt';
  if (action === 'update') return 'Geändert';
  if (action === 'delete') return 'Gelöscht';
  return action;
}

function entityLabel(type) {
  if (type === 'character') return 'Charakter';
  if (type === 'npc') return 'NPC';
  if (type === 'scene') return 'Szene';
  return type;
}

export default function ChangelogViewer({ open, onClose }) {
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [undoStatus, setUndoStatus] = useState({}); // id → 'pending'|'done'|'error'

  const load = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    setLoading(true);
    try {
      const result = await swallow(() => api.invoke('changelog:getAll'), []);
      setEntries(Array.isArray(result) ? result : []);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  const handleUndo = useCallback(async (id) => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    setUndoStatus(s => ({ ...s, [id]: 'pending' }));
    const result = await swallow(() => api.invoke('changelog:undo', id), null);
    if (result?.ok) {
      setUndoStatus(s => ({ ...s, [id]: 'done' }));
      await load();
    } else {
      setUndoStatus(s => ({ ...s, [id]: 'error' }));
    }
  }, [load]);

  if (!open) return null;

  return (
    <div className="changelog-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="changelog-panel">
        <header className="changelog-header">
          <h2 className="changelog-title">📋 Änderungsprotokoll</h2>
          <button type="button" className="changelog-close" onClick={onClose} aria-label="Schließen">✕</button>
        </header>

        {loading && <div className="changelog-loading">Lade…</div>}

        {!loading && entries.length === 0 && (
          <div className="changelog-empty">Keine Änderungen vorhanden.</div>
        )}

        {!loading && entries.length > 0 && (
          <ul className="changelog-list">
            {entries.map((entry) => {
              const canUndo = (entry.action === 'update' || entry.action === 'delete') && entry.old_value;
              const status = undoStatus[entry.id];
              return (
                <li key={entry.id} className="changelog-entry">
                  <div className="changelog-entry-main">
                    <span className={`changelog-badge changelog-badge--${entry.action}`}>
                      {actionLabel(entry.action)}
                    </span>
                    <span className="changelog-entity">
                      {entityLabel(entry.entity_type)} #{entry.entity_id}
                    </span>
                    {entry.source === 'ai' && (
                      <span className="changelog-badge changelog-badge--ai">KI</span>
                    )}
                  </div>
                  <div className="changelog-entry-meta">
                    {formatTimestamp(entry.timestamp)}
                  </div>
                  {canUndo && (
                    <button
                      type="button"
                      className="changelog-undo-btn"
                      disabled={status === 'pending' || status === 'done'}
                      onClick={() => handleUndo(entry.id)}
                    >
                      {status === 'pending' ? '…' : status === 'done' ? '✓ Rückgängig' : status === 'error' ? '✕ Fehler' : '↩ Rückgängig'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
