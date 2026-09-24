// Charaktererschaffung nach Regelwerk: 400 Fähigkeitspunkte auf die drei
// Begabungen verteilen, Vor-/Nachteile verrechnen. Begabungswerte,
// Geistesblitzpunkte und die fertigen Fähigkeitswerte rechnet die App
// (shared/regelwerk.js) — mit Obergrenze 100.

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../hooks/useT.js';
import { zeigeFehler } from '../hooks/useToast.js';
import { enumKey } from '../../shared/uiStrings.js';
import { BEGABUNGEN, START_LP, MAX_FAEHIGKEIT, berechneCharakter } from '../../shared/regelwerk.js';
import '../styles/confirm.css';

/** Eingabezeile für einen Vor- oder Nachteil (Art, Text, Punkte). */
export function VorNachteilZeile({ onAdd }) {
  const t = useT();
  const [art, setArt] = useState('vorteil');
  const [text, setText] = useState('');
  const [punkte, setPunkte] = useState('');
  const hinzu = () => {
    if (!text.trim()) return;
    onAdd({ art, text: text.trim(), punkte: Math.max(0, Math.round(Number(punkte) || 0)) });
    setText('');
    setPunkte('');
  };
  return (
    <div className="char-add-row">
      <select className="char-add-input char-vn-art" value={art} onChange={(e) => setArt(e.target.value)} aria-label={t('charPerkKind')}>
        <option value="vorteil">{t('charAdvantage')}</option>
        <option value="nachteil">{t('charDisadvantage')}</option>
      </select>
      <input className="char-add-input" value={text} onChange={(e) => setText(e.target.value)} placeholder={t('charPerkPlaceholder')} aria-label={t('charPerkText')} onKeyDown={(e) => e.key === 'Enter' && hinzu()} />
      <input className="char-add-input char-vn-punkte" type="number" min="0" value={punkte} onChange={(e) => setPunkte(e.target.value)} placeholder={t('charPoints')} aria-label={t('charPoints')} />
      <button className="char-btn char-btn--small" onClick={hinzu} disabled={!text.trim()}>{t('add')}</button>
    </div>
  );
}

const leereFaehigkeiten = () => Object.fromEntries(BEGABUNGEN.map((b) => [b, [{ name: '', punkte: '', ohneBonus: false }]]));

function fehlerText(t, fehler) {
  if (fehler === 'budget') return t('wizErrBudget');
  const [art, name] = fehler.split(/:(.*)/s);
  return art === 'ueber100' ? t('wizErrOver100', { name, max: MAX_FAEHIGKEIT }) : t('wizErrDuplicate', { name });
}

export default function CharakterAssistent({ onCreate, onClose }) {
  const t = useT();
  const [name, setName] = useState('');
  const [beruf, setBeruf] = useState('');
  const [faehigkeiten, setFaehigkeiten] = useState(leereFaehigkeiten);
  const [vorNachteile, setVorNachteile] = useState([]);
  const [speichert, setSpeichert] = useState(false);

  const ergebnis = berechneCharakter({ faehigkeiten, vorNachteile });

  const aendere = (b, idx, patch) => setFaehigkeiten((f) => ({ ...f, [b]: f[b].map((x, i) => (i === idx ? { ...x, ...patch } : x)) }));

  const anlegen = async () => {
    setSpeichert(true);
    try {
      await onCreate({
        name: name.trim(),
        profession: beruf.trim(),
        age: null,
        background: '',
        hp_current: START_LP,
        hp_max: START_LP,
        skills: ergebnis.skills,
        inventory: [],
        relationships: [],
        notes: '',
        is_player_character: 1,
        begabungen: ergebnis.begabungen,
        geistesblitz_verbraucht: {},
        vor_nachteile: vorNachteile,
      });
      onClose();
    } catch (err) {
      zeigeFehler(err);
      setSpeichert(false);
    }
  };

  return createPortal(
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('wizTitle')}>
      <div className="confirm-dialog verlauf-dialog assistent-dialog">
        <div className="verlauf-kopf">
          <h2 className="confirm-title">{t('wizTitle')}</h2>
          <button type="button" className="verlauf-zu" onClick={onClose} aria-label={t('close')}>✕</button>
        </div>
        <p className="steigerung-hinweis">{t('wizIntro')}</p>

        <div className="assistent-kopf">
          <input className="abend-feld" value={name} onChange={(e) => setName(e.target.value)} placeholder={t('charNamePlaceholder')} aria-label={t('name')} />
          <input className="abend-feld" value={beruf} onChange={(e) => setBeruf(e.target.value)} placeholder={t('wizProfession')} aria-label={t('wizProfession')} />
        </div>

        <div className="verlauf-liste">
          <div className="assistent-spalten">
            {BEGABUNGEN.map((b) => (
              <section key={b} className="assistent-spalte">
                <h3 className="abend-titel">
                  {t(enumKey(b))}
                  <span className="assistent-wert">{t('wizTalentValue', { wert: ergebnis.begabungen[b], gbp: ergebnis.geistesblitz[b] })}</span>
                </h3>
                {faehigkeiten[b].map((f, idx) => (
                  <div key={idx} className="assistent-zeile">
                    <input className="abend-feld" value={f.name} onChange={(e) => aendere(b, idx, { name: e.target.value })} placeholder={t('wizSkill')} aria-label={t('wizSkillIn', { begabung: t(enumKey(b)) })} />
                    <input className="abend-feld assistent-punkte" type="number" min="0" value={f.punkte} onChange={(e) => aendere(b, idx, { punkte: e.target.value })} placeholder={t('charPoints')} aria-label={t('wizPointsFor', { name: f.name || '?' })} />
                    <span className={`assistent-ergebnis ${f.name.trim() && ergebnis.skills[b][f.name.trim()] > MAX_FAEHIGKEIT ? 'is-fehler' : ''}`}>
                      {f.name.trim() ? `= ${ergebnis.skills[b][f.name.trim()] ?? ''}` : ''}
                    </span>
                    <label className="assistent-bonus" title={t('wizNoBonusTitle')}>
                      <input type="checkbox" checked={f.ohneBonus} onChange={(e) => aendere(b, idx, { ohneBonus: e.target.checked })} />
                      {t('wizNoBonus')}
                    </label>
                  </div>
                ))}
                <button type="button" className="char-btn char-btn--small" onClick={() => setFaehigkeiten((x) => ({ ...x, [b]: [...x[b], { name: '', punkte: '', ohneBonus: false }] }))}>
                  {t('wizAddSkill')}
                </button>
              </section>
            ))}
          </div>

          <section className="abend-schritt">
            <h3 className="abend-titel">{t('charPerks')}</h3>
            {vorNachteile.map((v, idx) => (
              <div key={idx} className="char-relation-row">
                <span>{v.art === 'nachteil' ? t('charDisadvantage') : t('charAdvantage')}: {v.text} ({v.art === 'nachteil' ? '+' : '−'}{v.punkte} {t('charPoints')})</span>
                <button className="char-remove-btn" onClick={() => setVorNachteile((l) => l.filter((_, i) => i !== idx))} title={t('remove')}>×</button>
              </div>
            ))}
            <VorNachteilZeile onAdd={(e) => setVorNachteile((l) => [...l, e])} />
          </section>
        </div>

        <div className={`assistent-bilanz ${ergebnis.rest < 0 ? 'is-fehler' : ''}`}>
          {t('wizBudget', { ausgegeben: ergebnis.ausgegeben, budget: ergebnis.budget, rest: ergebnis.rest })}
          {ergebnis.fehler.map((f) => <div key={f} className="assistent-fehler">{fehlerText(t, f)}</div>)}
        </div>
        <div className="confirm-actions">
          <button type="button" className="confirm-btn confirm-btn--deny" onClick={onClose}>{t('cancel')}</button>
          <button
            type="button"
            className="confirm-btn confirm-btn--allow"
            onClick={anlegen}
            disabled={speichert || !name.trim() || ergebnis.fehler.length > 0 || ergebnis.ausgegeben === 0}
          >
            {t('wizCreate')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
