import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { rollDie, rollFormula as parseAndRollFormula, evaluateW100Detailed, kritischeBereiche } from '../../shared/dice.js';
import { patzerFolge } from '../../shared/patzer.js';
import { exportDiceLog, openPrintableHtml } from '../utils/export.js';
import { useT } from '../hooks/useT.js';
import RandomTablesCard from './RandomTablesCard.jsx';
import GruppenprobeKarte from './GruppenprobeKarte.jsx';
import NamenKarte from './NamenKarte.jsx';
import '../styles/dice.css';

export default function DiceTab() {
  const t = useT();
  const [skill, setSkill] = useState(50);
  // Würfe auf Begabungen haben keinen kritischen Erfolgsbereich (Regelwerk S. 20).
  const [begabung, setBegabung] = useState(false);
  const [lastRoll, setLastRoll] = useState(null);
  const [formulaInput, setFormulaInput] = useState('');

  // Geclemmter Skill-Wert (1-100) als useMemo, damit handleRoll
  // und andere Callbacks ihn ohne TDZ-Fehler nutzen können.
  const clampedSkill = useMemo(() => {
    const n = Number(skill);
    if (!Number.isFinite(n)) return 50;
    return Math.min(100, Math.max(1, Math.round(n)));
  }, [skill]);
  const [formulaResult, setFormulaResult] = useState(null);
  const [formulaError, setFormulaError] = useState('');
  const [diceLog, setDiceLog] = useState([]);

  // Beim Mount: Log aus DB laden, dann bei jedem Würfeln neu laden
  const reloadLog = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    const entries = await api.invoke('diceLog:list', { limit: 30 }).catch(() => []);
    setDiceLog(Array.isArray(entries) ? entries : []);
  }, []);

  // Initiales Laden aus der DB: reloadLog ist async und setzt den State erst
  // nach dem await, also entsteht hier kein kaskadierender Render. Die Regel
  // kann nicht durch die async-Grenze schauen.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reloadLog(); }, [reloadLog]);

  // Auf Undo-Event reagieren: Log neu laden
  useEffect(() => {
    const handler = () => reloadLog();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [reloadLog]);

  const handleRoll = useCallback((sides) => {
    const value = rollDie(sides);
    const rolledAt = Date.now();
    setLastRoll({ sides, value, rolledAt });
    if (sides === 100) {
      const outcome = evaluateW100Detailed(value, clampedSkill, { begabung });
      // Kritischer Misserfolg: eine Folge dazu. Ohne Skill ist die Begabung unbekannt,
      // gezogen wird aus allen dreien (eigene Patzer-Tabellen zuerst).
      if (outcome.kind === 'criticalFailure') {
        window?.electron?.ipc?.invoke('randomTables:getAll').catch(() => [])
          .then((tabellen) => setLastRoll((r) => (r?.rolledAt === rolledAt ? { ...r, patzer: patzerFolge(null, Array.isArray(tabellen) ? tabellen : []) } : r)));
      }
      window?.electron?.ipc?.invoke('diceLog:append', {
        roll_result: value,
        formula: 'W100',
        outcome: outcome.label,
        skill_value: clampedSkill,
      }).then(reloadLog).catch(() => {});
    }
  }, [clampedSkill, begabung, reloadLog]);

  const handleFormulaRoll = useCallback(() => {
    const clean = formulaInput.trim();
    if (!clean) return;
    try {
      const result = parseAndRollFormula(clean);
      setFormulaError('');
      setFormulaResult({ ...result, rolledAt: Date.now() });
      window?.electron?.ipc?.invoke('diceLog:append', {
        roll_result: result.total,
        formula: result.formula,
        outcome: `Summe ${result.total}`,
        hidden: 1,
      }).then(reloadLog).catch(() => {});
    } catch (err) {
      // Fehler sichtbar machen statt stumm zu schlucken: der Nutzer sah
      // sonst bei einer ungültigen Formel einfach gar keine Reaktion.
      setFormulaError(err?.code === 'UNGUELTIG' ? t('diceFormulaInvalid') : String(err?.message ?? err));
      setFormulaResult(null);
    }
  }, [formulaInput, reloadLog, t]);

  const handleFormulaKeyDown = useCallback((e) => {
    if (e.key === 'Enter') handleFormulaRoll();
  }, [handleFormulaRoll]);

  const evaluation = useMemo(() => {
    if (!lastRoll || lastRoll.sides !== 100) return null;
    return evaluateW100Detailed(lastRoll.value, clampedSkill, { begabung });
  }, [clampedSkill, begabung, lastRoll]);
  const bereiche = kritischeBereiche(clampedSkill, { begabung });

  return (
    <section className="tab-page">
      <header className="tab-page-header">
        <h1 className="tab-page-title">{t('tabDice')}</h1>
        <p className="tab-page-subtitle">
          {t('diceSubtitle')}
        </p>
      </header>

      <div className="dice-grid">
        <section className="dice-card">
          <div className="dice-card-header">
            <div className="dice-card-title">{t('diceInstantTitle')}</div>
            <div className="dice-card-subtitle">
              {t('diceInstantSubtitle')}
            </div>
          </div>

          <div className="dice-actions dice-actions--extended">
            <button type="button" className="dice-button" onClick={() => handleRoll(100)}>W100</button>
            {/* Das Regelwerk arbeitet nur mit W10 und W100; andere Würfel gehen über die Formel. */}
            <button type="button" className="dice-button" onClick={() => handleRoll(10)}>W10</button>
          </div>
        </section>

        <section className="dice-card">
          <div className="dice-card-header">
            <div className="dice-card-title">{t('diceProbeTitle')}</div>
            <div className="dice-card-subtitle">{t('diceProbeSubtitle')}</div>
          </div>

          <div className="dice-form-row">
            <label className="dice-label" htmlFor="skillValue">
              {t('diceSkillValue')}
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

          <label className="dice-form-row dice-begabung">
            <input type="checkbox" checked={begabung} onChange={(e) => setBegabung(e.target.checked)} />
            {t('diceBegabung')}
          </label>

          <div className="dice-hint">
            {begabung
              ? t('diceHintBegabung', { misserfolg: bereiche.misserfolgAb })
              : t('diceHint', { erfolg: bereiche.erfolgBis, misserfolg: bereiche.misserfolgAb })}
          </div>
        </section>

        <section className="dice-card dice-formula-card">
          <div className="dice-card-header">
            <div className="dice-card-title">{t('diceFormulaTitle')}</div>
            <div className="dice-card-subtitle">{t('diceFormulaSubtitle')}</div>
          </div>

          <div className="dice-formula-row">
            <input
              className="dice-input dice-input--formula"
              type="text"
              placeholder={t('placeholderDiceFormula')}
              value={formulaInput}
              onChange={e => setFormulaInput(e.target.value)}
              onKeyDown={handleFormulaKeyDown}
            />
            <button type="button" className="dice-button dice-button--formula" onClick={handleFormulaRoll}>
              {t('diceRollButton')}
            </button>
          </div>

          {formulaError && (
            <div className="dice-formula-error" role="alert">{formulaError}</div>
          )}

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

        <GruppenprobeKarte onRolled={reloadLog} />

        <RandomTablesCard onRolled={reloadLog} />

        <NamenKarte />

        <section className="dice-result-card">
          <div className="dice-result-header">
            <div className="dice-card-title">{t('diceResultTitle')}</div>
            {lastRoll ? (
              <div className="dice-card-subtitle">
                {t('diceLastRoll')} <span className="dice-mono">W{lastRoll.sides}</span>
              </div>
            ) : (
              <div className="dice-card-subtitle">{t('noRolls')}</div>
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
              {evaluation.kind === 'criticalFailure' && lastRoll?.patzer && (
                <div className="dice-patzer">{t('fumbleConsequence', { folge: lastRoll.patzer })}</div>
              )}
            </div>
          ) : lastRoll?.sides === 100 ? (
            <div className="dice-result-label">
              <div className="dice-result-label-text">{t('diceSkillUsed', { n: clampedSkill })}</div>
              <div className="dice-result-label-detail">{t('diceReRollHint')}</div>
            </div>
          ) : (
            <div className="dice-result-label">
              <div className="dice-result-label-text">{t('diceTip')}</div>
              <div className="dice-result-label-detail">{t('diceUseW100')}</div>
            </div>
          )}
        </section>

        <section className="dice-card dice-log-card">
          <div className="dice-card-header">
            <div className="dice-card-title">{t('diceLogCardTitle')}</div>
            <div className="dice-card-subtitle">
              {t('diceLogSubtitle', { n: diceLog.length })}
              {diceLog.length > 0 && (
                <>
                  <button
                    type="button"
                    className="dice-button dice-button--small"
                    style={{ marginLeft: 'var(--space-sm)' }}
                    onClick={() => openPrintableHtml(exportDiceLog(diceLog))}
                  >
                    🖨 {t('print')}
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
                    {t('diceClear')}
                  </button>
                </>
              )}
            </div>
          </div>
          <div className="dice-log-list">
            {diceLog.length === 0 && <div className="dice-empty">{t('noRolls')}</div>}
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
