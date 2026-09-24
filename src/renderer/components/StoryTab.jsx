import React, { useState, useEffect, useCallback } from 'react';
import { promptDialog } from './ConfirmDialog.jsx';
import { useEintragBearbeiten } from '../hooks/useEintragBearbeiten.js';
import { useT } from '../hooks/useT.js';
import { useSprungziel } from '../hooks/useSprungziel.js';
import FactionsView from './FactionsView.jsx';
import QuestsView from './QuestsView.jsx';
import NetzView from './NetzView.jsx';
import CluesView from './CluesView.jsx';
import ScenesView, { szenenReihenfolge } from './ScenesView.jsx';
import '../styles/story.css';
import { zeigeFehler } from '../hooks/useToast.js';

function SubtabButton({ id, active, setActive, i18nKey, t, n }) {
  return (
    <button
      type="button"
      className={`story-subtab ${active === id ? 'is-active' : ''}`}
      onClick={() => setActive(id)}
    >
      {n !== undefined ? t(i18nKey, { n }) : t(i18nKey)}
    </button>
  );
}

/** Eintrag `fromId` vor `toId` schieben; unbekannte IDs lassen die Liste stehen. */
function verschiebe(liste, fromId, toId) {
  const fromIdx = liste.findIndex((e) => e.id === fromId);
  const toIdx = liste.findIndex((e) => e.id === toId);
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return liste;
  const next = [...liste];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return next;
}

export default function StoryTab({ sprungziel = null, onSprungzielErledigt } = {}) {
  const t = useT();
  const [activeSubTab, setActiveSubTab] = useState('szenen');

  const [scenes, setScenes] = useState([]);
  const [plotHooks, setPlotHooks] = useState([]);
  const [npcs, setNpcs] = useState([]);
  const [locations, setLocations] = useState([]);
  const [view, setView] = useState('tree');
  const [quests, setQuests] = useState([]);
  const [factions, setFactions] = useState([]);
  const [characters, setCharacters] = useState([]);
  const [clues, setClues] = useState([]);

  const szene = useEintragBearbeiten({
    domaene: 'story', liste: scenes, setListe: setScenes, aktiv: activeSubTab === 'szenen',
    loeschDialog: { title: t('dialogDeleteScene'), message: t('dialogDeleteSceneMsg'), confirmLabel: t('delete') },
  });
  const quest = useEintragBearbeiten({
    domaene: 'quests', liste: quests, setListe: setQuests, aktiv: activeSubTab === 'quests',
    loeschDialog: { title: t('dialogDeleteQuest'), message: t('dialogDeleteQuestMsg'), confirmLabel: t('delete') },
  });
  const fraktion = useEintragBearbeiten({
    domaene: 'factions', liste: factions, setListe: setFactions, aktiv: activeSubTab === 'fraktionen',
    loeschDialog: { title: t('dialogDeleteFaction'), message: t('dialogDeleteFactionMsg'), confirmLabel: t('delete') },
  });

  const hinweis = useEintragBearbeiten({
    domaene: 'clues', liste: clues, setListe: setClues, aktiv: activeSubTab === 'hinweise',
    loeschDialog: { title: t('clueDelete'), message: t('clueDeleteMsg'), confirmLabel: t('delete') },
  });

  // Suchtreffer öffnen: passenden Unterreiter zeigen, Eintrag auswählen.
  const oeffneIn = (reiter, bearbeitung) => (eintrag) => {
    setActiveSubTab(reiter);
    if (reiter === 'szenen') setView('tree');
    bearbeitung?.waehle(eintrag.id);
  };
  useSprungziel(sprungziel, 'story_scenes', scenes, oeffneIn('szenen', szene), onSprungzielErledigt);
  useSprungziel(sprungziel, 'plot_hooks', plotHooks, oeffneIn('szenen'), onSprungzielErledigt);
  useSprungziel(sprungziel, 'quests', quests, oeffneIn('quests', quest), onSprungzielErledigt);
  useSprungziel(sprungziel, 'factions', factions, oeffneIn('fraktionen', fraktion), onSprungzielErledigt);
  useSprungziel(sprungziel, 'clues', clues, oeffneIn('hinweise', hinweis), onSprungzielErledigt);

  const ipc = window?.electron?.ipc;

  const loadData = useCallback(async () => {
    if (!ipc?.invoke) return;
    try {
      const [s, ph, n, l, q, f, c, h] = await Promise.all([
        ipc.invoke('story:getAll').catch(() => []),
        ipc.invoke('plotHooks:getAll').catch(() => []),
        ipc.invoke('npcs:getAll').catch(() => []),
        ipc.invoke('locations:getAll').catch(() => []),
        ipc.invoke('quests:getAll').catch(() => []),
        ipc.invoke('factions:getAll').catch(() => []),
        ipc.invoke('characters:getAll').catch(() => []),
        ipc.invoke('clues:getAll').catch(() => []),
      ]);
      setScenes(s || []);
      setPlotHooks(ph || []);
      setNpcs(n || []);
      setLocations(l || []);
      setQuests(q || []);
      setFactions(f || []);
      setCharacters(c || []);
      setClues(h || []);
    } catch (e) {
      console.error('StoryTab load error:', e);
    }
  }, [ipc]);

  // loadData setzt State erst nach await — kein kaskadierendes Rendern.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadData(); }, [loadData]);

  // Auf Undo-Event reagieren: Daten neu laden
  useEffect(() => {
    const handler = () => loadData();
    window.addEventListener('schirmwerk:undo', handler);
    return () => window.removeEventListener('schirmwerk:undo', handler);
  }, [loadData]);

  // Group scenes by act → chapter
  const tree = {};
  for (const scene of scenes) {
    const act = scene.act || 1;
    const chapter = scene.chapter || 1;
    if (!tree[act]) tree[act] = {};
    if (!tree[act][chapter]) tree[act][chapter] = [];
    tree[act][chapter].push(scene);
  }

  const handleNewScene = () => {
    // Ans Ende der Timeline, wie createScene es in der Datenbank tut.
    const sortOrder = Math.max(0, ...scenes.map((sc) => sc.sort_order || 0)) + 1;
    szene.neu({ title: '', description: '', act: 1, chapter: 1, sort_order: sortOrder, status: 'Geplant', dm_notes: '', linked_npc_ids: [], linked_location_id: null });
  };

  const handleResolveHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:resolve', hookId);
    setPlotHooks((prev) => prev.map((h) => (h.id === hookId ? { ...h, resolved: 1 } : h)));
  };

  // Drag-and-Drop in der Timeline: Szene A vor Szene B, dann die ganze
  // Reihenfolge in einem Aufruf speichern (vorher ein Update je Szene,
  // jedes mit eigenem Changelog-Eintrag).
  const handleReorderScene = useCallback((fromId, toId) => {
    // In Anzeigereihenfolge der Timeline, nicht in der des State: frisch
    // angelegte oder umgehängte Szenen stehen dort noch am Ende.
    const sortiert = [...scenes].sort(szenenReihenfolge);
    const next = verschiebe(sortiert, fromId, toId);
    if (next === sortiert) return;
    setScenes(next.map((s, i) => ({ ...s, sort_order: i + 1 })));
    ipc?.invoke('story:reorder', next.map((s) => s.id)).catch(() => {});
  }, [scenes, ipc]);

  // DnD-Reihenfolge für Quests, Fraktionen und Plot-Hooks: sofort
  // anzeigen, dann die ganze Reihenfolge in einem Aufruf speichern.
  const sortiereUm = useCallback((liste, setListe, kanal, fromId, toId) => {
    const next = verschiebe(liste, fromId, toId);
    if (next === liste) return;
    setListe(next);
    ipc?.invoke(kanal, next.map((e) => e.id)).catch(() => {});
  }, [ipc]);
  const handleReorderQuest = useCallback((fromId, toId) => sortiereUm(quests, setQuests, 'quests:reorder', fromId, toId), [quests, sortiereUm]);
  const handleReorderFaction = useCallback((fromId, toId) => sortiereUm(factions, setFactions, 'factions:reorder', fromId, toId), [factions, sortiereUm]);
  const handleReorderHook = useCallback((fromId, toId) => sortiereUm(plotHooks, setPlotHooks, 'plotHooks:reorder', fromId, toId), [plotHooks, sortiereUm]);

  const handleNewHook = async () => {
    const desc = await promptDialog({
      title: t('sceneAddHook'),
      label: 'Beschreibung',
      confirmLabel: t('create'),
    });
    if (!desc?.trim()) return;
    const newId = await ipc.invoke('plotHooks:create', { description: desc.trim() });
    setPlotHooks((prev) => [...prev, { id: newId, description: desc.trim(), resolved: 0 }]);
  };

  const handleDeleteHook = async (hookId) => {
    if (!ipc?.invoke) return;
    await ipc.invoke('plotHooks:delete', hookId);
    setPlotHooks((prev) => prev.filter((h) => h.id !== hookId));
  };

  const openHooks = plotHooks.filter(h => !h.resolved);
  const closedHooks = plotHooks.filter(h => h.resolved);
  const questCount = quests.filter(q => q.status === 'Aktiv').length;
  const factionCount = factions.length;

  // NSC in einer Id-Liste des Bearbeitungsstands an- oder abwählen.
  const toggleId = (bearbeitung, feld) => (npcId) => {
    const ids = Array.isArray(bearbeitung.edit?.[feld]) ? bearbeitung.edit[feld] : [];
    bearbeitung.aendern({ [feld]: ids.includes(npcId) ? ids.filter((id) => id !== npcId) : [...ids, npcId] });
  };

  return (
    <section className="tab-page story-tab">
      <header className="story-header">
        <h1 className="tab-page-title">{t('tabStory')}</h1>
        <div className="story-subtabs">
          <SubtabButton id="szenen" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subScenes" t={t} n={scenes.length} />
          <SubtabButton id="quests" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subQuestsBtn" t={t} n={questCount} />
          <SubtabButton id="fraktionen" active={activeSubTab} setActive={setActiveSubTab} i18nKey="subFactionsBtn" t={t} n={factionCount} />
          <SubtabButton id="hinweise" active={activeSubTab} setActive={setActiveSubTab} i18nKey="cluesTab" t={t} n={clues.filter((c) => !c.revealed).length} />
          <SubtabButton id="netz" active={activeSubTab} setActive={setActiveSubTab} i18nKey="netzTitle" t={t} />
        </div>
        {activeSubTab === 'szenen' && (
          <div className="story-view-toggle">
            <button type="button" className={`story-view-btn ${view === 'tree' ? 'is-active' : ''}`} onClick={() => setView('tree')}>{t('viewTree')}</button>
            <button type="button" className={`story-view-btn ${view === 'timeline' ? 'is-active' : ''}`} onClick={() => setView('timeline')}>{t('viewTimeline')}</button>
          </div>
        )}
      </header>

      {activeSubTab === 'szenen' && (
        <ScenesView
          scenes={scenes}
          npcs={npcs}
          locations={locations}
          plotHooks={plotHooks}
          openHooks={openHooks}
          closedHooks={closedHooks}
          tree={tree}
          view={view}
          setView={setView}
          bearbeitung={szene}
          onNewScene={handleNewScene}
          onNewHook={handleNewHook}
          onResolveHook={handleResolveHook}
          onDeleteHook={handleDeleteHook}
          onToggleNpc={toggleId(szene, 'linked_npc_ids')}
          onReorderScene={handleReorderScene}
          onReorderHook={handleReorderHook}
        />
      )}

      {activeSubTab === 'quests' && (
        <QuestsView
          quests={quests}
          bearbeitung={quest}
          onNewQuest={() => quest.neu({ title: '', description: '', status: 'Aktiv', reward: '', priority: 'Normal' })}
          onReorderQuest={handleReorderQuest}
        />
      )}

      {activeSubTab === 'fraktionen' && (
        <FactionsView
          factions={factions}
          npcs={npcs}
          bearbeitung={fraktion}
          onNewFaction={() => fraktion.neu({ name: '', description: '', alignment: 'Unbekannt', goals: '', secrets: '', related_npc_ids: [] })}
          onToggleFactionNpc={toggleId(fraktion, 'related_npc_ids')}
          onReorderFaction={handleReorderFaction}
        />
      )}
      {activeSubTab === 'hinweise' && (
        <CluesView
          clues={clues}
          scenes={scenes}
          locations={locations}
          bearbeitung={hinweis}
          onNewClue={() => hinweis.neu({ title: '', text: '', revealed: 0, linked_scene_id: null, linked_location_id: null, notes: '' })}
          onToggleRevealed={async (clue) => {
            // Direkt aus der Liste: ohne Editor, sofort gespeichert.
            const revealed = clue.revealed ? 0 : 1;
            try {
              await ipc.invoke('clues:update', { id: clue.id, data: { revealed } });
              await loadData();
            } catch (err) { zeigeFehler(err); }
          }}
        />
      )}
      {activeSubTab === 'netz' && (
        <NetzView characters={characters} npcs={npcs} locations={locations} factions={factions} scenes={scenes} />
      )}
    </section>
  );
}
