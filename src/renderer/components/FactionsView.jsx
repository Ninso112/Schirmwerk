// Fraktionen-Sub-View in StoryTab.

import React from 'react';
import { useT } from '../hooks/useT.js';
import EditorKopf from './EditorKopf.jsx';
import BekanntSchalter from './BekanntSchalter.jsx';
import { FACTION_ALIGNMENTS as ALIGNMENTS } from '../../shared/constants.js';
import { enumKey } from '../../shared/uiStrings.js';
import { klemmeAnsehen, ansehenKey, istFeindlich, wirdFeindlich, ANSEHEN_MIN, ANSEHEN_MAX } from '../../shared/ansehen.js';
import { showToast } from '../hooks/useToast.js';

export default function FactionsView({ factions, npcs, bearbeitung, onNewFaction, onToggleFactionNpc, onReorderFaction }) {
  const t = useT();
  const { edit: local, aendern: update, auswahlId: selectedFactionId, waehle: onSelectFaction } = bearbeitung;
  const ansehen = klemmeAnsehen(local?.reputation);

  const aendereAnsehen = (schritt) => {
    const neu = klemmeAnsehen(ansehen + schritt);
    if (neu === ansehen) return;
    update({ reputation: neu });
    if (wirdFeindlich(ansehen, neu)) showToast(t('reputationTurnedHostile', { name: local.name || t('factionNew') }), 'error');
  };

  return (
    <div className="story-body">
      <aside className="story-sidebar">
        <div className="story-sidebar-section">
          <div className="story-sidebar-header">
            <span>{t('factionsCount', { n: factions.length })}</span>
            <button type="button" className="story-add-btn" onClick={onNewFaction} title={t('factionNew')}>+</button>
          </div>
          <div className="story-tree">
            {factions.map((faction) => (
              <button
                key={faction.id}
                type="button"
                className={`story-scene-item ${faction.id === selectedFactionId ? 'is-selected' : ''}`}
                onClick={() => onSelectFaction(faction.id)}
                draggable
                onDragStart={(e) => { e.dataTransfer.setData('text/plain', String(faction.id)); e.dataTransfer.effectAllowed = 'move'; }}
                onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }}
                onDrop={(e) => {
                  e.preventDefault();
                  const fromId = Number(e.dataTransfer.getData('text/plain'));
                  if (Number.isInteger(fromId) && fromId !== faction.id) onReorderFaction?.(fromId, faction.id);
                }}
              >
                <span className={`faction-alignment-dot faction-alignment-dot--${(faction.alignment || 'Unbekannt').toLowerCase()}`} />
                <span className="story-scene-title">{faction.name}</span>
                <span className="story-scene-status-icon faction-alignment-label">{t(enumKey(faction.alignment || 'Unbekannt'))}</span>
                {klemmeAnsehen(faction.reputation) !== 0 && (
                  <span className={`faction-ansehen ${istFeindlich(faction.reputation) ? 'is-feindlich' : ''}`} title={t(ansehenKey(faction.reputation))}>
                    {faction.reputation > 0 ? '+' : ''}{klemmeAnsehen(faction.reputation)}
                  </span>
                )}
              </button>
            ))}
            {factions.length === 0 && <div className="story-empty">{t('noFactions')}</div>}
          </div>
        </div>
      </aside>

      <main className="story-main">
        {local ? (
          <div className="story-editor">
            <EditorKopf bearbeitung={bearbeitung} titelNeu={t('factionNew')} titelBearbeiten={t('factionEdit')} pinTyp="factions" />
            <div className="story-editor-form">
              <div className="story-field">
                <label className="story-label">{t('factionName')}</label>
                <input className="story-input" value={local.name || ''} onChange={(e) => update({ name: e.target.value })} placeholder={t('placeholderFactionName')} />
              </div>
              <BekanntSchalter wert={local.bekannt} onChange={(bekannt) => update({ bekannt })} className="story-field" />
              <div className="story-field">
                <label className="story-label">{t('factionAlignment')}</label>
                <select className="story-select" value={local.alignment || 'Unbekannt'} onChange={(e) => update({ alignment: e.target.value })}>
                  {ALIGNMENTS.map((a) => <option key={a} value={a}>{t(enumKey(a))}</option>)}
                </select>
              </div>
              <div className="story-field">
                <span className="story-label" id="faction-ansehen-label">{t('factionReputation')}</span>
                <div className="faction-ansehen-regler" role="group" aria-labelledby="faction-ansehen-label">
                  <button type="button" className="story-add-btn" onClick={() => aendereAnsehen(-1)} disabled={ansehen <= ANSEHEN_MIN} aria-label={t('reputationDown')}>−</button>
                  <span className={`faction-ansehen-wert ${istFeindlich(ansehen) ? 'is-feindlich' : ''}`} aria-live="polite">
                    {ansehen > 0 ? '+' : ''}{ansehen} · {t(ansehenKey(ansehen))}
                  </span>
                  <button type="button" className="story-add-btn" onClick={() => aendereAnsehen(1)} disabled={ansehen >= ANSEHEN_MAX} aria-label={t('reputationUp')}>+</button>
                </div>
              </div>
              <div className="story-field">
                <label className="story-label">{t('factionDescription')}</label>
                <textarea className="story-textarea" rows={3} value={local.description || ''} onChange={(e) => update({ description: e.target.value })} placeholder={t('placeholderFactionDesc')} />
              </div>
              <div className="story-field">
                <label className="story-label">{t('factionGoals')}</label>
                <textarea className="story-textarea" rows={3} value={local.goals || ''} onChange={(e) => update({ goals: e.target.value })} placeholder={t('placeholderFactionGoals')} />
              </div>
              <div className="story-field">
                <label className="story-label">{t('factionSecrets')}</label>
                <textarea className="story-textarea" rows={3} value={local.secrets || ''} onChange={(e) => update({ secrets: e.target.value })} placeholder={t('placeholderFactionSecrets')} />
              </div>
              <div className="story-field">
                <label className="story-label">{t('factionNPCs')}</label>
                <div className="story-npc-multi">
                  {npcs.map((npc) => {
                    const ids = Array.isArray(local.related_npc_ids) ? local.related_npc_ids : [];
                    return (
                      <label key={npc.id} className="story-npc-checkbox">
                        <input type="checkbox" checked={ids.includes(npc.id)} onChange={() => onToggleFactionNpc(npc.id)} />
                        {npc.name}
                      </label>
                    );
                  })}
                  {npcs.length === 0 && <span className="story-hint">{t('noNpcsYet')}</span>}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="story-placeholder">
            <p>{t('factionPick')}</p>
          </div>
        )}
      </main>
    </div>
  );
}
