import React, { useEffect, useRef, useState, useCallback } from 'react';
import '../styles/confirm.css';
import { useT } from '../hooks/useT.js';

/**
 * Globaler Confirm-Dialog (ja/nein) und Prompt-Dialog (Texteingabe).
 * Verwendung:
 *   const ok = await confirmDialog({ title: '…', message: '…', confirmLabel: t('delete'), danger: true });
 *   const text = await promptDialog({ title: '…', label: 'Name', defaultValue: 'foo' });
 *
 * Die Dialoge rendern in ein Portal-artiges Layout am Body-Ende und blockieren
 * den Rest der UI mit einem Overlay. Sie sind tastaturbedienbar (Escape, Enter).
 */

function ConfirmDialogHost() {
  const t = useT();
  const [state, setState] = useState(null);
  const [promptState, setPromptState] = useState(null);
  const inputRef = useRef(null);

  useEffect(() => {
    window.__schirmwerkConfirm = (opts) => new Promise((resolve) => {
      setState({ ...opts, resolve });
    });
    window.__schirmwerkPrompt = (opts) => new Promise((resolve) => {
      setPromptState({ ...opts, resolve, value: opts.defaultValue ?? '' });
    });
    return () => {
      delete window.__schirmwerkConfirm;
      delete window.__schirmwerkPrompt;
    };
  }, []);

  useEffect(() => {
    if (promptState) {
      // Input fokussieren, sobald sichtbar
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [promptState]);

  const closeConfirm = useCallback((value) => {
    state?.resolve(Boolean(value));
    setState(null);
  }, [state]);

  const closePrompt = useCallback((value) => {
    promptState?.resolve(value);
    setPromptState(null);
  }, [promptState]);

  // Escape-Taste
  useEffect(() => {
    if (!state && !promptState) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (state) closeConfirm(false);
        if (promptState) closePrompt(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [state, promptState, closeConfirm, closePrompt]);

  if (!state && !promptState) return null;

  const isDanger = state?.danger;

  return (
    <>
      {state && (
        <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={state.title || t('dialogConfirmTitle')}>
          <div className={`confirm-dialog ${isDanger ? 'is-danger' : ''}`}>
            <div className="confirm-header">
              <h2 className="confirm-title">{state.title || t('dialogConfirmTitle')}</h2>
            </div>
            <div className="confirm-body">
              <p className="confirm-description">{state.message}</p>
            </div>
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-btn confirm-btn--deny"
                onClick={() => closeConfirm(false)}
                autoFocus={!isDanger}
              >
                {state.cancelLabel || t('cancel')}
              </button>
              <button
                type="button"
                className="confirm-btn confirm-btn--allow"
                onClick={() => closeConfirm(true)}
                autoFocus={Boolean(isDanger)}
              >
                {state.confirmLabel || t('confirm')}
              </button>
            </div>
          </div>
        </div>
      )}

      {promptState && (
        <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={promptState.title || t('dialogPromptTitle')}>
          <form
            className="confirm-dialog"
            onSubmit={(e) => {
              e.preventDefault();
              closePrompt(promptState.value);
            }}
          >
            <div className="confirm-header">
              <h2 className="confirm-title">{promptState.title || t('dialogPromptTitle')}</h2>
            </div>
            <div className="confirm-body">
              {promptState.message && <p className="confirm-description">{promptState.message}</p>}
              <label className="log-label">
                {promptState.label}
                <input
                  ref={inputRef}
                  className="dice-input"
                  type="text"
                  value={promptState.value}
                  onChange={(e) => setPromptState((s) => s ? { ...s, value: e.target.value } : s)}
                />
              </label>
            </div>
            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-btn confirm-btn--deny"
                onClick={() => closePrompt(null)}
              >
                {promptState.cancelLabel || t('cancel')}
              </button>
              <button
                type="submit"
                className="confirm-btn confirm-btn--allow"
              >
                {promptState.confirmLabel || t('ok')}
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}

export default ConfirmDialogHost;

/**
 * Promise-basierter Ersatz für window.confirm.
 * @param {{ title?: string, message: string, confirmLabel?: string, cancelLabel?: string, danger?: boolean }} opts
 * @returns {Promise<boolean>}
 */
export function confirmDialog(opts) {
  if (!window.__schirmwerkConfirm) {
    // Fallback (z.B. in Tests)
    return Promise.resolve(window.confirm(opts?.message || ''));
  }
  return window.__schirmwerkConfirm(opts || {});
}

/**
 * Promise-basierter Ersatz für window.prompt.
 * @param {{ title?: string, message?: string, label?: string, defaultValue?: string, confirmLabel?: string, cancelLabel?: string }} opts
 * @returns {Promise<string|null>}
 */
export function promptDialog(opts) {
  if (!window.__schirmwerkPrompt) {
    const result = window.prompt(opts?.label || opts?.message || '');
    return Promise.resolve(result);
  }
  return window.__schirmwerkPrompt(opts || {});
}
