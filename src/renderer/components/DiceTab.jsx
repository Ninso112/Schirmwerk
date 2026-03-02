import React, { useCallback, useMemo, useState } from 'react';

export default function DiceTab() {
  const [skill, setSkill] = useState(50);
  const [lastRoll, setLastRoll] = useState(null); // { sides: number, value: number, rolledAt: number }

  const rollDie = useCallback((sides) => Math.floor(Math.random() * sides) + 1, []);

  const handleRoll = useCallback(
    (sides) => {
      const value = rollDie(sides);
      setLastRoll({ sides, value, rolledAt: Date.now() });
    },
    [rollDie],
  );

  const clampedSkill = useMemo(() => {
    const n = Number(skill);
    if (!Number.isFinite(n)) return 50;
    return Math.min(100, Math.max(1, Math.round(n)));
  }, [skill]);

  const evaluation = useMemo(() => {
    if (!lastRoll || lastRoll.sides !== 100) return null;

    const roll = lastRoll.value;
    const isPasch = roll <= 99 && roll % 11 === 0; // 11,22,...,99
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

          <div className="dice-actions">
            <button type="button" className="dice-button" onClick={() => handleRoll(100)}>
              W100
            </button>
            <button type="button" className="dice-button" onClick={() => handleRoll(20)}>
              W20
            </button>
            <button type="button" className="dice-button" onClick={() => handleRoll(10)}>
              W10
            </button>
            <button type="button" className="dice-button" onClick={() => handleRoll(6)}>
              W6
            </button>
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

