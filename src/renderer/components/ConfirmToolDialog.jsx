import React, { useEffect, useState, useCallback } from 'react';

const AUTO_APPROVE_KEY = 'schirmwerk.toolAutoApprove';

function readAutoApprove() {
  try {
    return window.localStorage?.getItem(AUTO_APPROVE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeAutoApprove(value) {
  try {
    if (value) window.localStorage?.setItem(AUTO_APPROVE_KEY, '1');
    else window.localStorage?.removeItem(AUTO_APPROVE_KEY);
  } catch {
    // localStorage nicht verfügbar (z.B. Sandbox-Modus)
  }
}

export default function ConfirmToolDialog() {
  const [pending, setPending] = useState(null);
  // pending = { requestId, toolName, toolArgs, humanDescription } | null

  const [autoApprove, setAutoApprove] = useState(() => readAutoApprove());
  // autoApprove: wenn true, werden Schreib-Tools automatisch genehmigt.
  // Persistenz über localStorage, damit die Einstellung Reloads übersteht.

  const handleAutoApproveChange = useCallback((e) => {
    const value = e.target.checked;
    setAutoApprove(value);
    writeAutoApprove(value);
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
      setPending(payload);
    });

    return () => off?.();
  }, [autoApprove]);

  const respond = useCallback(
    async (approved) => {
      if (!pending) return;
      await window.electron.ipc.invoke('tool:confirmResponse', {
        requestId: pending.requestId,
        approved,
      });
      setPending(null);
    },
    [pending],
  );

  if (!pending) return null;

  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label="KI-Bestätigung">
      <div className="confirm-dialog">
        <div className="confirm-header">
          <span className="confirm-icon">🤖</span>
          <h2 className="confirm-title">KI möchte Daten ändern</h2>
        </div>

        <div className="confirm-body">
          <p className="confirm-description">{pending.humanDescription}</p>
          <details className="confirm-details">
            <summary>Details anzeigen</summary>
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
            Schreib-Tools automatisch genehmigen
          </label>
        </div>

        <div className="confirm-actions">
          <button
            type="button"
            className="confirm-btn confirm-btn--deny"
            onClick={() => respond(false)}
          >
            Ablehnen
          </button>
          <button
            type="button"
            className="confirm-btn confirm-btn--allow"
            onClick={() => respond(true)}
            autoFocus
          >
            Erlauben
          </button>
        </div>
      </div>
    </div>
  );
}
