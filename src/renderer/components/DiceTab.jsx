import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rollDie, rollFormula as parseAndRollFormula, evaluateW100Detailed } from '../../shared/dice.js';
import { exportDiceLog, openPrintableHtml } from '../utils/export.js';
import '../styles/dice.css';

export default function DiceTab() {
  const [skill, setSkill] = useState(50);
  const [lastRoll, setLastRoll] = useState(null);
  const [formulaInput, setFormulaInput] = useState('');
  const [formulaResult, setFormulaResult] = useState(null);
  const [diceLog, setDiceLog] = useState([]);

  // Beim Mount: Log aus DB laden, dann bei jedem Würfeln neu laden
  const reloadLog = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    const entries = await api.invoke('diceLog:list', { limit: 30 }).catch(() => []);
    setDiceLog(Array.isArray(entries) ? entries : []);
  }, []);

  useEffect(() => { reloadLog(); }, [reloadLog]);

  // Auf Undo-Event reagieren: Log neu laden
  useEffect(() => {
    const handler = () => reloadLog();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [reloadLog]);

  const handleRoll = useCallback((sides) => {
    const value = rollDie(sides);
    setLastRoll({ sides, value, rolledAt: Date.now() });
    if (sides === 100) {
      const outcome = evaluateW100Detailed(value, clampedSkill);
      window?.electron?.ipc?.invoke('diceLog:append', {
        roll_result: value,
        formula: 'W100',
        outcome: outcome.label,
        skill_value: clampedSkill,
      }).then(reloadLog).catch(() => {});
    }
  }, [clampedSkill, reloadLog]);

  const handleFormulaRoll = useCallback(() => {
    const clean = formulaInput.trim();
    if (!clean) return;
    try {
      const result = parseAndRollFormula(clean);
      if (result.results.length === 0) return;
      setFormulaResult({ ...result, rolledAt: Date.now() });
      window?.electron?.ipc?.invoke('diceLog:append', {
        roll_result: result.total,
        formula: result.formula,
        outcome: `Summe ${result.total}`,
        hidden: 1,
      }).then(reloadLog).catch(() => {});
    } catch {}
  }, [formulaInput, reloadLog]);

  const handleFormulaKeyDown = useCallback((e) => {
    if (e.key === 'Enter') handleFormulaRoll();
  }, [handleFormulaRoll]);

  const clampedSkill = useMemo(() => {
    const n = Number(skill);
    if (!Number.isFinite(n)) return 50;
    return Math.min(100, Math.max(1, Math.round(n)));
  }, [skill]);

  const evaluation = useMemo(() => {
    if (!lastRoll || lastRoll.sides !== 100) return null;
    return evaluateW100Detailed(lastRoll.value, clampedSkill);
  }, [clampedSkill, lastRoll]);

  return (
    <section className="tab-page">
      <header className="tab-page-header">
        <h1 className="tab-page-title">🎲 Würfel</h1>
        <p className="tab-page-subtitle">
          Würfelwürfe und Proben nach HTBAH-Regeln (W100 inkl. Erfolgs- und Pasch-Auswertung).
        </p>
      </header>

      <div className="dice-grid">
        <section className="dice-card">
          <div className="dice-card-header">
            <div className="dice-card-title">Würfel</div>
            <div className="dice-card-subtitle">
              Sofort würfeln (Zufallszahl via <span className="dice-mono">Math.random()</span>)
            </div>
          </div>

          <div className="dice-actions dice-actions--extended">
            <button type="button" className="dice-button" onClick={() => handleRoll(100)}>W100</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(20)}>W20</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(12)}>W12</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(10)}>W10</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(8)}>W8</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(6)}>W6</button>
            <button type="button" className="dice-button" onClick={() => handleRoll(4)}>W4</button>
          </div>
        </section>

        <section className="dice-card">
          <div className="dice-card-header">
            <div className="dice-card-title">Probe (W100)</div>
            <div className="dice-card-subtitle">Erfolg bei Wurf ≤ Skill-Wert</div>
          </div>

          <div className="dice-form-row">
            <label className="dice-label" htmlFor="skillValue">
              Skill-Wert (1–100)
            </label>
            <input
              id="skillValue"
              className="dice-input"
              inputMode="numeric"
              type="number"
              min={1}
              max={100}
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
            />
          </div>

          <div className="dice-hint">
            Kritisch bei <span className="dice-mono">Pasch</span> (11, 22, 33 …) – je nach Erfolg oder Misserfolg.
          </div>
        </section>

        <section className="dice-card dice-formula-card">
          <div className="dice-card-header">
            <div className="dice-card-title">Würfelformel</div>
            <div className="dice-card-subtitle">z.B. <span className="dice-mono">3W6+5</span>, <span className="dice-mono">2W10-2</span></div>
          </div>

          <div className="dice-formula-row">
            <input
              className="dice-input dice-input--formula"
              type="text"
              placeholder="3W6+5"
              value={formulaInput}
              onChange={e => setFormulaInput(e.target.value)}
              onKeyDown={handleFormulaKeyDown}
            />
            <button type="button" className="dice-button dice-button--formula" onClick={handleFormulaRoll}>
              Würfeln
            </button>
          </div>

          {formulaResult && (
            <div className="dice-formula-result" key={formulaResult.rolledAt}>
              <div className="dice-formula-rolls">
                {formulaResult.results.map((r, i) => (
                  <span key={i} className="dice-formula-die">W{r.sides}→{r.roll}</span>
                ))}
                {formulaResult.modifier !== 0 && (
                  <span className="dice-formula-mod">{formulaResult.modifier > 0 ? '+' : ''}{formulaResult.modifier}</span>
                )}
              </div>
              <div className="dice-formula-total">= {formulaResult.total}</div>
            </div>
          )}
        </section>

        <section className="dice-result-card">
          <div className="dice-result-header">
            <div className="dice-card-title">Ergebnis</div>
            {lastRoll ? (
              <div className="dice-card-subtitle">
                Letzter Wurf: <span className="dice-mono">W{lastRoll.sides}</span>
              </div>
            ) : (
              <div className="dice-card-subtitle">Noch kein Wurf.</div>
            )}
          </div>

          <div
            className={[
              'dice-result-number',
              evaluation ? `is-${evaluation.kind}` : '',
              lastRoll ? `is-rolled` : '',
            ]
              .filter(Boolean)
              .join(' ')}
            key={lastRoll?.rolledAt ?? 'empty'}
          >
            {lastRoll?.value ?? '—'}
          </div>

          {evaluation ? (
            <div className={`dice-result-label is-${evaluation.kind}`}>
              <div className="dice-result-label-text">{evaluation.label}</div>
              <div className="dice-result-label-detail">{evaluation.detail}</div>
            </div>
          ) : lastRoll?.sides === 100 ? (
            <div className="dice-result-label">
              <div className="dice-result-label-text">Skill-Wert wird verwendet: {clampedSkill}</div>
              <div className="dice-result-label-detail">Würfle erneut mit W100, um auszuwerten.</div>
            </div>
          ) : (
            <div className="dice-result-label">
              <div className="dice-result-label-text">Tipp</div>
              <div className="dice-result-label-detail">Für eine Probe nutze W100.</div>
            </div>
          )}
        </section>

        <section className="dice-card dice-log-card">
          <div className="dice-card-header">
            <div className="dice-card-title">Würfel-Log</div>
            <div className="dice-card-subtitle">
              Letzte Würfe dieser Kampagne
              {diceLog.length > 0 && (
                <>
                  <button
                    type="button"
                    className="dice-button dice-button--small"
                    style={{ marginLeft: 'var(--space-sm)' }}
                    onClick={() => openPrintableHtml(exportDiceLog(diceLog))}
                  >
                    🖨 Drucken
                  </button>
                  <button
                    type="button"
                    className="dice-button dice-button--small"
                    style={{ marginLeft: 'var(--space-sm)' }}
                    onClick={async () => {
                      await window?.electron?.ipc?.invoke('diceLog:clear');
                      reloadLog();
                    }}
                  >
                    Leeren
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="dice-log-list">
            {diceLog.length === 0 && <div className="dice-empty">Noch keine Würfe protokolliert.</div>}
            {diceLog.map((e) => (
              <div key={e.id} className={`dice-log-entry ${e.hidden ? 'is-hidden' : ''}`}>
                <span className="dice-log-time">{new Date(e.timestamp + 'Z').toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
                <span className="dice-log-formula">{e.formula}</span>
                <span className="dice-log-result">= {e.roll_result}</span>
                <span className="dice-log-outcome">{e.outcome}</span>
                {e.character_name && <span className="dice-log-character">({e.character_name}{e.skill_name ? ` · ${e.skill_name}` : ''})</span>}
              </div>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
