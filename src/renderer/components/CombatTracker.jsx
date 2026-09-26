import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useT } from '../hooks/useT.js';
import { enumKey } from '../../shared/uiStrings.js';
import { rollDie as rollD10 } from '../../shared/dice.js';
import { moralAnlass, moralProbe } from '../../shared/moral.js';
import { computeInitiativeBonus, laufeEffekteAb, ohneEffekt, gruppenName, verschiebeTeilnehmer, schiebeZugAuf, aendereLp } from '../utils/combat.js';
import { showToast } from '../hooks/useToast.js';
import BeuteSchritt from './BeuteSchritt.jsx';
import '../styles/combat.css';

const STATUS_EFFECTS = ['Vergiftet', 'Betäubt', 'Blutend', 'Verlangsamt', 'Geblendet', 'Bewusstlos'];
// Typografische Zeichen statt Emoji — wie im Rest der Oberflaeche.
// Sie skalieren mit der Schrift und sehen auf jedem System gleich aus.
const STATUS_ICONS = {
  Vergiftet: '†', Betäubt: '∗', Blutend: '•', Verlangsamt: '≡', Geblendet: '◌', Bewusstlos: 'z',
};
const BUFF_STANDARD_ICON = '◆';
// Wählbare Dauer neuer Effekte in Runden; 0 = bis man ihn abschaltet.
const DAUER_OPTIONEN = [0, 1, 2, 3, 5, 10];
// Das Grundregelwerk kennt diese Zustände nicht (ausser Bewusstlosigkeit)
// und würfelt nur mit W10 und W100 — die Folgen legt die Spielleitung fest.
// Vorher standen hier erfundene Regeln wie "1W4 Schaden je Zug".
const STATUS_DESCRIPTIONS = {
  Vergiftet: 'Verliert Lebenspunkte, bis das Gift behandelt ist. Wie viele (in W10), legt die Spielleitung fest.',
  Betäubt: 'Kann nicht oder nur eingeschränkt handeln — nach Ermessen der Spielleitung.',
  Blutend: 'Verliert Lebenspunkte, bis die Wunde versorgt ist. Wie viele (in W10), legt die Spielleitung fest.',
  Verlangsamt: 'Bewegt sich langsamer; die Spielleitung kann Mali auf Proben geben.',
  Geblendet: 'Sieht nichts; Proben, die Sicht brauchen, erschwert die Spielleitung.',
  Bewusstlos: 'Handlungsunfähig, kann weder parieren noch angreifen, braucht medizinische Hilfe. Regelwerk: unter 10 LP oder mehr als 60 LP Verlust auf einmal.',
};

/**
 * Log-Einträge tragen ihre Runde als Feld. Vorher wurde sie beim Rendern
 * per /Runde (\d+)/ aus dem Anzeigetext zurückgelesen — Einträge ohne das
 * Wort "Runde" (LP-Änderungen, Zugwechsel) galten damit alle als Runde 1
 * und der Runden-Regler filterte sie nie weg. In der englischen Fassung
 * hätte die Regex ohnehin nie gegriffen.
 * Nimmt gespeicherte Kämpfe im alten Format (reine Strings) mit.
 */
function normalisiereLog(roh) {
  if (!Array.isArray(roh)) return [];
  return roh.map((e) => {
    if (typeof e === 'string') {
      const treffer = e.match(/(?:Runde|Round) (\d+)/);
      return { text: e, round: treffer ? Number(treffer[1]) : 1 };
    }
    return { text: String(e?.text ?? ''), round: Number(e?.round) || 1 };
  });
}

export default function CombatTracker({ open, onClose, preselectNpcIds }) {
  const t = useT();
  const [phase, setPhase] = useState('setup'); // 'setup' | 'combat' | 'beute'
  const [characters, setCharacters] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [participants, setParticipants] = useState([]);
  const [currentTurnIndex, setCurrentTurnIndex] = useState(0);
  const [round, setRound] = useState(1);
  const [combatLog, setCombatLog] = useState([]);
  // Vorgeschlagene Moral-Probe der Gegner ({grund, wert}) oder null.
  const [moral, setMoral] = useState(null);
  const [logRoundFilter, setLogRoundFilter] = useState(1);
  const [neueDauer, setNeueDauer] = useState(0);
  // Gleiche Gegner ("Ork-Späher 1/2/3") würfeln einmal für alle.
  const [gruppenInitiative, setGruppenInitiative] = useState(true);
  // Ausgewählte Teilnehmer für Schaden/Heilung auf einmal (Flächenschaden).
  const [auswahl, setAuswahl] = useState(() => new Set());
  const [sammelWert, setSammelWert] = useState(5);

  // Benutzerdefinierte Buffs: werden im Combat-Log angezeigt.
  const [customBuffs, setCustomBuffs] = useState(() => {
    try {
      const stored = localStorage.getItem('schirmwerk.combatCustomBuffs');
      const parsed = stored ? JSON.parse(stored) : null;
      // Auf Array prüfen: manipulierter oder veralteter localStorage-Inhalt
      // hätte sonst beim ersten .map() die ganze Komponente abstürzen lassen.
      if (Array.isArray(parsed)) {
        return parsed.filter((b) => b && typeof b.name === 'string' && b.name.trim());
      }
    } catch { /* unlesbarer Eintrag: mit leerer Liste starten */ }
    return [];
  });
  const [showBuffEditor, setShowBuffEditor] = useState(false);
  const [newBuffName, setNewBuffName] = useState('');
  const [newBuffDesc, setNewBuffDesc] = useState('');
  const [newBuffIcon, setNewBuffIcon] = useState(BUFF_STANDARD_ICON);

  useEffect(() => {
    try {
      localStorage.setItem('schirmwerk.combatCustomBuffs', JSON.stringify(customBuffs));
    } catch { /* ignore */ }
  }, [customBuffs]);

  const allBuffs = [...STATUS_EFFECTS, ...customBuffs.map((b) => b.name)];
  const allIcons = { ...STATUS_ICONS, ...Object.fromEntries(customBuffs.map((b) => [b.name, b.icon || BUFF_STANDARD_ICON])) };
  const allDescriptions = { ...STATUS_DESCRIPTIONS, ...Object.fromEntries(customBuffs.map((b) => [b.name, b.description || ''])) };

  const addCustomBuff = useCallback(() => {
    const name = newBuffName.trim();
    if (!name) return;
    setCustomBuffs((prev) => [...prev, { name, description: newBuffDesc.trim(), icon: newBuffIcon.trim() || BUFF_STANDARD_ICON }]);
    setNewBuffName('');
    setNewBuffDesc('');
    setNewBuffIcon(BUFF_STANDARD_ICON);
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
    // Erst den laufenden Kampf wiederherstellen, dann die Gegner aus dem
    // Encounter anhängen. Vorher liefen beide parallel: kam die
    // Wiederherstellung zuletzt an, verschwanden die Verstärkungen wieder.
    Promise.all([
      ipc.invoke('characters:getAll').catch(() => []),
      ipc.invoke('npcs:getAll').catch(() => []),
      ipc.invoke('combat:load').catch(() => null),
    ]).then(([chars, npcList, state]) => {
      setCharacters(chars || []);
      setNpcs(npcList || []);

      if (state && state.phase === 'combat' && Array.isArray(state.participants) && state.participants.length > 0) {
        setPhase('combat');
        setParticipants(state.participants);
        setCurrentTurnIndex(state.currentTurnIndex ?? 0);
        setRound(state.round ?? 1);
        // Log-Filter mitziehen, sonst zeigt der wiederhergestellte Kampf
        // den Log von Runde 1 statt der tatsächlich laufenden Runde.
        setLogRoundFilter(state.round ?? 1);
        setCombatLog(normalisiereLog(state.combatLog));
      }

      // Aus dem Bestiarium gebauter Encounter: die Gegner stehen schon in
      // der Datenbank und sollen gleich als Teilnehmer dastehen, statt
      // einzeln aus der Liste geklickt zu werden.
      if (Array.isArray(preselectNpcIds) && preselectNpcIds.length > 0) {
        const gesucht = new Set(preselectNpcIds.map(String));
        const neue = (npcList || [])
          .filter((n) => gesucht.has(String(n.id)))
          .map((n) => ({
            id: n.id, isPlayer: false, name: n.name,
            hp_current: n.hp_current, hp_max: n.hp_max,
            initiative: 0, statusEffects: [],
          }));
        if (neue.length > 0) {
          setParticipants((prev) => {
            const vorhanden = new Set(prev.map((p) => `${p.isPlayer}-${p.id}`));
            return [...prev, ...neue.filter((n) => !vorhanden.has(`false-${n.id}`))];
          });
        }
      }
    });
  }, [open, ipc, preselectNpcIds]);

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

  // Wurf und Log-Eintrag werden bewusst vor dem State-Update berechnet.
  // State-Updater müssen frei von Seiteneffekten sein — im StrictMode
  // laufen sie doppelt, wodurch der Log-Eintrag vorher zweimal entstand
  // und der Würfel zweimal geworfen wurde.
  const handleRollInitiative = useCallback((key) => {
    const participant = participants.find((p) => `${p.isPlayer}-${p.id}` === key);
    if (!participant) return;

    const bonus = computeInitiativeBonus(participant, characters, npcs);
    const total = rollD10(10) + bonus;
    // Gruppe: alle gleichen Gegner bekommen denselben Wurf.
    const gruppe = gruppenInitiative ? gruppenName(participant) : null;
    const betrifft = (p) => `${p.isPlayer}-${p.id}` === key || (gruppe !== null && gruppenName(p) === gruppe);

    setParticipants((prev) => prev.map((p) => (betrifft(p) ? { ...p, initiative: total } : p)));
    setCombatLog((log) => [...log, {
      text: t('combatLogInitiative', {
        name: gruppe && participants.filter(betrifft).length > 1 ? t('combatGroup', { name: gruppe }) : participant.name,
        total,
        bonus: bonus > 0 ? ` +${bonus}` : '',
      }),
      round,
    }]);
  }, [participants, characters, npcs, round, t, gruppenInitiative]);

  /**
   * Alle würfeln; eine Gruppe dabei nur einmal. `nurGegner`: die Spieler
   * würfeln selbst und tippen ihre Werte ein, die App würfelt den Rest.
   */
  const handleRollAll = useCallback((nurGegner = false) => {
    const neu = new Map();
    const eintraege = [];
    for (const p of participants) {
      if (nurGegner && p.isPlayer) continue;
      const key = `${p.isPlayer}-${p.id}`;
      const gruppe = gruppenInitiative ? gruppenName(p) : null;
      const schonGewuerfelt = gruppe !== null && participants.some((q) => neu.has(`${q.isPlayer}-${q.id}`) && gruppenName(q) === gruppe);
      if (schonGewuerfelt) {
        const vorbild = participants.find((q) => neu.has(`${q.isPlayer}-${q.id}`) && gruppenName(q) === gruppe);
        neu.set(key, neu.get(`${vorbild.isPlayer}-${vorbild.id}`));
        continue;
      }
      const bonus = computeInitiativeBonus(p, characters, npcs);
      const total = rollD10(10) + bonus;
      neu.set(key, total);
      eintraege.push({ text: t('combatLogInitiative', { name: p.name, total, bonus: bonus > 0 ? ` +${bonus}` : '' }), round });
    }
    setParticipants((prev) => prev.map((p) => ({ ...p, initiative: neu.get(`${p.isPlayer}-${p.id}`) ?? p.initiative })));
    setCombatLog((log) => [...log, ...eintraege]);
  }, [participants, characters, npcs, round, t, gruppenInitiative]);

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
    setCombatLog([{ text: t('combatLogStart'), round: 1 }]);
    setLogRoundFilter(1);
    setPhase('combat');
  }, [participants, t]);

  const nextTurn = useCallback(() => {
    if (participants.length === 0) return;
    const nextIdx = (currentTurnIndex + 1) % participants.length;
    const next = participants[nextIdx];

    // Alles vor den State-Updates berechnen. Ein setCombatLog INNERHALB
    // des setRound-Updaters lief im StrictMode doppelt und schrieb den
    // Rundenwechsel zweimal ins Protokoll.
    const neueRunde = nextIdx === 0 ? round + 1 : null;
    const runde = neueRunde ?? round;
    const eintraege = [
      ...(neueRunde !== null
        ? [{ text: t('combatLogRound', { round: neueRunde }), round: neueRunde }]
        : []),
      { text: t('combatLogTurn', { name: next?.name ?? '' }), round: runde },
    ];

    if (neueRunde !== null) {
      // Befristete Effekte laufen mit dem Rundenwechsel ab.
      const { participants: naechste, beendet } = laufeEffekteAb(participants);
      for (const { name, effekt } of beendet) {
        eintraege.splice(1, 0, { text: t('combatLogEffectEnds', { name, effect: t(enumKey(effekt)) }), round: neueRunde });
      }
      if (beendet.length > 0) setParticipants(naechste);
      setRound(neueRunde);
      setLogRoundFilter(neueRunde);
    }
    setCurrentTurnIndex(nextIdx);
    setCombatLog((prev) => [...prev, ...eintraege]);
  }, [currentTurnIndex, participants, round, t]);

  /** LP-Änderung auf die Teilnehmer, für die `trifft(key)` gilt — mit Regelwerk-Hinweisen. */
  const aendereLpVon = useCallback((trifft, delta) => {
    if (!Number.isFinite(delta) || delta === 0) return;
    const eintraege = [];
    const neu = participants.map((p) => {
      if (!trifft(`${p.isPlayer}-${p.id}`)) return p;
      const { p: danach, grund } = aendereLp(p, delta);
      eintraege.push({ text: t('combatLogHp', { name: p.name, from: p.hp_current, to: danach.hp_current, delta: `${delta > 0 ? '+' : ''}${delta}` }), round });
      if (grund) {
        const hinweis = t(`combatDown_${grund}`, { name: p.name });
        eintraege.push({ text: hinweis, round });
        showToast(hinweis, grund === 'tot' ? 'error' : 'info');
      }
      return danach;
    });
    const anlass = moralAnlass(participants, neu, npcs);
    if (anlass) {
      eintraege.push({ text: t(`combatMoraleDue_${anlass.grund}`), round });
      setMoral(anlass);
    }
    setParticipants(neu);
    setCombatLog((prev) => [...prev, ...eintraege]);
  }, [participants, round, t, npcs]);

  const wuerfleMoral = useCallback(() => {
    if (!moral) return;
    const { wurf, haelt, kind } = moralProbe(moral.wert, rollD10(100));
    const text = t(haelt ? 'combatMoraleHolds' : 'combatMoraleBreaks', { wurf, wert: moral.wert, ergebnis: t(`groupCheck_${kind}`) });
    setCombatLog((prev) => [...prev, { text, round }]);
    showToast(text, haelt ? 'info' : 'success');
    setMoral(null);
  }, [moral, round, t]);

  const changeHp = useCallback((key, delta) => aendereLpVon((k) => k === key, delta), [aendereLpVon]);

  /** Schaden (negativ) oder Heilung auf alle Ausgewählten auf einmal. */
  const changeHpAuswahl = useCallback((delta) => {
    if (auswahl.size === 0) return;
    aendereLpVon((k) => auswahl.has(k), delta);
  }, [auswahl, aendereLpVon]);

  const toggleAuswahl = useCallback((key) => {
    setAuswahl((alt) => {
      const naechste = new Set(alt);
      if (naechste.has(key)) naechste.delete(key); else naechste.add(key);
      return naechste;
    });
  }, []);

  const handleVerschieben = useCallback((vonKey, vorKey) => {
    const r = verschiebeTeilnehmer(participants, currentTurnIndex, vonKey, vorKey);
    setParticipants(r.participants);
    setCurrentTurnIndex(r.currentTurnIndex);
  }, [participants, currentTurnIndex]);

  const handleAufschieben = useCallback(() => {
    const r = schiebeZugAuf(participants, currentTurnIndex);
    if (!r) return;
    const wer = participants[currentTurnIndex];
    setParticipants(r.participants);
    setCombatLog((prev) => [...prev, { text: t('combatLogDelay', { name: wer.name }), round }]);
  }, [participants, currentTurnIndex, round, t]);

  const toggleStatus = useCallback((key, effect) => {
    setParticipants(prev => prev.map(p => {
      if (`${p.isPlayer}-${p.id}` !== key) return p;
      // Stapel: jeder Klick erhöht um eins, nach dem dritten ist der Effekt weg.
      // Vorher zählte hier die Zahl der passenden Einträge — und die ist
      // immer 1, weil der Stapel IN dem einen Eintrag steht ("Vergiftet:2").
      // Der Stapel blieb so bei 2 hängen, und abschalten ging gar nicht.
      const eintrag = p.statusEffects.find(e => e === effect || e.startsWith(`${effect}:`));
      const current = eintrag ? Number(eintrag.split(':')[1] || 1) : 0;
      const without = ohneEffekt(p.statusEffects, effect);
      const { [effect]: bisher, ...andereDauern } = p.effektDauer || {};
      if (current >= 3) return { ...p, statusEffects: without, effektDauer: andereDauern };
      // Neue Dauer gilt ab jetzt; ein Nachlegen verkürzt nie.
      const dauer = neueDauer > 0 ? Math.max(neueDauer, bisher || 0) : bisher;
      return {
        ...p,
        statusEffects: [...without, `${effect}:${current + 1}`],
        effektDauer: dauer ? { ...andereDauern, [effect]: dauer } : andereDauern,
      };
    }));
  }, [neueDauer]);

  const endCombat = useCallback(async () => {
    // LP-Änderungen aus dem Kampf zurück in die Datenbank schreiben
    if (ipc?.invoke) {
      // Nur geänderte LP: jeder Schreibvorgang ist ein Changelog-Eintrag,
      // und unveränderte Teilnehmer füllten das Undo-Protokoll mit Rauschen.
      for (const p of participants) {
        const quelle = (p.isPlayer ? characters : npcs).find((e) => e.id === p.id);
        if (quelle && quelle.hp_current === p.hp_current) continue;
        const kanal = p.isPlayer ? 'characters:update' : 'npcs:update';
        await ipc.invoke(kanal, { id: p.id, data: { hp_current: p.hp_current } }).catch(() => {});
      }
      await ipc.invoke('combat:clear').catch(() => {});
    }
    // Weiter zur Beute statt gleich zu schliessen.
    setPhase('beute');
    setAuswahl(new Set());
    setParticipants([]);
    setMoral(null);
    setRound(1);
    setCombatLog([]);
    setCurrentTurnIndex(0);
  }, [participants, characters, npcs, ipc]);

  // Schliessen mitten in der Beute heisst: keine Beute. Sonst stünde beim
  // nächsten Öffnen noch der alte Beute-Schritt da.
  const schliessen = useCallback(() => {
    if (phase === 'beute') setPhase('setup');
    onClose?.();
  }, [phase, onClose]);

  if (!open) return null;

  return (
    <div className="combat-overlay" role="dialog" aria-modal="true" aria-label={t('combatTracker')}>
      <div className="combat-dialog">
        <header className="combat-header">
          <div className="combat-title-row">
            <h2 className="combat-title">{t('combatTracker')}</h2>
            {phase === 'combat' && <div className="combat-round-badge">{t('combatRound', { n: round })}</div>}
          </div>
          <button type="button" className="combat-close" onClick={schliessen} aria-label={t('close')}>✕</button>
        </header>

        {phase === 'beute' ? (
          <BeuteSchritt charaktere={characters} onFertig={schliessen} />
        ) : phase === 'setup' ? (
          <div className="combat-setup">
            <div className="combat-setup-cols">
              {/* Participant selection */}
              <div className="combat-selector">
                <div className="combat-selector-title">{t('tabCharacters')}</div>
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
                {characters.length === 0 && <div className="combat-empty">{t('combatNoChars')}</div>}
              </div>

              <div className="combat-selector">
                <div className="combat-selector-title">{t('combatNpcsTitle')}</div>
                {npcs.map(npc => (
                  <button
                    key={npc.id}
                    type="button"
                    className={`combat-selector-item ${participants.find(p => p.id === npc.id && !p.isPlayer) ? 'is-selected' : ''}`}
                    onClick={() => participants.find(p => p.id === npc.id && !p.isPlayer) ? removeParticipant(`false-${npc.id}`) : addParticipant(npc, false)}
                  >
                    {npc.name} (LP {npc.hp_current}/{npc.hp_max})
                  </button>
                ))}
                {npcs.length === 0 && <div className="combat-empty">{t('combatNoNpcs')}</div>}
              </div>

              {/* Initiative */}
              <div className="combat-initiative-setup">
                <div className="combat-selector-title">{t('combatInitiative')}</div>
                {participants.length > 0 && (
                  <div className="combat-init-tools">
                    <label className="combat-init-gruppe" title={t('combatGroupInitTitle')}>
                      <input type="checkbox" checked={gruppenInitiative} onChange={(e) => setGruppenInitiative(e.target.checked)} />
                      {t('combatGroupInit')}
                    </label>
                    <button type="button" className="combat-btn" onClick={() => handleRollAll(false)}>{t('combatRollAll')}</button>
                    <button type="button" className="combat-btn" onClick={() => handleRollAll(true)} title={t('combatRollEnemiesTitle')}>{t('combatRollEnemies')}</button>
                  </div>
                )}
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
                        onFocus={(e) => e.target.select()}
                        aria-label={t('combatInitFor', { name: p.name })}
                        // Enter springt zum nächsten Feld: die Spieler rufen
                        // ihre Würfe der Reihe nach, man tippt in einem Rutsch.
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          const felder = [...document.querySelectorAll('.combat-init-input')];
                          const naechstes = felder[felder.indexOf(e.currentTarget) + 1];
                          if (naechstes) naechstes.focus(); else e.currentTarget.blur();
                        }}
                        min={0}
                        max={20}
                      />
                      <button type="button" className="combat-init-roll" onClick={() => handleRollInitiative(key)} title={t('combatD10')}>{t('combatRollD10')}</button>
                      <button type="button" className="combat-init-remove" onClick={() => removeParticipant(key)}>✕</button>
                    </div>
                  );
                })}
                {participants.length === 0 && <div className="combat-empty">{t('combatPickLeft')}</div>}
              </div>
            </div>

            <div className="combat-setup-footer">
              <button type="button" className="combat-btn" onClick={onClose}>{t('cancel')}</button>
              <button type="button" className="combat-btn combat-btn--primary" onClick={startCombat} disabled={participants.length === 0}>
                {t('combatStart')}
              </button>
            </div>
          </div>
        ) : (
          <div className="combat-active">
            <div className="combat-active-cols">
              {/* Initiative list */}
              <div className="combat-initiative-list">
                {moral && (
                  <div className="combat-sammel combat-moral" role="status">
                    <span>{t(`combatMoraleDue_${moral.grund}`)}</span>
                    <input
                      type="number"
                      min="1"
                      max="100"
                      className="combat-input combat-sammel-wert"
                      value={moral.wert}
                      onChange={(e) => setMoral({ ...moral, wert: Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1))) })}
                      aria-label={t('combatMoraleValue')}
                    />
                    <button type="button" className="combat-btn" onClick={wuerfleMoral}>{t('combatMoraleRoll')}</button>
                    <button type="button" className="combat-btn" onClick={() => setMoral(null)}>{t('combatMoraleSkip')}</button>
                  </div>
                )}
                {auswahl.size > 0 && (
                  <div className="combat-sammel">
                    <span>{t('combatSelected', { n: auswahl.size })}</span>
                    <input
                      type="number"
                      min="1"
                      className="combat-input combat-sammel-wert"
                      value={sammelWert}
                      onChange={(e) => setSammelWert(Math.max(1, Math.round(Number(e.target.value) || 1)))}
                      aria-label={t('combatAmount')}
                    />
                    <button type="button" className="combat-hp-btn combat-hp-btn--dmg" onClick={() => changeHpAuswahl(-sammelWert)}>{t('combatDamageSelected')}</button>
                    <button type="button" className="combat-hp-btn combat-hp-btn--heal" onClick={() => changeHpAuswahl(sammelWert)}>{t('combatHealSelected')}</button>
                    <button type="button" className="combat-btn" onClick={() => setAuswahl(new Set())}>{t('combatClearSelection')}</button>
                  </div>
                )}
                {participants.map((p, idx) => {
                  const key = `${p.isPlayer}-${p.id}`;
                  const isActive = idx === currentTurnIndex;
                  const hpPct = p.hp_max > 0 ? (p.hp_current / p.hp_max) * 100 : 0;
                  const hpColor = hpPct > 60 ? '#2ecc71' : hpPct > 30 ? '#f39c12' : '#e74c3c';

                  return (
                    <div
                      key={key}
                      className={`combat-participant ${isActive ? 'is-active' : ''} ${p.hp_current <= 0 ? 'is-dead' : ''} ${auswahl.has(key) ? 'is-ausgewaehlt' : ''}`}
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData('text/plain', key); e.dataTransfer.effectAllowed = 'move'; }}
                      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                      onDrop={(e) => { e.preventDefault(); handleVerschieben(e.dataTransfer.getData('text/plain'), key); }}
                    >
                      <div className="combat-participant-header">
                        <input
                          type="checkbox"
                          className="combat-auswahl"
                          checked={auswahl.has(key)}
                          onChange={() => toggleAuswahl(key)}
                          aria-label={t('combatSelectFor', { name: p.name })}
                        />
                        <div className="combat-participant-name">
                          {isActive && <span className="combat-active-arrow">▶ </span>}
                          {p.name}
                          {p.hp_current <= 0 && <span className="combat-dead-badge">{t('combatKO')}</span>}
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
                        <input
                          type="number"
                          className="combat-input combat-hp-frei"
                          placeholder="±LP"
                          title={t('combatHpFreeTitle')}
                          aria-label={t('combatHpFreeLabel', { name: p.name })}
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            const wert = Math.round(Number(e.currentTarget.value));
                            if (Number.isFinite(wert) && wert !== 0) changeHp(key, wert);
                            e.currentTarget.value = '';
                          }}
                        />
                      </div>

                      <div className="combat-status-effects">
                        {allBuffs.map(effect => {
                          const stack = p.statusEffects.find(e => e === effect || e.startsWith(`${effect}:`));
                          const stackNum = stack && stack.includes(':') ? stack.split(':')[1] : (stack ? 1 : 0);
                          const desc = allDescriptions[effect] || '';
                          const restRunden = stackNum > 0 ? (p.effektDauer?.[effect] ?? 0) : 0;
                          // Pro-Stack-Eskalation: zeigt wie sich der Effekt
                          // mit jedem weiteren Stack verändert
                          const stackSuffix = stackNum > 1
                            ? t('combatStackMulti', { n: stackNum })
                            : stackNum === 1
                              ? t('combatStackOne')
                              : '';
                          const title = stackNum > 0
                            ? t('combatStatusTitleActive', { name: t(enumKey(effect)), suffix: stackSuffix, desc })
                            : t('combatStatusTitle', { name: t(enumKey(effect)), desc });
                          return (
                            <button
                              key={effect}
                              type="button"
                              className={`combat-status-btn ${stackNum > 0 ? 'is-active' : ''}`}
                              onClick={() => toggleStatus(key, effect)}
                              title={restRunden ? `${title}\n${t('combatEffectRoundsLeft', { n: restRunden })}` : title}
                            >
                              {allIcons[effect] || BUFF_STANDARD_ICON}
                              {stackNum > 1 && <span className="combat-status-stack">{stackNum}</span>}
                              {restRunden > 0 && <span className="combat-status-dauer">{restRunden}</span>}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          className="combat-status-btn combat-status-btn--add"
                          onClick={() => setShowBuffEditor((v) => !v)}
                          title={t('combatBuffAdd')}
                          aria-label={t('combatBuffAdd')}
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
                              placeholder={t('placeholderBuffIcon')}
                              maxLength={4}
                              aria-label={t('combatBuffIconLabel')}
                            />
                            <input
                              type="text"
                              className="combat-input"
                              value={newBuffName}
                              onChange={(e) => setNewBuffName(e.target.value)}
                              placeholder={t('placeholderBuffName')}
                              aria-label={t('combatBuffName')}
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
                            placeholder={t('placeholderBuffDesc')}
                            aria-label={t('combatBuffDesc')}
                          />
                          {customBuffs.length > 0 && (
                            <div className="combat-buff-list">
                              <div className="combat-buff-list-title">{t('combatBuffCustom')}</div>
                              {customBuffs.map((b) => (
                                <div key={b.name} className="combat-buff-list-item">
                                  <span>{b.icon} {b.name}</span>
                                  <button
                                    type="button"
                                    className="combat-buff-remove"
                                    onClick={() => removeCustomBuff(b.name)}
                                    title={t('combatBuffRemove')}
                                    aria-label={t('combatBuffRemoveNamed', { name: b.name })}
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
                  {t('combatLogTitle')}
                  {combatLog.length > 0 && (() => {
                    const maxRound = round;
                    return (
                      <div className="combat-log-scrubber">
                        <span className="combat-log-scrubber-label">{t('combatRoundLabel')}</span>
                        <input
                          type="range"
                          min={1}
                          max={maxRound}
                          value={logRoundFilter}
                          onChange={(e) => setLogRoundFilter(Number(e.target.value))}
                          aria-label={t('combatLogFilter')}
                        />
                        <span className="combat-log-scrubber-value">
                          {logRoundFilter === maxRound ? t('combatRoundCurrent', { n: maxRound }) : logRoundFilter}
                        </span>
                      </div>
                    );
                  })()}
                </div>
                <div className="combat-log-entries">
                  {combatLog
                    .filter((e) => e.round <= logRoundFilter)
                    .map((e, idx) => (
                      <div key={idx} className="combat-log-entry">{e.text}</div>
                    ))}
                </div>
              </div>
            </div>

            <div className="combat-active-footer">
              <button type="button" className="combat-btn combat-btn--danger" onClick={endCombat}>{t('combatEnd')}</button>
              <label className="combat-dauer-wahl" title={t('combatEffectDurationTitle')}>
                {t('combatEffectDuration')}
                <select className="combat-input" value={neueDauer} onChange={(e) => setNeueDauer(Number(e.target.value))}>
                  {DAUER_OPTIONEN.map((n) => (
                    <option key={n} value={n}>{n === 0 ? t('combatEffectUnlimited') : t('combatEffectRounds', { n })}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="combat-btn"
                onClick={handleAufschieben}
                disabled={currentTurnIndex >= participants.length - 1}
                title={t('combatDelayTitle')}
              >
                {t('combatDelay')}
              </button>
              <button type="button" className="combat-btn combat-btn--primary" onClick={nextTurn}>
                {t('combatNext')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
