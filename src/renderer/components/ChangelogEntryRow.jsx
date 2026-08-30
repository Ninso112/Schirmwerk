// Einzelner Eintrag in der Changelog-Liste.

import React, { memo } from 'react';
import { useT } from '../hooks/useT.js';

const STATUS_TEXTS = {
  pending: '…',
  done: '✓ Rückgängig',
  error: '✕ Fehler',
  default: '↩ Rückgängig',
};

const ChangelogEntryRow = memo(function ChangelogEntryRow({ entry, status, onUndo }) {
  const t = useT();
  const canUndo = (entry.action === 'update' || entry.action === 'delete') && entry.old_value;
  return (
    <li className="changelog-entry">
      <div className="changelog-entry-main">
        <span className={`changelog-badge changelog-badge--${entry.action}`}>
          {t(`changelog${entry.action.charAt(0).toUpperCase() + entry.action.slice(1)}`)}
        </span>
        <span className="changelog-entry-entity">
          {t(`changelogEntity${entry.entity_type.charAt(0).toUpperCase() + entry.entity_type.slice(1)}`)} #{entry.entity_id}
        </span>
        {entry.source === 'ai' && (
          <span className="changelog-badge changelog-badge--ai">{t('changelogAiBadge')}</span>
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
          {STATUS_TEXTS[status] || t('changelogUndo')}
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
export { formatTimestamp };
