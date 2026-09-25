// Oberer Teil der Vorbereitung: was die App selbst an Widersprüchen
// findet, welche Ziele stillstehen, und zwei Aufträge an die KI —
// Sitzung vorbereiten und erzählerische Widersprüche suchen. Beide laufen
// im Verlauf "Vorbereitung", damit sie den Spielabend nicht füllen.

import React, { useCallback, useEffect, useState } from 'react';
import { useT } from '../hooks/useT.js';
import { frageKi } from '../utils/kiAuftrag.js';
import { pruefeKonsistenz } from '../../shared/konsistenz.js';
import { stagnierendeZiele } from '../../shared/ziele.js';
import { vorbereitungsFakten } from '../../shared/vorbereitung.js';
import { KALENDER_META_KEY, leseKalender } from '../../shared/kalender.js';

async function ladeDaten(ipc) {
  const hole = (kanal, arg) => ipc.invoke(kanal, arg).then((l) => (Array.isArray(l) ? l : [])).catch(() => []);
  const [szenen, npcs, orte, quests, hinweise, hooks, charaktere, sessions, kalenderRoh] = await Promise.all([
    hole('story:getAll'), hole('npcs:getAll'), hole('locations:getAll'), hole('quests:getAll'),
    hole('clues:getAll'), hole('plotHooks:getAll'), hole('characters:getAll'), hole('sessions:getAll'),
    ipc.invoke('meta:get', KALENDER_META_KEY).catch(() => null),
  ]);
  const kalender = leseKalender(kalenderRoh);
  const daten = { szenen, npcs, orte, quests, hinweise, hooks, charaktere, sessions, kalender };
  return { ...daten, befunde: pruefeKonsistenz(daten) };
}

export default function VorbereitungsPruefung() {
  const t = useT();
  const [daten, setDaten] = useState(null);

  const laden = useCallback(() => {
    const ipc = window?.electron?.ipc;
    if (ipc?.invoke) ladeDaten(ipc).then(setDaten).catch(() => {});
  }, []);
  useEffect(() => {
    laden();
    // Nach Strg+Z oder einer KI-Änderung stimmen die Befunde sonst nicht mehr.
    window.addEventListener('schirmwerk:undo', laden);
    return () => window.removeEventListener('schirmwerk:undo', laden);
  }, [laden]);

  if (!daten) return null;
  const stillstand = stagnierendeZiele(daten.charaktere, daten.sessions);
  const befundText = daten.befunde.map((b) => `- ${t(b.key, b.params)}`).join('\n');

  const vorbereiten = () => frageKi(
    t('prepSessionPrompt', { fakten: vorbereitungsFakten(daten, t).map((z) => `- ${z}`).join('\n') || t('prepFactNone') }),
    { thread: 'vorbereitung' },
  );
  const kiPruefen = () => frageKi(t('consistencyPrompt', { befunde: befundText || t('consistencyNone') }), { thread: 'vorbereitung' });

  return (
    <div className="prep-section prep-pruefung">
      <h3 className="prep-section-title">{t('prepCheckTitle')}</h3>
      <div className="prep-section-content">
        {daten.befunde.length === 0 && stillstand.length === 0 && <div className="prep-empty">{t('consistencyNone')}</div>}
        <ul className="prep-befunde">
          {daten.befunde.map((b, i) => <li key={`${b.key}:${i}`}>{t(b.key, b.params)}</li>)}
          {stillstand.map((s) => <li key={`${s.name}:${s.ziel.id}`}>{t('goalStale', { name: s.name, ziel: s.ziel.text, n: s.abende })}</li>)}
        </ul>
        <div className="prep-note-actions">
          <button type="button" className="log-btn" onClick={laden}>{t('prepCheckAgain')}</button>
          <button type="button" className="log-btn" onClick={kiPruefen} title={t('consistencyAiTitle')}>{t('consistencyAi')}</button>
          <button type="button" className="log-btn log-btn--primary" onClick={vorbereiten} title={t('prepSessionTitle')}>{t('prepSession')}</button>
        </div>
      </div>
    </div>
  );
}
