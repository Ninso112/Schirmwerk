// Beziehungsnetz im Story-Tab: NSCs, Orte, Fraktionen und Szenen als
// Graph. Ein Klick öffnet den Eintrag in seinem Tab.

import React, { useMemo, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { baueNetz, layoutNetz, NETZ_TYPEN } from '../../shared/beziehungsnetz.js';
import { springeZu } from '../utils/springe.js';

const BREITE = 1000;
const HOEHE = 700;
const TYPEN = [
  { typ: 'character', i18nKey: 'netzCharacters' },
  { typ: 'npc', i18nKey: 'netzNpcs' },
  { typ: 'location', i18nKey: 'netzLocations' },
  { typ: 'faction', i18nKey: 'netzFactions' },
  { typ: 'scene', i18nKey: 'netzScenes' },
];

const kurz = (text) => (text.length > 20 ? `${text.slice(0, 19)}…` : text);

export default function NetzView({ characters, npcs, locations, factions, scenes }) {
  const t = useT();
  const [sichtbar, setSichtbar] = useState({ character: true, npc: true, location: true, faction: true, scene: true });
  const [nurVerbundene, setNurVerbundene] = useState(true);
  const [hover, setHover] = useState(null);

  const netz = useMemo(() => {
    const { knoten, kanten } = baueNetz({
      characters: sichtbar.character ? characters : [],
      npcs: sichtbar.npc ? npcs : [],
      locations: sichtbar.location ? locations : [],
      factions: sichtbar.faction ? factions : [],
      scenes: sichtbar.scene ? scenes : [],
    });
    const verbunden = new Set(kanten.flat());
    const gezeigt = nurVerbundene ? knoten.filter((k) => verbunden.has(k.id)) : knoten;
    return { knoten: gezeigt, kanten, pos: layoutNetz(gezeigt, kanten, { breite: BREITE, hoehe: HOEHE }) };
  }, [characters, npcs, locations, factions, scenes, sichtbar, nurVerbundene]);

  // Beim Überfahren die direkten Nachbarn hervorheben, den Rest abblenden.
  const nachbarn = useMemo(() => {
    if (!hover) return null;
    const set = new Set([hover]);
    for (const [a, b] of netz.kanten) {
      if (a === hover) set.add(b);
      if (b === hover) set.add(a);
    }
    return set;
  }, [hover, netz.kanten]);

  const oeffnen = (k) => springeZu(NETZ_TYPEN[k.typ], k.eintragId);

  return (
    <div className="netz-view">
      <div className="netz-toolbar">
        {TYPEN.map(({ typ, i18nKey }) => (
          <label key={typ} className="netz-filter">
            <input
              type="checkbox"
              checked={sichtbar[typ]}
              onChange={() => setSichtbar((s) => ({ ...s, [typ]: !s[typ] }))}
            />
            <span className={`netz-punkt netz-punkt--${typ}`} aria-hidden="true" />
            {t(i18nKey)}
          </label>
        ))}
        <label className="netz-filter">
          <input type="checkbox" checked={nurVerbundene} onChange={() => setNurVerbundene((v) => !v)} />
          {t('netzOnlyConnected')}
        </label>
      </div>

      {netz.knoten.length === 0 ? (
        <div className="story-empty">{t('netzEmpty')}</div>
      ) : (
        <svg className="netz-svg" viewBox={`0 0 ${BREITE} ${HOEHE}`} role="img" aria-label={t('netzTitle')}>
          {netz.kanten.map(([a, b]) => {
            const pa = netz.pos.get(a);
            const pb = netz.pos.get(b);
            if (!pa || !pb) return null;
            const aktiv = !hover || a === hover || b === hover;
            return (
              <line key={`${a}|${b}`} x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y}
                className={`netz-kante ${aktiv ? '' : 'is-blass'}`} />
            );
          })}
          {netz.knoten.map((k) => {
            const p = netz.pos.get(k.id);
            const blass = nachbarn && !nachbarn.has(k.id);
            return (
              <g
                key={k.id}
                className={`netz-knoten netz-knoten--${k.typ} ${blass ? 'is-blass' : ''}`}
                transform={`translate(${p.x} ${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`${k.name} (${t(TYPEN.find((x) => x.typ === k.typ).i18nKey)})`}
                onClick={() => oeffnen(k)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); oeffnen(k); } }}
                onMouseEnter={() => setHover(k.id)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(k.id)}
                onBlur={() => setHover(null)}
              >
                <title>{k.name}</title>
                <circle r="11" />
                <text y="26" textAnchor="middle">{kurz(String(k.name ?? ''))}</text>
              </g>
            );
          })}
        </svg>
      )}
      <div className="netz-hint">{t('netzHint')}</div>
    </div>
  );
}
