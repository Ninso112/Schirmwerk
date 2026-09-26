import React, { useEffect, useState, useCallback } from 'react';
import { useT } from '../hooks/useT.js';

const AUTO_APPROVE_KEY = 'schirmwerk.toolAutoApprove';
const AUTO_APPROVE_DEFAULT_KEY = 'schirmwerk.toolAutoApproveDefault';

function readAutoApproveDefault() {
  try {
    return window.localStorage?.getItem(AUTO_APPROVE_DEFAULT_KEY) === '1';
  } catch {
    return false;
  }
}

function writeAutoApproveDefault(value) {
  try {
    window.localStorage?.setItem(AUTO_APPROVE_DEFAULT_KEY, value ? '1' : '0');
  } catch {
    // ignore
  }
}

// Früher wurde auch das einfache Häkchen dauerhaft gespeichert — die
// Genehmigung überlebte jeden Neustart, obwohl nur "Als Standard" das
// verspricht. Den alten Schlüssel einmal wegräumen.
try { window.localStorage?.removeItem(AUTO_APPROVE_KEY); } catch { /* ignore */ }

export default function ConfirmToolDialog() {
  const t = useT();
  // Warteschlange statt eines Platzes: laufen Spielabend- und
  // Vorbereitungs-Chat zugleich, überschrieb die zweite Rückfrage die erste
  // — die blieb unbeantwortet, bis sie nach zwei Minuten abgelehnt wurde.
  const [warteschlange, setWarteschlange] = useState([]);
  const pending = warteschlange[0] ?? null;

  // Automatisch genehmigen gilt bis zum Neustart; nur "Als Standard" bleibt.
  const [autoApprove, setAutoApprove] = useState(() => readAutoApproveDefault());
  const [autoApproveDefault, setAutoApproveDefault] = useState(() => readAutoApproveDefault());

  const handleAutoApproveChange = useCallback((e) => {
    const value = e.target.checked;
    setAutoApprove(value);
    // Wer es ausschaltet, will es auch nach dem Neustart nicht mehr.
    if (!value) { setAutoApproveDefault(false); writeAutoApproveDefault(false); }
  }, []);

  const handleAutoApproveDefaultChange = useCallback((e) => {
    const value = e.target.checked;
    setAutoApproveDefault(value);
    writeAutoApproveDefault(value);
    if (value) setAutoApprove(true);
  }, []);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.on) return;

    const off = api.on('tool:confirmRequest', (_event, payload) => {
      if (autoApprove) {
        // Sofort genehmigen ohne Dialog
        api.invoke('tool:confirmResponse', { requestId: payload.requestId, approved: true });
        return;
      }
      setWarteschlange((liste) => [...liste, payload]);
    });
    // Die Anfrage wurde abgebrochen: die Frage hat sich erledigt.
    const offAbbruch = api.on('tool:confirmCancel', (_event, payload) => {
      setWarteschlange((liste) => liste.filter((p) => p.requestId !== payload?.requestId));
    });

    return () => { off?.(); offAbbruch?.(); };
  }, [autoApprove]);

  const respond = useCallback(
    async (approved) => {
      if (!pending) return;
      await window.electron.ipc.invoke('tool:confirmResponse', {
        requestId: pending.requestId,
        approved,
      });
      setWarteschlange((liste) => liste.filter((p) => p.requestId !== pending.requestId));
    },
    [pending],
  );

  // Ist die Genehmigung an, erscheint kein Dialog mehr — und damit auch
  // das Häkchen nicht, mit dem man sie abschaltet. Deshalb ein Hinweis mit
  // Knopf, solange sie gilt.
  if (!pending && autoApprove) {
    return (
      <div className="confirm-auto-hinweis" role="status">
        {t('confirmAutoActive')}
        <button type="button" className="confirm-btn confirm-btn--deny" onClick={() => handleAutoApproveChange({ target: { checked: false } })}>
          {t('confirmAutoOff')}
        </button>
      </div>
    );
  }

  if (!pending) return null;

  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('confirmToolAria')}>
      <div className="confirm-dialog">
        <div className="confirm-header">
          <span className="confirm-icon">🤖</span>
          <h2 className="confirm-title">{t('confirmToolTitle')}</h2>
        </div>

        <div className="confirm-body">
          <p className="confirm-description">{pending.humanDescription}</p>
          <details className="confirm-details">
            <summary>{t('confirmShowDetails')}</summary>
            <pre className="confirm-args">{JSON.stringify(pending.toolArgs, null, 2)}</pre>
          </details>
        </div>

        <div className="confirm-auto-row">
          <label className="confirm-auto-label">
            <input
              type="checkbox"
              checked={autoApprove}
              onChange={handleAutoApproveChange}
            />
            {t('confirmAutoApprove')}
          </label>
          <label className="confirm-auto-label confirm-auto-label--secondary">
            <input
              type="checkbox"
              checked={autoApproveDefault}
              onChange={handleAutoApproveDefaultChange}
            />
            {t('confirmAutoApproveDefault')}
          </label>
        </div>

        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-btn confirm-btn--deny"
            onClick={() => respond(false)}
          >
            {t('no')}
          </button>
          <button
            type="button"
            className="confirm-btn confirm-btn--allow"
            onClick={() => respond(true)}
            autoFocus
          >
            {t('yes')}
          </button>
        </div>
      </div>
    </div>
  );
}
