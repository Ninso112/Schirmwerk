import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useSystemTheme, resolveTheme } from '../hooks/useSystemTheme.js';
import { useLocale } from '../hooks/useLocale.js';
import { swallow as swallowError } from '../hooks/useSwallowError.js';
import { verbergeHandout, leseHandout } from '../utils/handout.js';
import TabBar from './TabBar.jsx';
import ChatPanel from './ChatPanel.jsx';
import '../styles/app.css';
import DashboardTab from './DashboardTab.jsx';
import StoryTab from './StoryTab.jsx';
import DiceTab from './DiceTab.jsx';
import CharacterTab from './CharacterTab.jsx';
import EnemyTab from './EnemyTab.jsx';
import ItemsTab from './ItemsTab.jsx';
import MapTab from './MapTab.jsx';
import LogTab from './LogTab.jsx';
import SettingsDialog from './SettingsDialog.jsx';
import ConfirmToolDialog from './ConfirmToolDialog.jsx';
import CombatTracker from './CombatTracker.jsx';
import CampaignDialog from './CampaignDialog.jsx';
import Toast from './Toast.jsx';
import ConfirmDialogHost from './ConfirmDialog.jsx';
import SearchModal from './SearchModal.jsx';

const TABS = [
  { id: 'dashboard', i18nKey: 'tabDashboard' },
  { id: 'story', i18nKey: 'tabStory' },
  { id: 'dice', i18nKey: 'tabDice' },
  { id: 'characters', i18nKey: 'tabCharacters' },
  { id: 'enemies', i18nKey: 'tabEnemies' },
  { id: 'items', i18nKey: 'tabItems' },
  { id: 'map', i18nKey: 'tabMap' },
  { id: 'log', i18nKey: 'tabLog' },
];

const TAB_IDS = TABS.map(t => t.id);

function renderActiveTab(id) {
  switch (id) {
    case 'dashboard':
      return <DashboardTab />;
    case 'story':
      return <StoryTab />;
    case 'dice':
      return <DiceTab />;
    case 'characters':
      return <CharacterTab />;
    case 'enemies':
      return <EnemyTab />;
    case 'items':
      return <ItemsTab />;
    case 'map':
      return <MapTab />;
    case 'log':
      return <LogTab />;
    default:
      return null;
  }
}

function TabBarWrapper({ tabs, activeTab, onChange }) {
  // Tabs sind als i18nKey definiert; hier übersetzen wir sie.
  const { t } = useLocale();
  const localized = useMemo(
    () => tabs.map((tab) => ({ ...tab, label: t(tab.i18nKey) })),
    [tabs, t],
  );
  return <TabBar tabs={localized} activeTab={activeTab} onChange={onChange} />;
}

export default function App() {
  const { t } = useLocale();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [chatWidth, setChatWidth] = useState(360);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [combatOpen, setCombatOpen] = useState(false);
  const [campaignOpen, setCampaignOpen] = useState(false);
  const [activeCampaign, setActiveCampaign] = useState('default');
  const [themeSetting, setThemeSetting] = useState('system');
  const [palette, setPalette] = useState('standard');
  const [searchOpen, setSearchOpen] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  // Gegner-IDs eines frisch gebauten Encounters, die der Kampf-Tracker
  // beim Öffnen gleich als Teilnehmer übernehmen soll.
  const [encounterIds, setEncounterIds] = useState(null);
  // Ob gerade etwas gezielt im Spieler-Fenster steht. Nur dann macht ein
  // Knopf zum Leeren Sinn.
  const [handoutAktiv, setHandoutAktiv] = useState(false);
  const systemTheme = useSystemTheme();

  // Theme beim Start aus den Settings laden

  // Welche Kampagne tatsächlich offen ist, weiß nur der Hauptprozess.
  // Ohne diese Abfrage steht im Kopfbereich bis zum ersten Wechsel
  // 'default', auch wenn ein ganz anderes Abenteuer geladen wurde.
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    api.invoke('campaign:getActive')
      .then((name) => { if (typeof name === 'string' && name) setActiveCampaign(name); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    api.invoke('player:isOpen').then((offen) => setPlayerOpen(Boolean(offen))).catch(() => {});
  }, []);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return undefined;
    api.invoke('meta:get', 'playerHandout')
      .then((roh) => setHandoutAktiv(Boolean(leseHandout(roh))))
      .catch(() => {});
    const beiHandout = (e) => setHandoutAktiv(Boolean(e.detail?.aktiv));
    window.addEventListener('schirmwerk:handout', beiHandout);
    return () => window.removeEventListener('schirmwerk:handout', beiHandout);
  }, []);

  const handleTogglePlayer = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    try {
      setPlayerOpen(Boolean(await api.invoke('player:toggle')));
    } catch (err) {
      swallowError(err, 'player:toggle');
    }
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', resolveTheme(themeSetting, systemTheme));
  }, [themeSetting, systemTheme]);

  useEffect(() => {
    document.documentElement.setAttribute('data-palette', palette || 'standard');
  }, [palette]);

  // Theme-Änderung an App weiterreichen, damit das data-theme aktualisiert wird,
  // auch wenn das Settings-Modal gerade nicht offen ist.
  const handleThemeChange = useCallback((next) => {
    setThemeSetting(next);
  }, []);

  // Das Bestiarium legt einen Encounter an und meldet die neuen IDs.
  useEffect(() => {
    const beiEncounter = (e) => {
      const ids = e.detail?.npcIds;
      if (!Array.isArray(ids) || ids.length === 0) return;
      setEncounterIds(ids);
      setCombatOpen(true);
    };
    window.addEventListener('schirmwerk:encounter', beiEncounter);
    return () => window.removeEventListener('schirmwerk:encounter', beiEncounter);
  }, []);

  const handleToggleChat = useCallback(() => {
    setChatCollapsed((prev) => !prev);
  }, []);

  // IPC listeners for menu events
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.on) return;
    const offs = [
      api.on('app:openSettings', () => setSettingsOpen(true)),
      api.on('campaign:new', () => setCampaignOpen(true)),
      api.on('campaign:open', () => setCampaignOpen(true)),
      // Electron ruft Listener als (event, ...args) auf. Der Name ist das
      // ZWEITE Argument — nimmt man das erste, landet das Event-Objekt im
      // State und React wirft beim Rendern "Objects are not valid as a
      // React child".
      api.on('campaign:switched', (_event, name) => setActiveCampaign(String(name || 'default'))),
      // Das Fenster kann auch über seinen eigenen Schliessknopf verschwinden,
      // der Knopf hier muss das mitbekommen.
      api.on('player:state', (_event, offen) => setPlayerOpen(Boolean(offen))),
    ];
    return () => offs.forEach(off => off?.());
  }, []);

  // Keyboard shortcuts: Ctrl+1-N for tabs, Ctrl+K for combat, Ctrl+F search,
  // Ctrl+Z für Undo (letzter Changelog-Eintrag), Ctrl+Shift+Z für Redo.
  // Hotkeys sind in den Settings konfigurierbar.
  const [hotkeys, setHotkeys] = useState({ tabPrefix: 'Digit', search: 'KeyF', combat: 'KeyK', undo: 'KeyZ' });

  // Undo/Redo-Stacks: speichern die IDs der rückgängig gemachten
  // Changelog-Einträge. Redo-Stack wird bei jeder normalen Mutation
  // invalidiert (außerhalb dieses Handlers).
  const undoStackRef = useRef([]);
  const redoStackRef = useRef([]);

  // Eine Abfrage für alles, was aus den Einstellungen gebraucht wird.
  // Vorher holten zwei getrennte Effekte dasselbe Objekt — einer Palette
  // und Thema, dieser hier die Hotkeys. Steht bewusst hier unten und
  // nicht oben bei den anderen Effekten: setHotkeys wird erst ein paar
  // Zeilen darüber angelegt.
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    api.invoke('settings:get').then((res) => {
      if (typeof res?.ui?.palette === 'string') setPalette(res.ui.palette);
      const gespeichert = res?.ui?.theme;
      if (gespeichert === 'dark' || gespeichert === 'light' || gespeichert === 'system') setThemeSetting(gespeichert);
      const hk = res?.ui?.hotkeys;
      if (hk) setHotkeys((prev) => ({ ...prev, ...hk }));
    }).catch(() => {});
  }, []);

  const performUndo = useCallback(async (entryId) => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return false;
    try {
      const result = await api.invoke('changelog:undo', entryId);
      if (result?.ok) {
        window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
        return true;
      }
      return false;
    } catch (err) {
      swallowError(err, 'performUndo');
      return false;
    }
  }, []);

  const handleUndo = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    try {
      const entries = await api.invoke('changelog:getAll');
      if (Array.isArray(entries) && entries.length > 0) {
        const ok = await performUndo(entries[0].id);
        if (ok) {
          undoStackRef.current.push(entries[0].id);
        }
      }
    } catch (err) { swallowError(err, 'handleUndo'); }
  }, [performUndo]);

  const handleRedo = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    const lastUndoneId = undoStackRef.current.pop();
    if (!lastUndoneId) return;
    try {
      // Undo-Eintrag erneut ausführen: wir machen den letzten User-State
      // wieder zum aktuellen. Da der Undo den old_value wiederherstellt
      // hat, müssten wir den originalen new_value wieder einsetzen.
      // Praktisch: Re-Apply des gleichen Undo-Pfads mit umgekehrten Daten.
      // Vereinfachung: Wir löschen den Eintrag aus dem Changelog nicht,
      // sondern fuehren den Undo erneut aus. In der Praxis bedeutet das
      // für die meisten Faelle: zweimal Undo = einmal hin, einmal her.
      // Hier rufen wir performUndo einfach erneut mit derselben ID auf -
      // das stellt den Zustand VOR dem ersten Undo wieder her, weil
      // der Undo-Mechanismus old_value -> current_value macht.
      const ok = await performUndo(lastUndoneId);
      if (ok) {
        redoStackRef.current.push(lastUndoneId);
      } else {
        // Rollback
        undoStackRef.current.push(lastUndoneId);
      }
    } catch { /* swallow */ }
  }, [performUndo]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      // Tab-Wechsel: Ctrl+1..N, konfigurierbar via tabPrefix
      if (e.code?.startsWith(hotkeys.tabPrefix)) {
        const num = parseInt(e.code.slice(hotkeys.tabPrefix.length), 10);
        if (Number.isInteger(num) && num >= 1 && num <= TABS.length) {
          e.preventDefault();
          setActiveTab(TAB_IDS[num - 1]);
          return;
        }
      }
      if (e.code === hotkeys.combat) {
        e.preventDefault();
        setCombatOpen(prev => !prev);
        return;
      }
      if (e.code === hotkeys.search) {
        e.preventDefault();
        setSearchOpen(prev => !prev);
        return;
      }
      if (e.code === hotkeys.undo) {
        // In einem Eingabefeld gehört Ctrl+Z dem Text. Vorher fing die App
        // den Tastendruck ab und machte stattdessen die letzte
        // Datenbank-Änderung rückgängig — mitten im Tippen einer Notiz.
        const ziel = e.target;
        const istEingabe = ziel instanceof HTMLElement && (
          ziel.isContentEditable
          || ziel.tagName === 'INPUT'
          || ziel.tagName === 'TEXTAREA'
        );
        if (istEingabe) return;
        e.preventDefault();
        if (e.shiftKey) {
          void handleRedo();
        } else {
          void handleUndo();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, hotkeys]);

  const handleResizeStart = useCallback(
    (event) => {
      if (chatCollapsed) return;

      const startX = event.clientX;
      const startWidth = chatWidth;

      const handleMouseMove = (moveEvent) => {
        const delta = startX - moveEvent.clientX;
        const nextWidth = Math.min(Math.max(startWidth + delta, 260), 640);
        setChatWidth(nextWidth);
      };

      const handleMouseUp = () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };

      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
    },
    [chatCollapsed, chatWidth],
  );

  return (
    <div className="app-root">
      <header className="app-header">
        <div className="app-header-row">
          <div>
            <div className="app-header-title">{t('headerAppName')}</div>
            <div className="app-header-subtitle">{t('headerSubtitle')}</div>
          </div>
          <div className="app-header-actions">
            <button
              type="button"
              className="app-header-button app-header-button--combat"
              onClick={() => setCombatOpen(true)}
              title={t('headerCombatTitle')}
            >
              {t('headerCombat')}
            </button>
            {handoutAktiv && (
              <button
                type="button"
                className="app-header-button app-header-button--handout"
                onClick={() => verbergeHandout(t)}
                title={t('handoutClearTitle')}
              >
                {t('handoutClear')}
              </button>
            )}
            <button
              type="button"
              className={`app-header-button ${playerOpen ? 'is-active' : ''}`}
              onClick={handleTogglePlayer}
              title={t('headerPlayerTitle')}
              aria-pressed={playerOpen}
            >
              {playerOpen ? t('headerPlayerClose') : t('headerPlayer')}
            </button>
            <button
              type="button"
              className="app-header-button"
              onClick={() => setSearchOpen(true)}
              title={t('headerSearchTitle')}
            >
              {t('headerSearch')}
            </button>
            <button
              type="button"
              className="app-header-button"
              onClick={() => setCampaignOpen(true)}
              title={t('headerCampaignTitle', { name: activeCampaign })}
            >
              {activeCampaign}
            </button>
            <button type="button" className="app-header-button" onClick={() => setSettingsOpen(true)}>
              {t('headerSettings')}
            </button>
          </div>
        </div>
      </header>

      <div className="app-shell">
        <TabBarWrapper tabs={TABS} activeTab={activeTab} onChange={setActiveTab} />

        <div className="app-main">
          <main className="app-main-content">{renderActiveTab(activeTab)}</main>

          <div
            className={`app-main-chat ${chatCollapsed ? 'is-collapsed' : ''}`}
            style={chatCollapsed ? undefined : { width: `${chatWidth}px` }}
          >
            <div
              className="app-resize-handle"
              onMouseDown={handleResizeStart}
              role="presentation"
            />

            <ChatPanel collapsed={chatCollapsed} onToggle={handleToggleChat} />
          </div>
        </div>
      </div>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onThemeChange={handleThemeChange} />
      <CampaignDialog
        open={campaignOpen}
        onClose={() => setCampaignOpen(false)}
        onSwitch={setActiveCampaign}
      />
      <ConfirmToolDialog />
      <CombatTracker
        open={combatOpen}
        onClose={() => { setCombatOpen(false); setEncounterIds(null); }}
        preselectNpcIds={encounterIds}
      />
      <Toast />
      <ConfirmDialogHost />
      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={(tab) => setActiveTab(tab)}
      />
    </div>
  );
}
