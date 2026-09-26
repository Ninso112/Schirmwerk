// Steigerung nach dem Abend: zeigt je Charakter, welche Skills seit dem
// letzten Sitzungsprotokoll geprobt wurden; die Spielleitung vergibt
// Punkte nach Hausregel (das Grundregelwerk kennt keine Steigerung).

import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../hooks/useT.js';
import { showToast } from '../hooks/useToast.js';
import { steigerungsKandidaten, steigereSkill, MAX_SKILL } from '../../shared/steigerung.js';
import '../styles/confirm.css';

export default function SteigerungDialog({ charaktere, onUpdate, onClose }) {
  const t = useT();
  const [kandidaten, setKandidaten] = useState(null);
  const [seit, setSeit] = useState(null);
  const [punkte, setPunkte] = useState({}); // "charId|skill" → Zahl
  const [speichert, setSpeichert] = useState(false);

  useEffect(() => {
    const ipc = window?.electron?.ipc;
    if (!ipc?.invoke) return;
    Promise.all([
      ipc.invoke('diceLog:list', { limit: 1000 }).catch(() => []),
      ipc.invoke('sessions:getAll').catch(() => []),
    ]).then(([wuerfe, sitzungen]) => {
      // Grenze: das jüngste Sitzungsprotokoll — was danach gewürfelt
      // wurde, gehört zum Abend, der gerade zu Ende geht.
      const letzte = (Array.isArray(sitzungen) ? sitzungen : [])
        .map((s) => s.created_at).filter(Boolean).sort().at(-1) ?? null;
      setSeit(letzte);
      setKandidaten(steigerungsKandidaten(Array.isArray(wuerfe) ? wuerfe : [], charaktere, letzte));
    });
  }, [charaktere]);

  useEffect(() => {
    const beiTaste = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', beiTaste);
    return () => window.removeEventListener('keydown', beiTaste);
  }, [onClose]);

  const uebernehmen = async () => {
    setSpeichert(true);
    let anzahl = 0;
    try {
      // Frische Skills: seit dem Öffnen kann die KI oder ein Bogen etwas
      // geändert haben, das sonst überschrieben würde.
      const frisch = await window?.electron?.ipc?.invoke('characters:getAll').catch(() => null);
      for (const k of kandidaten) {
        const charakter = (Array.isArray(frisch) && frisch.find((c) => c.id === k.id)) || charaktere.find((c) => c.id === k.id);
        let skills = charakter.skills;
        for (const s of k.skills) {
          const p = Number(punkte[`${k.id}|${s.skill}`]) || 0;
          if (p > 0 && s.wert !== null) { skills = steigereSkill(skills, s.skill, p); anzahl += 1; }
        }
        if (skills !== charakter.skills) await onUpdate(k.id, { skills });
      }
      showToast(t('advanceDone', { n: anzahl }), 'success');
      onClose();
    } catch (err) {
      showToast(t('errorPrefix', { message: err.message }), 'error');
      setSpeichert(false);
    }
  };

  return createPortal(
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('advanceTitle')} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="confirm-dialog verlauf-dialog">
        <div className="verlauf-kopf">
          <h2 className="confirm-title">{t('advanceTitle')}</h2>
          <button type="button" className="verlauf-zu" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <p className="steigerung-hinweis">
          {seit ? t('advanceSince', { seit: new Date(`${seit.replace(' ', 'T')}Z`).toLocaleString() }) : t('advanceAll')}
          {' '}{t('advanceRule', { max: MAX_SKILL })}
        </p>
        {kandidaten === null && <div className="verlauf-leer">{t('loading')}</div>}
        {kandidaten?.length === 0 && <div className="verlauf-leer">{t('advanceEmpty')}</div>}
        <div className="verlauf-liste">
          {(kandidaten || []).map((k) => (
            <section key={k.id} className="verlauf-eintrag">
              <h3 className="steigerung-name">{k.name}</h3>
              <table className="steigerung-tabelle">
                <thead>
                  <tr>
                    <th>{t('advanceSkill')}</th><th>{t('advanceValue')}</th><th>{t('advanceChecks')}</th>
                    <th>{t('advanceSuccesses')}</th><th>{t('advanceCrits')}</th><th>{t('advancePoints')}</th>
                  </tr>
                </thead>
                <tbody>
                  {k.skills.map((s) => (
                    <tr key={s.skill}>
                      <td>{s.skill}</td>
                      <td>{s.wert ?? '—'}</td>
                      <td>{s.proben}</td>
                      <td>{s.erfolge}</td>
                      <td>{s.kritisch > 0 ? `★ ${s.kritisch}` : ''}{s.patzer > 0 ? ` ✗ ${s.patzer}` : ''}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          max={MAX_SKILL}
                          className="steigerung-punkte"
                          value={punkte[`${k.id}|${s.skill}`] ?? ''}
                          disabled={s.wert === null}
                          title={s.wert === null ? t('advanceNoSkill') : undefined}
                          onChange={(e) => setPunkte((p) => ({ ...p, [`${k.id}|${s.skill}`]: e.target.value }))}
                          aria-label={t('advancePointsFor', { skill: s.skill, name: k.name })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
        </div>
        <div className="confirm-actions">
          <button type="button" className="confirm-btn confirm-btn--deny" onClick={onClose}>{t('cancel')}</button>
          <button
            type="button"
            className="confirm-btn confirm-btn--allow"
            onClick={uebernehmen}
            disabled={speichert || !Object.values(punkte).some((p) => Number(p) > 0)}
          >
            {t('advanceApply')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
