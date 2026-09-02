import React, { useCallback, useEffect, useState } from 'react';
import { swallow } from '../hooks/useSwallowError.js';
import ChangelogEntryRow from './ChangelogEntryRow.jsx';
import '../styles/changelog.css';
import { useT } from '../hooks/useT.js';

export default function ChangelogViewer({ open, onClose }) {
  const t = useT();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(false);
  const [undoStatus, setUndoStatus] = useState({});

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
    setUndoStatus((s) => ({ ...s, [id]: 'pending' }));
    const result = await swallow(() => api.invoke('changelog:undo', id), null);
    if (result?.ok) {
      setUndoStatus((s) => ({ ...s, [id]: 'done' }));
      await load();
    } else {
      setUndoStatus((s) => ({ ...s, [id]: 'error' }));
    }
  }, [load]);

  if (!open) return null;

  return (
    <div className="changelog-overlay" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="changelog-panel">
        <header className="changelog-header">
          <h2 className="changelog-title">{t('changelogTitle')}</h2>
          <button type="button" className="changelog-close" onClick={onClose} aria-label={t('close')}>✕</button>
        </header>

        {loading && <div className="changelog-loading">{t('loading')}</div>}

        {!loading && entries.length === 0 && (
          <div className="changelog-empty">{t('changelogEmpty')}</div>
        )}

        {!loading && entries.length > 0 && (
          <ul className="changelog-list">
            {entries.map((entry) => (
              <ChangelogEntryRow
                key={entry.id}
                entry={entry}
                status={undoStatus[entry.id]}
                onUndo={handleUndo}
              />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
