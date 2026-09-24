// Befehlspalette (Strg+P): Tabs, Aktionen, Würfel, Karten und Einträge
// per Tastatur. Feste Aktionen kommen aus App; was von den Daten abhängt
// (Tabellen, Karten, Suchtreffer), lädt die Palette beim Öffnen selbst.

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { showToast } from '../hooks/useToast.js';
import { usePinnwand } from '../hooks/usePinnwand.js';
import { filterePalette } from '../utils/palette.js';
import { springeZu } from '../utils/springe.js';
import { rollFormula } from '../../shared/dice.js';
import { wuerfleTabelle, tabellenLogEintrag } from '../../shared/randomTables.js';
import { PIN_TYPEN } from '../../shared/pinnwand.js';
import { useSpotlight } from '../hooks/useSpotlight.js';
import { zaehle } from '../../shared/spotlight.js';
import { zeigeSpielern } from '../utils/handout.js';
import '../styles/search.css';

export default function CommandPalette({ aktionen, onClose, onRegelsuche }) {
  const t = useT();
  const { umschalten: pinUmschalten, angeheftet } = usePinnwand();
  const [anfrage, setAnfrage] = useState('');
  const [aktiv, setAktiv] = useState(0);
  const [tabellen, setTabellen] = useState([]);
  const [karten, setKarten] = useState([]);
  const [charaktere, setCharaktere] = useState([]);
  const [handouts, setHandouts] = useState([]);
  const [spotlight, speichereSpotlight] = useSpotlight();
  const [treffer, setTreffer] = useState([]);
  const suchNummer = useRef(0);

  const ipc = window?.electron?.ipc;

  useEffect(() => {
    if (!ipc?.invoke) return;
    ipc.invoke('randomTables:getAll').then((l) => setTabellen(Array.isArray(l) ? l : [])).catch(() => {});
    ipc.invoke('maps:getAll').then((l) => setKarten(Array.isArray(l) ? l : [])).catch(() => {});
    ipc.invoke('handouts:getAll').then((l) => setHandouts(Array.isArray(l) ? l : [])).catch(() => {});
    ipc.invoke('characters:getAll')
      .then((l) => setCharaktere((Array.isArray(l) ? l : []).filter((c) => c.is_player_character !== 0)))
      .catch(() => {});
  }, [ipc]);

  // Einträge über die Volltextsuche, entprellt; nur die jüngste Antwort zählt.
  useEffect(() => {
    const q = anfrage.trim();
    const nummer = ++suchNummer.current;
    if (q.length < 2 || !ipc?.invoke) return undefined;
    const timer = setTimeout(() => {
      ipc.invoke('search:global', q)
        .then((res) => { if (nummer === suchNummer.current) setTreffer(Array.isArray(res) ? res.slice(0, 6) : []); })
        .catch(() => {});
    }, 150);
    return () => clearTimeout(timer);
  }, [anfrage, ipc]);

  const alle = useMemo(() => {
    const q = anfrage.trim();
    const liste = [...aktionen];

    // "3W6+2" direkt würfeln — steht oben, wenn es eine gültige Formel ist.
    let formel = null;
    try { formel = /\d*[wd]\d/i.test(q) ? (rollFormula(q), q) : null; } catch { formel = null; }
    if (formel) {
      liste.unshift({
        id: 'formel', titel: t('paletteRollFormula', { formel }),
        run: () => {
          const wurf = rollFormula(formel);
          showToast(`${wurf.formula} = ${wurf.total}`, 'info');
          ipc?.invoke('diceLog:append', { roll_result: wurf.total, formula: wurf.formula, outcome: `Summe ${wurf.total}`, hidden: 1 }).catch(() => {});
        },
      });
    }

    for (const tab of tabellen) {
      liste.push({
        id: `tabelle:${tab.id}`, titel: t('paletteRollTable', { name: tab.name }), stichwoerter: 'zufallstabelle random table',
        run: () => {
          const wurf = wuerfleTabelle(tab.entries);
          if (!wurf) return showToast(t('randomTableEmpty'), 'error');
          showToast(`${tab.name}: ${wurf.text}`, 'info');
          ipc?.invoke('diceLog:append', tabellenLogEintrag(tab.name, wurf)).catch(() => {});
        },
      });
    }

    if (spotlight) {
      for (const c of charaktere) {
        liste.push({
          id: `spotlight:${c.id}`, titel: t('paletteSpotlight', { name: c.name }), stichwoerter: 'spotlight zähler',
          run: () => speichereSpotlight(zaehle(spotlight, c.id)),
        });
      }
    }

    for (const h of handouts) {
      liste.push({
        id: `handout:${h.id}`, titel: t('paletteShowHandout', { name: h.title }), stichwoerter: 'handout spieler zeigen',
        run: () => zeigeSpielern({ title: h.title, text: h.text, imagePath: h.image_path }, t),
      });
    }

    for (const karte of karten) {
      liste.push({
        id: `karte:${karte.id}`, titel: t('paletteShowMap', { name: karte.name }), stichwoerter: 'map spieler',
        run: () => ipc?.invoke('meta:set', { key: 'activeMapId', value: String(karte.id) })
          .then(() => showToast(t('paletteMapShown', { name: karte.name }), 'success')).catch(() => {}),
      });
    }

    if (q.length >= 2) {
      for (const r of treffer) {
        liste.push({ id: `oeffnen:${r.type}:${r.id}`, titel: t('paletteOpen', { name: r.title, typ: r.typeLabel }), stichwoerter: q, run: () => springeZu(r.type, r.id) });
        if (PIN_TYPEN.includes(r.type)) {
          liste.push({
            id: `pin:${r.type}:${r.id}`,
            titel: t(angeheftet(r.type, r.id) ? 'paletteUnpin' : 'palettePin', { name: r.title }),
            stichwoerter: `${q} pinnwand pin`,
            run: () => pinUmschalten(r.type, r.id),
          });
        }
      }
      liste.push({ id: 'regeln', titel: t('paletteSearchRules', { q }), stichwoerter: q, run: () => onRegelsuche?.(q) });
    }
    return liste;
  }, [aktionen, anfrage, tabellen, karten, handouts, charaktere, spotlight, speichereSpotlight, treffer, angeheftet, pinUmschalten, onRegelsuche, ipc, t]);

  const sichtbar = useMemo(() => {
    // Formel, Suchtreffer und Regelsuche passen per Konstruktion zur Anfrage.
    const fest = alle.filter((a) => a.id === 'formel');
    const rest = filterePalette(alle.filter((a) => a.id !== 'formel'), anfrage, 12);
    return [...fest, ...rest];
  }, [alle, anfrage]);

  const ausfuehren = (aktion) => {
    if (!aktion) return;
    onClose();
    aktion.run();
  };

  const beiTaste = (e) => {
    if (e.key === 'Escape') onClose();
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAktiv((i) => Math.min(i + 1, sichtbar.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAktiv((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); ausfuehren(sichtbar[aktiv]); }
  };

  return (
    <div className="confirm-overlay" role="dialog" aria-modal="true" aria-label={t('paletteTitle')} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="search-modal palette">
        <div className="search-modal-input-row">
          <input
            autoFocus
            type="text"
            className="search-modal-input"
            placeholder={t('palettePlaceholder')}
            value={anfrage}
            onChange={(e) => { setAnfrage(e.target.value); setAktiv(0); }}
            onKeyDown={beiTaste}
            aria-label={t('paletteTitle')}
          />
        </div>
        <div className="search-modal-results" role="listbox">
          {sichtbar.length === 0 && <div className="search-modal-empty">{t('noResults')}</div>}
          {sichtbar.map((a, idx) => (
            <button
              type="button"
              role="option"
              aria-selected={idx === aktiv}
              key={a.id}
              className={`search-modal-result ${idx === aktiv ? 'is-active' : ''}`}
              onClick={() => ausfuehren(a)}
              onMouseEnter={() => setAktiv(idx)}
            >
              <span className="search-modal-result-title">{a.titel}</span>
            </button>
          ))}
        </div>
        <div className="search-modal-footer">
          <span>{t('searchNav')}</span>
          <span>{t('paletteHintRun')}</span>
          <span>{t('searchHintClose')}</span>
        </div>
      </div>
    </div>
  );
}
