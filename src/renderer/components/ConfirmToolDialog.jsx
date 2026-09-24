import React, { useEffect, useState, useCallback } from 'react';
import { useT } from '../hooks/useT.js';

const AUTO_APPROVE_KEY = 'schirmwerk.toolAutoApprove';
const AUTO_APPROVE_DEFAULT_KEY = 'schirmwerk.toolAutoApproveDefault';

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

function readAutoApproveDefault() {
  try {
    const v = window.localStorage?.getItem(AUTO_APPROVE_DEFAULT_KEY);
    return v === null ? false : v === '1';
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

export default function ConfirmToolDialog() {
  const t = useT();
  const [pending, setPending] = useState(null);
  // pending = { requestId, toolName, toolArgs, humanDescription } | null

  const [autoApprove, setAutoApprove] = useState(() => readAutoApprove());
  // autoApprove: wenn true, werden Schreib-Tools automatisch genehmigt.
  // Persistenz über localStorage, damit die Einstellung Reloads übersteht.
  // Standardwert wird ebenfalls persistiert (s. AUTO_APPROVE_DEFAULT_KEY),
  // damit der User zwischen "einmalig aktivieren" und "immer als Default
  // aktiviert" unterscheiden kann.

  const [autoApproveDefault, setAutoApproveDefault] = useState(() => readAutoApproveDefault());

  const handleAutoApproveChange = useCallback((e) => {
    const value = e.target.checked;
    setAutoApprove(value);
    writeAutoApprove(value);
  }, []);

  const handleAutoApproveDefaultChange = useCallback((e) => {
    const value = e.target.checked;
    setAutoApproveDefault(value);
    writeAutoApproveDefault(value);
    // Wenn Default aktiviert wird, AutoApprove ebenfalls aktivieren
    if (value) {
      setAutoApprove(true);
      writeAutoApprove(true);
    }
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
    // Die Anfrage wurde abgebrochen: die Frage hat sich erledigt.
    const offAbbruch = api.on('tool:confirmCancel', (_event, payload) => {
      setPending((offen) => (offen?.requestId === payload?.requestId ? null : offen));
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
      setPending(null);
    },
    [pending],
  );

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
