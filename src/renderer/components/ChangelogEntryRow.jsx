// Einzelner Eintrag in der Changelog-Liste.

import React, { memo } from 'react';
import { useT } from '../hooks/useT.js';

const STATUS_KEYS = {
  pending: 'changelogLoading',
  done: 'changelogUndone',
  error: 'changelogError',
};

// entity_type → Schlüssel. Vorher aus dem Typ zusammengesetzt: aus
// 'plot_hook' wurde 'changelogEntityPlot_hook', und für 'item' gab es
// gar keinen Schlüssel — angezeigt wurde dann der rohe Schlüsselname.
const ENTITY_KEYS = {
  character: 'changelogEntityCharacter', npc: 'changelogEntityNpc',
  scene: 'changelogEntityScene', plot_hook: 'changelogEntityHook',
  location: 'changelogEntityLocation', session: 'changelogEntitySession',
  note: 'changelogEntityNote', quest: 'changelogEntityQuest',
  faction: 'changelogEntityFaction', item: 'changelogEntityItem',
  random_table: 'changelogEntityRandomTable',
  chronicle_entry: 'changelogEntityChronicle',
  clue: 'changelogEntityClue', handout: 'changelogEntityHandout',
};
const ACTION_KEYS = { create: 'changelogCreate', update: 'changelogUpdate', delete: 'changelogDelete' };

const ChangelogEntryRow = memo(function ChangelogEntryRow({ entry, status, onUndo }) {
  const t = useT();
  // Ein Anlegen lässt sich ebenfalls zurücknehmen (der Datensatz wird
  // gelöscht) — dafür braucht es keinen Vorher-Zustand.
  const canUndo = entry.action === 'create' || Boolean(entry.old_value);
  // Quelle 'ki:<Anfrage>' (mitQuelle); vorher wurde auf 'ai' geprüft, das
  // es nie gab — das Abzeichen erschien nie. ':zurueck' = per
  // "KI-Änderungen zurücknehmen" schon verworfen.
  const quelle = String(entry.source ?? '');
  const vonKi = quelle.startsWith('ki:');
  const zurueckgenommen = quelle.endsWith(':zurueck');
  const anzeige = zurueckgenommen ? 'done' : status;
  return (
    <li className="changelog-entry">
      <div className="changelog-entry-main">
        <span className={`changelog-badge changelog-badge--${entry.action}`}>
          {ACTION_KEYS[entry.action] ? t(ACTION_KEYS[entry.action]) : entry.action}
        </span>
        <span className="changelog-entry-entity">
          {ENTITY_KEYS[entry.entity_type] ? t(ENTITY_KEYS[entry.entity_type]) : entry.entity_type} #{entry.entity_id}
        </span>
        {vonKi && (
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
          disabled={anzeige === 'pending' || anzeige === 'done'}
          onClick={() => onUndo(entry.id)}
        >
          {t(STATUS_KEYS[anzeige] || 'changelogUndo')}
        </button>
      )}
    </li>
  );
});

function formatTimestamp(ts) {
  try {
    // SQLite schreibt datetime('now') in UTC und ohne Zone; ohne das "Z"
    // las der Browser es als Ortszeit — die Liste ging 1–2 Stunden nach.
    const text = String(ts ?? '');
    const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(text) ? text : `${text.replace(' ', 'T')}Z`);
    if (Number.isNaN(d.getTime())) return text;
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    }).format(d);
  } catch { return ts || ''; }
}

export default ChangelogEntryRow;
export { formatTimestamp };
