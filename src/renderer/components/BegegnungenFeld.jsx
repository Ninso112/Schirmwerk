// Begegnungstabelle im Ort-Editor: Bestiariums-Vorlagen mit Anzahl,
// Gewicht und Tageszeit. "Würfeln" zieht passend zur Spielwelt-Zeit und
// setzt die Gegner direkt in den Kampf-Tracker.

import React, { useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { useKalender } from '../hooks/useKalender.js';
import { showToast, zeigeFehler } from '../hooks/useToast.js';
import { leseBegegnungen, waehleBegegnung, wuerfleAnzahl, tageszeitVon, BEGEGNUNG_ZEITEN } from '../../shared/begegnungen.js';
import { setzeEncounterEin } from '../utils/encounter.js';

export default function BegegnungenFeld({ wert, onChange }) {
  const t = useT();
  const [kalender] = useKalender();
  const [vorlagen, setVorlagen] = useState([]);
  const begegnungen = leseBegegnungen(wert);

  useEffect(() => {
    window?.electron?.ipc?.invoke('bestiary:list', {})
      .then((l) => setVorlagen(Array.isArray(l) ? l : []))
      .catch(() => {});
  }, []);

  const aendere = (idx, patch) => onChange(begegnungen.map((b, i) => (i === idx ? { ...b, ...patch } : b)));

  const wuerfeln = async () => {
    const minuten = kalender?.enabled ? kalender.minuten : null;
    const treffer = waehleBegegnung(begegnungen, minuten);
    const vorlage = treffer && vorlagen.find((v) => v.id === treffer.template_id);
    if (!vorlage) {
      showToast(t('encTableNothing'), 'info');
      return;
    }
    const anzahl = wuerfleAnzahl(treffer.anzahl);
    try {
      await setzeEncounterEin([{ template: vorlage, anzahl }]);
      showToast(t('encTableRolled', { n: anzahl, name: vorlage.name }), 'success');
    } catch (err) {
      zeigeFehler(err);
    }
  };

  const zeit = kalender?.enabled ? tageszeitVon(kalender.minuten) : null;

  return (
    <div className="map-field">
      <label className="map-label">{t('encTableTitle')}</label>
      {begegnungen.map((b, idx) => (
        <div key={idx} className="begegnung-zeile">
          <select className="map-select" value={b.template_id} onChange={(e) => aendere(idx, { template_id: Number(e.target.value) })} aria-label={t('encTableTemplate')}>
            {!vorlagen.some((v) => v.id === b.template_id) && <option value={b.template_id}>{t('encTableMissing')}</option>}
            {vorlagen.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
          </select>
          <input className="map-input begegnung-anzahl" value={b.anzahl} onChange={(e) => aendere(idx, { anzahl: e.target.value })} aria-label={t('encTableCount')} title={t('encTableCountTitle')} />
          <input className="map-input begegnung-gewicht" type="number" min="1" value={b.gewicht} onChange={(e) => aendere(idx, { gewicht: Number(e.target.value) })} aria-label={t('encTableWeight')} title={t('encTableWeight')} />
          <select className="map-select" value={b.zeit} onChange={(e) => aendere(idx, { zeit: e.target.value })} aria-label={t('encTableTime')}>
            {BEGEGNUNG_ZEITEN.map((z) => <option key={z} value={z}>{t(`encTableTime_${z}`)}</option>)}
          </select>
          <button type="button" className="map-btn" onClick={() => onChange(begegnungen.filter((_, i) => i !== idx))} aria-label={t('remove')}>×</button>
        </div>
      ))}
      <div className="begegnung-aktionen">
        <button
          type="button"
          className="map-btn"
          disabled={vorlagen.length === 0}
          onClick={() => onChange([...begegnungen, { template_id: vorlagen[0].id, anzahl: '1', gewicht: 1, zeit: 'immer' }])}
        >
          {t('encTableAdd')}
        </button>
        <button type="button" className="map-btn map-btn--primary" onClick={wuerfeln} disabled={begegnungen.length === 0}>
          {t('encTableRoll')}
        </button>
        <span className="map-hint">
          {vorlagen.length === 0 ? t('encTableNoTemplates') : zeit ? t('encTableNow', { zeit: t(`encTableTime_${zeit}`) }) : t('encTableNoCalendar')}
        </span>
      </div>
    </div>
  );
}
