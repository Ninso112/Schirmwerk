// Pinnwand: angeheftete Einträge als Spickzettel neben dem Chat. Titel
// öffnen den Eintrag, Zufallstabellen lassen sich direkt würfeln.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { usePinnwand } from '../hooks/usePinnwand.js';
import { springeZu } from '../utils/springe.js';
import { wuerfleTabelle, tabellenLogEintrag } from '../../shared/randomTables.js';
import { zeigeSpielern } from '../utils/handout.js';

// Pin-Typ → Kanal, Titelfeld und was in die Kurzfassung gehört.
const QUELLEN = {
  characters: { kanal: 'characters:getAll', titel: 'name', kurz: (e) => [e.profession, `LP ${e.hp_current}/${e.hp_max}`] },
  npcs: { kanal: 'npcs:getAll', titel: 'name', kurz: (e) => [e.role, `LP ${e.hp_current}/${e.hp_max}`, e.description] },
  locations: { kanal: 'locations:getAll', titel: 'name', kurz: (e) => [e.type, e.description, e.secrets] },
  story_scenes: { kanal: 'story:getAll', titel: 'title', kurz: (e) => [e.status, e.description, e.dm_notes] },
  quests: { kanal: 'quests:getAll', titel: 'title', kurz: (e) => [e.status, e.description] },
  factions: { kanal: 'factions:getAll', titel: 'name', kurz: (e) => [e.alignment, e.goals] },
  items: { kanal: 'items:getAll', titel: 'name', kurz: (e) => [e.category, e.effect] },
  notes: { kanal: 'notes:getAll', titel: 'title', kurz: (e) => [e.content] },
  clues: { kanal: 'clues:getAll', titel: 'title', kurz: (e, t) => [e.revealed ? t('clueRevealed') : t('clueHidden'), e.text] },
  handouts: { kanal: 'handouts:getAll', titel: 'title', kurz: (e) => [e.text] },
  random_tables: { kanal: 'randomTables:getAll', titel: 'name', kurz: (e, t) => [t('pinboardEntries', { n: e.entries?.length ?? 0 })] },
};

const kuerzen = (text, n = 220) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

export default function PinnwandPanel({ stand }) {
  const t = useT();
  const { pins, umschalten } = usePinnwand();
  const [daten, setDaten] = useState({});
  const [wuerfe, setWuerfe] = useState({});

  const ipc = window?.electron?.ipc;

  const laden = useCallback(async () => {
    if (!ipc?.invoke) return;
    const typen = [...new Set(pins.map((p) => p.type))];
    const listen = await Promise.all(typen.map((typ) => ipc.invoke(QUELLEN[typ].kanal).catch(() => [])));
    setDaten(Object.fromEntries(typen.map((typ, i) => [typ, Array.isArray(listen[i]) ? listen[i] : []])));
  }, [ipc, pins]);

  // laden setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void laden(); }, [laden, stand]);

  useEffect(() => {
    window.addEventListener('schirmwerk:undo', laden);
    return () => window.removeEventListener('schirmwerk:undo', laden);
  }, [laden]);

  const wuerfeln = (tabelle) => {
    const wurf = wuerfleTabelle(tabelle.entries);
    if (!wurf) return;
    setWuerfe((w) => ({ ...w, [tabelle.id]: wurf.text }));
    ipc?.invoke('diceLog:append', tabellenLogEintrag(tabelle.name, wurf)).catch(() => {});
  };

  return (
    <aside className="pinnwand" aria-label={t('pinboardTitle')}>
      <div className="pinnwand-titel">{t('pinboardTitle')}</div>
      {pins.length === 0 && <div className="pinnwand-leer">{t('pinboardEmpty')}</div>}
      {pins.map(({ type, id }) => {
        const quelle = QUELLEN[type];
        const eintrag = (daten[type] || []).find((e) => e.id === id);
        if (!eintrag) return null; // gelöscht oder noch nicht geladen
        const kurz = quelle.kurz(eintrag, t).map((x) => String(x ?? '').trim()).filter(Boolean);
        return (
          <div key={`${type}:${id}`} className="pinnwand-karte">
            <div className="pinnwand-kopf">
              <button type="button" className="pinnwand-name" onClick={() => springeZu(type, id)}>
                {eintrag[quelle.titel] || '—'}
              </button>
              <button type="button" className="pinnwand-weg" onClick={() => umschalten(type, id)} title={t('pinRemoveTitle')} aria-label={t('pinRemoveTitle')}>×</button>
            </div>
            {kurz.map((zeile, i) => <div key={i} className="pinnwand-zeile">{kuerzen(zeile)}</div>)}
            {type === 'handouts' && (
              <div className="pinnwand-wurf">
                <button type="button" className="pinnwand-wuerfeln" onClick={() => zeigeSpielern({ title: eintrag.title, text: eintrag.text, imagePath: eintrag.image_path }, t)}>
                  {t('handoutShow')}
                </button>
              </div>
            )}
            {type === 'random_tables' && (
              <div className="pinnwand-wurf">
                <button type="button" className="pinnwand-wuerfeln" onClick={() => wuerfeln(eintrag)}>{t('diceRollButton')}</button>
                {wuerfe[id] && <span className="pinnwand-ergebnis">{wuerfe[id]}</span>}
              </div>
            )}
          </div>
        );
      })}
    </aside>
  );
}
