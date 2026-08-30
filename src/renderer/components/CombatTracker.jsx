import React, { useState, useEffect, useCallback, useRef } from 'react';
import { rollDie as rollD10 } from '../../shared/dice.js';
import '../styles/combat.css';

const STATUS_EFFECTS = ['Vergiftet', 'Betäubt', 'Blutend', 'Verlangsamt', 'Geblendet'];
const STATUS_ICONS = { Vergiftet: '☠️', Betäubt: '💫', Blutend: '🩸', Verlangsamt: '🐢', Geblendet: '👁️' };
const STATUS_DESCRIPTIONS = {
  Vergiftet: 'Erleidet zu Beginn jedes Zuges 1W4 Schaden (Stacks erhöhen den Schaden).',
  Betäubt: 'Kann eine Aktion nicht ausführen, wenn nicht bestätigt (SG Würfelwurf).',
  Blutend: 'Verliert 1 LP pro Zug. Bei 3 Stacks kritische Blutung.',
  Verlangsamt: 'Bewegung halbiert. Initiative -2 pro Stack.',
  Geblendet: 'Angriffe haben Nachteil. Fernkampf nicht möglich.',
};

export default function CombatTracker({ open, onClose }) {
  const [phase, setPhase] = useState('setup'); // 'setup' | 'combat'
  const [characters, setCharacters] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [currentTurnIndex, setCurrentTurnIndex] = useState(0);
  const [round, setRound] = useState(1);
  const [combatLog, setCombatLog] = useState([]);
  const [logRoundFilter, setLogRoundFilter] = useState(1);

  // Benutzerdefinierte Buffs: werden im Combat-Log angezeigt.
  const [customBuffs, setCustomBuffs] = useState(() => {
    try {
      const stored = localStorage.getItem('schirmwerk.combatCustomBuffs');
      if (stored) return JSON.parse(stored);
    } catch { /* ignore */ }
    return [];
  });
  const [showBuffEditor, setShowBuffEditor] = useState(false);
  const [newBuffName, setNewBuffName] = useState('');
  const [newBuffDesc, setNewBuffDesc] = useState('');
  const [newBuffIcon, setNewBuffIcon] = useState('⚡');

  useEffect(() => {
    try {
      localStorage.setItem('schirmwerk.combatCustomBuffs', JSON.stringify(customBuffs));
    } catch { /* ignore */ }
  }, [customBuffs]);

  const allBuffs = [...STATUS_EFFECTS, ...customBuffs.map((b) => b.name)];
  const allIcons = { ...STATUS_ICONS, ...Object.fromEntries(customBuffs.map((b) => [b.name, b.icon || '⚡'])) };
  const allDescriptions = { ...STATUS_DESCRIPTIONS, ...Object.fromEntries(customBuffs.map((b) => [b.name, b.description || ''])) };

  const addCustomBuff = useCallback(() => {
    const name = newBuffName.trim();
    if (!name) return;
    setCustomBuffs((prev) => [...prev, { name, description: newBuffDesc.trim(), icon: newBuffIcon.trim() || '⚡' }]);
    setNewBuffName('');
    setNewBuffDesc('');
    setNewBuffIcon('⚡');
    setShowBuffEditor(false);
  }, [newBuffName, newBuffDesc, newBuffIcon]);

  const removeCustomBuff = useCallback((name) => {
    setCustomBuffs((prev) => prev.filter((b) => b.name !== name));
  }, []);

  const ipc = window?.electron?.ipc;
  const stateRef = useRef(null);

  // State serialisieren, sobald er sich ändert, in der DB speichern
  useEffect(() => {
    stateRef.current = { phase, participants, currentTurnIndex, round, combatLog };
    if (!ipc?.invoke) return;
    if (phase === 'combat' && participants.length > 0) {
      ipc.invoke('combat:save', stateRef.current).catch(() => {});
    }
  }, [phase, participants, currentTurnIndex, round, combatLog, ipc]);

  useEffect(() => {
    if (!open || !ipc?.invoke) return;
    Promise.all([
      ipc.invoke('characters:getAll').catch(() => []),
      ipc.invoke('npcs:getAll').catch(() => []),
    ]).then(([chars, npcList]) => {
      setCharacters(chars || []);
      setNpcs(npcList || []);
    });

    // Laufenden Kampf wiederherstellen
    ipc.invoke('combat:load').then((state) => {
      if (state && state.phase === 'combat' && Array.isArray(state.participants) && state.participants.length > 0) {
        setPhase('combat');
        setParticipants(state.participants);
        setCurrentTurnIndex(state.currentTurnIndex ?? 0);
        setRound(state.round ?? 1);
        setCombatLog(Array.isArray(state.combatLog) ? state.combatLog : []);
      }
    }).catch(() => {});
  }, [open, ipc]);

  const addParticipant = useCallback((entity, isPlayer) => {
    const existing = participants.find(p => p.id === entity.id && p.isPlayer === isPlayer);
    if (existing) return;
    setParticipants(prev => [...prev, {
      id: entity.id,
      isPlayer,
      name: entity.name,
      hp_current: entity.hp_current,
      hp_max: entity.hp_max,
      initiative: 0,
      statusEffects: [],
    }]);
  }, [participants]);

  const removeParticipant = useCallback((key) => {
    setParticipants(prev => prev.filter(p => `${p.isPlayer}-${p.id}` !== key));
  }, []);

  // Berechnet den Initiative-Bonus aus den Charakter-Skills.
  // Bevorzugt einen Skill namens 'Initiative', sonst den hoechsten
  // Skill-Wert in der 'Handeln'-Kategorie, sonst 0.
  const computeInitiativeBonus = useCallback((participant) => {
    const source = participant.isPlayer
      ? characters.find((c) => c.id === participant.id)
      : npcs.find((n) => n.id === participant.id);
    if (!source || !source.skills) return 0;
    const skills = source.skills;
    // 1) Direkter "Initiative"-Skill
    for (const cat of Object.values(skills)) {
      if (cat && typeof cat === 'object' && 'Initiative' in cat) {
        return Math.round(Number(cat.Initiative) / 10);
      }
    }
    // 2) Hoechster Wert in Handeln
    const handeln = skills.Handeln || skills['Handeln'];
    if (handeln && typeof handeln === 'object') {
      let max = 0;
      for (const v of Object.values(handeln)) {
        const n = Number(v);
        if (Number.isFinite(n) && n > max) max = n;
      }
      if (max > 0) return Math.round(max / 10);
    }
    return 0;
  }, [characters, npcs]);

  const handleRollInitiative = useCallback((key) => {
    setParticipants((prev) => prev.map((p) => {
      if (`${p.isPlayer}-${p.id}` !== key) return p;
      const base = rollD10(10);
      const bonus = computeInitiativeBonus(p);
      return { ...p, initiative: base + bonus };
    }));
    // Log-Eintrag mit Basis + Bonus
    setParticipants((prev) => {
      const p = prev.find((x) => `${x.isPlayer}-${x.id}` === key);
      if (p) {
        const bonus = computeInitiativeBonus(p);
        const next = [...prev];
        setCombatLog((log) => [...log, `🎲 ${p.name}: Initiative ${p.initiative} (W10${bonus > 0 ? ` +${bonus}` : ''})`]);
        return next;
      }
      return prev;
    });
  }, [computeInitiativeBonus]);

  const handleSetInitiative = useCallback((key, value) => {
    setParticipants(prev => prev.map(p =>
      `${p.isPlayer}-${p.id}` === key ? { ...p, initiative: Number(value) } : p
    ));
  }, []);

  const startCombat = useCallback(() => {
    if (participants.length === 0) return;
    const sorted = [...participants].sort((a, b) => b.initiative - a.initiative);
    setParticipants(sorted);
    setCurrentTurnIndex(0);
    setRound(1);
    setCombatLog([`⚔️ Kampf beginnt! Runde 1`]);
    setLogRoundFilter(1);
    setPhase('combat');
  }, [participants]);

  const nextTurn = useCallback(() => {
    const nextIdx = (currentTurnIndex + 1) % participants.length;
    if (nextIdx === 0) {
      setRound(r => {
        const newRound = r + 1;
        setLogRoundFilter(newRound);
        setCombatLog(prev => [...prev, `--- Runde ${newRound} ---`]);
        return newRound;
      });
    }
    setCurrentTurnIndex(nextIdx);
    const next = participants[nextIdx];
    setCombatLog(prev => [...prev, `➡️ ${next?.name} ist dran`]);
  }, [currentTurnIndex, participants, round]);

  const changeHp = useCallback((key, delta) => {
    let logEntry = '';
    setParticipants(prev => prev.map(p => {
      if (`${p.isPlayer}-${p.id}` !== key) return p;
      const newHp = Math.max(0, Math.min(p.hp_max, p.hp_current + delta));
      logEntry = `${p.name}: LP ${p.hp_current} → ${newHp} (${delta > 0 ? '+' : ''}${delta})`;
      return { ...p, hp_current: newHp };
    }));
    if (logEntry) setCombatLog(prev => [...prev, logEntry]);
  }, []);

  const toggleStatus = useCallback((key, effect) => {
    setParticipants(prev => prev.map(p => {
      if (`${p.isPlayer}-${p.id}` !== key) return p;
      // Stack-Count: jeder Klick erhöht den Counter, bei 3 Klicks zurück auf 0.
      const current = p.statusEffects.filter(e => e === effect || e.startsWith(`${effect}:`)).length;
      const without = p.statusEffects.filter(e => e !== effect && !e.startsWith(`${effect}:`));
      if (current >= 3) return { ...p, statusEffects: without };
      return { ...p, statusEffects: [...without, `${effect}:${current + 1}`] };
    }));
  }, []);

  const endCombat = useCallback(async () => {
    // Persist HP changes back to DB
    if (ipc?.invoke) {
      for (const p of participants) {
        if (p.isPlayer) {
          await ipc.invoke('characters:update', { id: p.id, data: { hp_current: p.hp_current } }).catch(() => {});
        } else {
          await ipc.invoke('npcs:update', { id: p.id, data: { hp_current: p.hp_current } }).catch(() => {});
        }
      }
      await ipc.invoke('combat:clear').catch(() => {});
    }
    setPhase('setup');
    setParticipants([]);
    setRound(1);
    setCombatLog([]);
    setCurrentTurnIndex(0);
    onClose?.();
  }, [participants, ipc, onClose]);

  if (!open) return null;

  return (
    <div className="combat-overlay" role="dialog" aria-modal="true" aria-label="Kampf-Tracker">
      <div className="combat-dialog">
        <header className="combat-header">
          <div className="combat-title-row">
            <h2 className="combat-title">⚔️ Kampf-Tracker</h2>
            {phase === 'combat' && <div className="combat-round-badge">Runde {round}</div>}
          </div>
          <button type="button" className="combat-close" onClick={onClose} aria-label="Schließen">✕</button>
        </header>

        {phase === 'setup' ? (
          <div className="combat-setup">
            <div className="combat-setup-cols">
              {/* Participant selection */}
              <div className="combat-selector">
                <div className="combat-selector-title">Charaktere</div>
                {characters.map(char => (
                  <button
                    key={char.id}
                    type="button"
                    className={`combat-selector-item ${participants.find(p => p.id === char.id && p.isPlayer) ? 'is-selected' : ''}`}
                    onClick={() => participants.find(p => p.id === char.id && p.isPlayer) ? removeParticipant(`true-${char.id}`) : addParticipant(char, true)}
                  >
                    👤 {char.name} (LP {char.hp_current}/{char.hp_max})
                  </button>
                ))}
                {characters.length === 0 && <div className="combat-empty">Keine Charaktere.</div>}
              </div>

              <div className="combat-selector">
                <div className="combat-selector-title">NPCs / Gegner</div>
                {npcs.map(npc => (
                  <button
                    key={npc.id}
                    type="button"
                    className={`combat-selector-item ${participants.find(p => p.id === npc.id && !p.isPlayer) ? 'is-selected' : ''}`}
                    onClick={() => participants.find(p => p.id === npc.id && !p.isPlayer) ? removeParticipant(`false-${npc.id}`) : addParticipant(npc, false)}
                  >
                    ⚔️ {npc.name} (LP {npc.hp_current}/{npc.hp_max})
                  </button>
                ))}
                {npcs.length === 0 && <div className="combat-empty">Keine NPCs.</div>}
              </div>

              {/* Initiative */}
              <div className="combat-initiative-setup">
                <div className="combat-selector-title">Initiative</div>
                {participants.map(p => {
                  const key = `${p.isPlayer}-${p.id}`;
                  return (
                    <div key={key} className="combat-init-row">
                      <span className="combat-init-name">{p.name}</span>
                      <input
                        type="number"
                        className="combat-init-input"
                        value={p.initiative}
                        onChange={e => handleSetInitiative(key, e.target.value)}
                        min={0}
                        max={20}
                      />
                      <button type="button" className="combat-init-roll" onClick={() => handleRollInitiative(key)} title="W10 würfeln">🎲</button>
                      <button type="button" className="combat-init-remove" onClick={() => removeParticipant(key)}>✕</button>
                    </div>
                  );
                })}
                {participants.length === 0 && <div className="combat-empty">Wähle links Teilnehmer aus.</div>}
              </div>
            </div>

            <div className="combat-setup-footer">
              <button type="button" className="combat-btn" onClick={onClose}>Abbrechen</button>
              <button type="button" className="combat-btn combat-btn--primary" onClick={startCombat} disabled={participants.length === 0}>
                ⚔️ Kampf starten!
              </button>
            </div>
          </div>
        ) : (
          <div className="combat-active">
            <div className="combat-active-cols">
              {/* Initiative list */}
              <div className="combat-initiative-list">
                {participants.map((p, idx) => {
                  const key = `${p.isPlayer}-${p.id}`;
                  const isActive = idx === currentTurnIndex;
                  const hpPct = p.hp_max > 0 ? (p.hp_current / p.hp_max) * 100 : 0;
                  const hpColor = hpPct > 60 ? '#2ecc71' : hpPct > 30 ? '#f39c12' : '#e74c3c';

                  return (
                    <div key={key} className={`combat-participant ${isActive ? 'is-active' : ''} ${p.hp_current <= 0 ? 'is-dead' : ''}`}>
                      <div className="combat-participant-header">
                        <div className="combat-participant-name">
                          {isActive && <span className="combat-active-arrow">▶ </span>}
                          {p.isPlayer ? '👤' : '⚔️'} {p.name}
                          {p.hp_current <= 0 && <span className="combat-dead-badge"> ☠️ KO</span>}
                        </div>
                        <div className="combat-participant-init">Ini: {p.initiative}</div>
                      </div>

                      <div className="combat-hp-row">
                        <div className="combat-hp-bar">
                          <div className="combat-hp-fill" style={{ width: `${hpPct}%`, background: hpColor }} />
                        </div>
                        <span className="combat-hp-text">{p.hp_current}/{p.hp_max} LP</span>
                      </div>

                      <div className="combat-hp-controls">
                        <button type="button" className="combat-hp-btn combat-hp-btn--heal" onClick={() => changeHp(key, 1)} title="+1 LP">+1</button>
                        <button type="button" className="combat-hp-btn combat-hp-btn--heal" onClick={() => changeHp(key, 5)} title="+5 LP">+5</button>
                        <button type="button" className="combat-hp-btn combat-hp-btn--dmg" onClick={() => changeHp(key, -1)} title="-1 LP">-1</button>
                        <button type="button" className="combat-hp-btn combat-hp-btn--dmg" onClick={() => changeHp(key, -5)} title="-5 LP">-5</button>
                        <button type="button" className="combat-hp-btn combat-hp-btn--dmg" onClick={() => changeHp(key, -10)} title="-10 LP">-10</button>
                      </div>

                      <div className="combat-status-effects">
                        {allBuffs.map(effect => {
                          const stack = p.statusEffects.find(e => e === effect || e.startsWith(`${effect}:`));
                          const stackNum = stack && stack.includes(':') ? stack.split(':')[1] : (stack ? 1 : 0);
                          const desc = allDescriptions[effect] || '';
                          const title = stackNum > 0
                            ? `${effect} (×${stackNum}, Klick für mehr/weniger) — ${desc}`
                            : `${effect} — ${desc}`;
                          return (
                            <button
                              key={effect}
                              type="button"
                              className={`combat-status-btn ${stackNum > 0 ? 'is-active' : ''}`}
                              onClick={() => toggleStatus(key, effect)}
                              title={title}
                            >
                              {allIcons[effect] || '⚡'}
                              {stackNum > 1 && <span className="combat-status-stack">{stackNum}</span>}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          className="combat-status-btn combat-status-btn--add"
                          onClick={() => setShowBuffEditor((v) => !v)}
                          title="Eigenen Buff hinzufügen"
                          aria-label="Eigenen Buff hinzufügen"
                        >
                          +
                        </button>
                      </div>
                      {showBuffEditor && (
                        <div className="combat-buff-editor">
                          <div className="combat-buff-editor-row">
                            <input
                              type="text"
                              className="combat-input combat-buff-icon-input"
                              value={newBuffIcon}
                              onChange={(e) => setNewBuffIcon(e.target.value)}
                              placeholder="⚡"
                              maxLength={4}
                              aria-label="Buff-Icon"
                            />
                            <input
                              type="text"
                              className="combat-input"
                              value={newBuffName}
                              onChange={(e) => setNewBuffName(e.target.value)}
                              placeholder="Buff-Name"
                              aria-label="Buff-Name"
                            />
                            <button
                              type="button"
                              className="combat-btn combat-btn--primary"
                              onClick={addCustomBuff}
                              disabled={!newBuffName.trim()}
                            >
                              +
                            </button>
                          </div>
                          <input
                            type="text"
                            className="combat-input"
                            value={newBuffDesc}
                            onChange={(e) => setNewBuffDesc(e.target.value)}
                            placeholder="Beschreibung (optional)"
                            aria-label="Buff-Beschreibung"
                          />
                          {customBuffs.length > 0 && (
                            <div className="combat-buff-list">
                              <div className="combat-buff-list-title">Eigene Buffs:</div>
                              {customBuffs.map((b) => (
                                <div key={b.name} className="combat-buff-list-item">
                                  <span>{b.icon} {b.name}</span>
                                  <button
                                    type="button"
                                    className="combat-buff-remove"
                                    onClick={() => removeCustomBuff(b.name)}
                                    title="Buff entfernen"
                                    aria-label={`Buff ${b.name} entfernen`}
                                  >
                                    ✕
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Combat log */}
              <div className="combat-log">
                <div className="combat-log-title">
                  Kampf-Log
                  {combatLog.length > 0 && (() => {
                    const maxRound = round;
                    return (
                      <div className="combat-log-scrubber">
                        <span className="combat-log-scrubber-label">Runde:</span>
                        <input
                          type="range"
                          min={1}
                          max={maxRound}
                          value={logRoundFilter}
                          onChange={(e) => setLogRoundFilter(Number(e.target.value))}
                          aria-label="Kampf-Log nach Runde filtern"
                        />
                        <span className="combat-log-scrubber-value">
                          {logRoundFilter === maxRound ? `${maxRound} (aktuell)` : logRoundFilter}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="combat-log-entries">
                  {combatLog
                    .map((entry, idx) => {
                      // Runden aus dem Log-Eintrag parsen (z.B. "--- Runde 3 ---" oder "Kampf beginnt! Runde 1")
                      const roundMatch = entry.match(/Runde (\d+)/);
                      const entryRound = roundMatch ? Number(roundMatch[1]) : 1;
                      return { entry, idx, round: entryRound };
                    })
                    .filter(({ round }) => round <= logRoundFilter)
                    .map(({ entry, idx }) => (
                      <div key={idx} className="combat-log-entry">{entry}</div>
                    ))}
                </div>
              </div>
            </div>

            <div className="combat-active-footer">
              <button type="button" className="combat-btn combat-btn--danger" onClick={endCombat}>Kampf beenden & LP speichern</button>
              <button type="button" className="combat-btn combat-btn--primary" onClick={nextTurn}>
                Nächster Zug ➡
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
