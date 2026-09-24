// Gruppenprobe im Würfel-Tab: alle Spielercharaktere würfeln W100 auf
// denselben Skill, jeder gegen seinen eigenen Wert.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { alleSkillNamen, gruppenprobe, evaluateW100 } from '../../shared/dice.js';

export default function GruppenprobeKarte({ onRolled }) {
  const t = useT();
  const [charaktere, setCharaktere] = useState([]);
  const [skill, setSkill] = useState('');
  const [ergebnis, setErgebnis] = useState(null);

  const ipc = window?.electron?.ipc;

  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('characters:getAll')
      .then((liste) => setCharaktere((Array.isArray(liste) ? liste : []).filter((c) => c.is_player_character !== 0)))
      .catch(() => {});
  }, [ipc]);

  const wuerfeln = useCallback(() => {
    const name = skill.trim();
    if (!name) return;
    const wuerfe = gruppenprobe(charaktere, name);
    setErgebnis({ skill: name, wuerfe, at: Date.now() });
    const eintraege = wuerfe.filter((w) => w.wurf !== null).map((w) => ipc?.invoke('diceLog:append', {
      character_name: w.name, skill_name: name, skill_value: w.wert,
      roll_result: w.wurf, formula: 'W100', outcome: evaluateW100(w.wurf, w.wert),
    }));
    Promise.all(eintraege).then(onRolled).catch(() => {});
  }, [charaktere, skill, ipc, onRolled]);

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
          {alleSkillNamen(charaktere).map((s) => <option key={s} value={s} />)}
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
                <td>{w.kind ? t(`groupCheck_${w.kind}`) : t('groupCheckNoSkill')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
