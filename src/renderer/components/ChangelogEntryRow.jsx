// Einzelner Eintrag in der Changelog-Liste.

import React, { memo } from 'react';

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
  if (type === 'quest') return 'Quest';
  if (type === 'faction') return 'Fraktion';
  if (type === 'location') return 'Ort';
  if (type === 'session') return 'Session';
  if (type === 'note') return 'Notiz';
  if (type === 'plot_hook') return 'Plot-Hook';
  return type;
}

const ChangelogEntryRow = memo(function ChangelogEntryRow({ entry, status, onUndo }) {
  const canUndo = (entry.action === 'update' || entry.action === 'delete') && entry.old_value;
  return (
    <li className="changelog-entry">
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
          onClick={() => onUndo(entry.id)}
        >
          {status === 'pending' ? '…' : status === 'done' ? '✓ Rückgängig' : status === 'error' ? '✕ Fehler' : '↩ Rückgängig'}
        </button>
      )}
    </li>
  );
});

function formatTimestamp(ts) {
  try {
    const d = new Date(ts);
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }).format(d);
  } catch { return ts || ''; }
}

export default ChangelogEntryRow;
export { formatTimestamp, actionLabel, entityLabel };
