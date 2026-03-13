import React, { useCallback, useMemo, useState } from 'react';

// Formel-Parser: "3W6+5", "2W10-2", "W100"
function parseAndRollFormula(formula) {
  const clean = formula.replace(/\s/g, '').toUpperCase().replace(/D/g, 'W');
  const results = [];
  let total = 0;

  const diceRegex = /(\d*)W(\d+)/g;
  let match;
  while ((match = diceRegex.exec(clean)) !== null) {
    const count = parseInt(match[1] || '1', 10);
    const sides = parseInt(match[2], 10);
    for (let i = 0; i < count; i++) {
      const roll = Math.floor(Math.random() * sides) + 1;
      results.push({ sides, roll });
      total += roll;
    }
  }

  const modMatch = clean.match(/[+-]\d+$/);
  const modifier = modMatch ? parseInt(modMatch[0], 10) : 0;
  total += modifier;

  return { formula, results, modifier, total };
}

export default function DiceTab() {
  const [skill, setSkill] = useState(50);
  const [lastRoll, setLastRoll] = useState(null);
  const [formulaInput, setFormulaInput] = useState('');
  const [formulaResult, setFormulaResult] = useState(null);

  const rollDie = useCallback((sides) => Math.floor(Math.random() * sides) + 1, []);

  const handleRoll = useCallback(
    (sides) => {
      const value = rollDie(sides);
      setLastRoll({ sides, value, rolledAt: Date.now() });
    },
    [rollDie],
  );

  const handleFormulaRoll = useCallback(() => {
    const clean = formulaInput.trim();
    if (!clean) return;
    try {
      const result = parseAndRollFormula(clean);
      if (result.results.length === 0) return;
      setFormulaResult({ ...result, rolledAt: Date.now() });
    } catch {}
  }, [formulaInput]);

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

    const roll = lastRoll.value;
    const isPasch = roll <= 99 && roll % 11 === 0;
    const isSuccess = roll <= clampedSkill;

    if (isPasch && isSuccess) {
      return { kind: 'criticalSuccess', label: 'Kritischer Erfolg!', detail: `${roll} ≤ ${clampedSkill}` };
    }
    if (isPasch && !isSuccess) {
      return { kind: 'criticalFailure', label: 'Kritischer Misserfolg!', detail: `${roll} > ${clampedSkill}` };
    }
    if (isSuccess) {
      return { kind: 'success', label: 'Erfolg!', detail: `${roll} ≤ ${clampedSkill}` };
    }
    return { kind: 'failure', label: 'Misserfolg!', detail: `${roll} > ${clampedSkill}` };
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
      </div>
    </section>
  );
}
