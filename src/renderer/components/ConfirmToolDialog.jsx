import React, { useEffect, useState, useCallback } from 'react';

export default function ConfirmToolDialog() {
  const [pending, setPending] = useState(null);
  // pending = { requestId, toolName, toolArgs, humanDescription } | null

  const [autoApprove, setAutoApprove] = useState(false);
  // autoApprove: wenn true, werden Schreib-Tools dieser Session automatisch genehmigt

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
              onChange={(e) => setAutoApprove(e.target.checked)}
            />
            Für diese Session automatisch genehmigen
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
