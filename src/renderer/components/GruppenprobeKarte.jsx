// Gruppenprobe im Würfel-Tab: alle Spielercharaktere würfeln W100 auf
// denselben Skill, jeder gegen seinen eigenen Wert. Eine verpatzte Probe
// (kein kritischer Misserfolg) darf per Geistesblitzpunkt der passenden
// Begabung neu gewürfelt werden.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { alleSkillNamen, gruppenprobe, evaluateW100, evaluateW100Detailed, rollDie } from '../../shared/dice.js';
import { BEGABUNGEN, begabungDerProbe, geistesblitzRest } from '../../shared/regelwerk.js';
import { zeigeFehler } from '../hooks/useToast.js';
import { patzerFolge } from '../../shared/patzer.js';

export default function GruppenprobeKarte({ onRolled }) {
  const t = useT();
  const [charaktere, setCharaktere] = useState([]);
  const [skill, setSkill] = useState('');
  const [ergebnis, setErgebnis] = useState(null);
  // Für eigene Patzer-Tabellen der Kampagne ("Patzer: Handeln" …).
  const [tabellen, setTabellen] = useState([]);

  const ipc = window?.electron?.ipc;

  const laden = useCallback(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('characters:getAll')
      .then((liste) => setCharaktere((Array.isArray(liste) ? liste : []).filter((c) => c.is_player_character !== 0)))
      .catch(() => {});
    ipc.invoke('randomTables:getAll').then((l) => setTabellen(Array.isArray(l) ? l : [])).catch(() => {});
  }, [ipc]);
  useEffect(() => { laden(); }, [laden]);
  useEffect(() => {
    window.addEventListener('schirmwerk:undo', laden);
    return () => window.removeEventListener('schirmwerk:undo', laden);
  }, [laden]);

  /** Begabung und verbleibende Geistesblitzpunkte für diesen Wurf. */
  const geistesblitz = (w) => {
    const c = charaktere.find((x) => x.id === w.id);
    const begabung = c && begabungDerProbe(c.skills, ergebnis?.skill);
    if (!begabung) return null;
    return { c, begabung, rest: geistesblitzRest(c.begabungen, c.geistesblitz_verbraucht)[begabung] };
  };

  const neuWuerfeln = async (w) => {
    const gb = geistesblitz(w);
    if (!gb || gb.rest <= 0 || w.kind !== 'failure') return;
    // Vom frischen Stand hochzählen: im Bogen kann seit dem Laden der Karte
    // ein Punkt verbraucht oder zurückgesetzt worden sein.
    const frisch = await ipc.invoke('characters:getAll').then((l) => l?.find?.((c) => c.id === gb.c.id)).catch(() => null);
    const stand = frisch ?? gb.c;
    if (geistesblitzRest(stand.begabungen, stand.geistesblitz_verbraucht)[gb.begabung] <= 0) return;
    const verbraucht = { ...(stand.geistesblitz_verbraucht || {}) };
    verbraucht[gb.begabung] = (Number(verbraucht[gb.begabung]) || 0) + 1;
    try {
      await ipc.invoke('characters:update', { id: gb.c.id, data: { geistesblitz_verbraucht: verbraucht } });
    } catch (err) {
      zeigeFehler(err);
      return;
    }
    const wurf = rollDie(100);
    const kind = evaluateW100Detailed(wurf, w.wert, { begabung: w.begabung }).kind;
    // Auch der Neuwurf kann kritisch misslingen — dann mit Folge.
    const neu = { ...w, wurf, kind, geistesblitz: true, patzer: kind === 'criticalFailure' ? patzerFolge(gb.begabung, tabellen) : undefined };
    setErgebnis((e) => ({ ...e, wuerfe: e.wuerfe.map((x) => (x.id === w.id ? neu : x)) }));
    setCharaktere((l) => l.map((x) => (x.id === gb.c.id ? { ...x, geistesblitz_verbraucht: verbraucht } : x)));
    ipc.invoke('diceLog:append', {
      character_name: w.name, skill_name: ergebnis.skill, skill_value: w.wert,
      roll_result: wurf, formula: 'W100', outcome: `${evaluateW100(wurf, w.wert, { begabung: w.begabung })} (${t('gbpReroll')})`,
    }).then(onRolled).catch(() => {});
  };

  const wuerfeln = useCallback(() => {
    const name = skill.trim();
    if (!name) return;
    // Kritischer Misserfolg: gleich eine Folge dazu, passend zur Begabung.
    const wuerfe = gruppenprobe(charaktere, name).map((w) => (w.kind === 'criticalFailure'
      ? { ...w, patzer: patzerFolge(begabungDerProbe(charaktere.find((c) => c.id === w.id)?.skills, name), tabellen) }
      : w));
    setErgebnis({ skill: name, wuerfe, at: Date.now() });
    const eintraege = wuerfe.filter((w) => w.wurf !== null).map((w) => ipc?.invoke('diceLog:append', {
      character_name: w.name, skill_name: name, skill_value: w.wert,
      roll_result: w.wurf, formula: 'W100', outcome: evaluateW100(w.wurf, w.wert, { begabung: w.begabung }),
    }));
    Promise.all(eintraege).then(onRolled).catch(() => {});
  }, [charaktere, skill, ipc, onRolled, tabellen]);

  return (
    <section className="dice-card dice-gruppe-card">
      <div className="dice-card-header">
        <div className="dice-card-title">{t('groupCheckTitle')}</div>
        <div className="dice-card-subtitle">{t('groupCheckSubtitle')}</div>
      </div>
      <div className="dice-formula-row">
        <input
          className="dice-input dice-input--formula"
          type="text"
          list="gruppenprobe-skills"
          value={skill}
          onChange={(e) => setSkill(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') wuerfeln(); }}
          placeholder={t('groupCheckPlaceholder')}
          aria-label={t('groupCheckSkill')}
        />
        <datalist id="gruppenprobe-skills">
          {/* Die Begabungen dazu: ohne passende Fähigkeit wird auf sie gewürfelt. */}
          {[...new Set([...alleSkillNamen(charaktere), ...BEGABUNGEN])].map((s) => <option key={s} value={s} />)}
        </datalist>
        <button type="button" className="dice-button dice-button--formula" onClick={wuerfeln} disabled={!skill.trim() || charaktere.length === 0}>
          {t('groupCheckRoll')}
        </button>
      </div>
      {ergebnis && (
        <table className="dice-gruppe-tabelle" key={ergebnis.at}>
          <tbody>
            {ergebnis.wuerfe.map((w) => (
              <tr key={w.id} className={w.kind ? `is-${w.kind}` : 'is-ohne'}>
                <td>{w.name}</td>
                <td className="dice-mono-zelle">{w.wert ?? '—'}</td>
                <td className="dice-mono-zelle">{w.wurf ?? ''}</td>
                <td>
                  {w.kind ? t(`groupCheck_${w.kind}`) : t('groupCheckNoSkill')}
                  {w.geistesblitz && ` (${t('gbpReroll')})`}
                  {w.patzer && <div className="dice-patzer">{t('fumbleConsequence', { folge: w.patzer })}</div>}
                </td>
                <td>
                  {w.kind === 'failure' && !w.geistesblitz && (() => {
                    const gb = geistesblitz(w);
                    return gb && gb.rest > 0 && (
                      <button type="button" className="dice-button dice-button--small" onClick={() => neuWuerfeln(w)} title={t('gbpUseTitle', { begabung: t(`skill${gb.begabung}`), rest: gb.rest })}>
                        {t('gbpUse', { rest: gb.rest })}
                      </button>
                    );
                  })()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
