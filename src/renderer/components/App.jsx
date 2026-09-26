import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useSystemTheme, resolveTheme } from '../hooks/useSystemTheme.js';
import { useLocale } from '../hooks/useLocale.js';
import { swallow as swallowError } from '../hooks/useSwallowError.js';
import { verbergeHandout, leseHandout } from '../utils/handout.js';
import { KI_AUFTRAG_EVENT, frageKi, recapAuftrag } from '../utils/kiAuftrag.js';
import { useSicherheit } from '../hooks/useSicherheit.js';
import { KULTUREN, erzeugeName } from '../../shared/namen.js';
import { kopiereName } from '../utils/namen.js';
import { schnellnotiz } from '../utils/schnellnotiz.js';
import { SPRUNG_EVENT, TYPE_TABS } from '../utils/springe.js';
import { useKalender } from '../hooks/useKalender.js';
import { beschreibeZeit } from '../../shared/kalender.js';
import { usePinnwand } from '../hooks/usePinnwand.js';
import PinnwandPanel from './PinnwandPanel.jsx';
import { HOTKEY_DEFAULTS } from '../../shared/constants.js';
import CommandPalette from './CommandPalette.jsx';
import AbendAbschluss from './AbendAbschluss.jsx';
import { vorstellen, naechsterMorgen } from '../../shared/kalender.js';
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

/** @param {{sprungziel: object|null, onSprungzielErledigt: () => void}} sprung siehe useSprungziel */
function renderActiveTab(id, sprung) {
  switch (id) {
    case 'dashboard':
      return <DashboardTab />;
    case 'story':
      return <StoryTab {...sprung} />;
    case 'dice':
      return <DiceTab />;
    case 'characters':
      return <CharacterTab {...sprung} />;
    case 'enemies':
      return <EnemyTab {...sprung} />;
    case 'items':
      return <ItemsTab {...sprung} />;
    case 'map':
      return <MapTab {...sprung} />;
    case 'log':
      return <LogTab {...sprung} />;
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
  // Zählt jeden Datenbankwechsel, auch auf dieselbe Kampagne (nach einer
  // Backup-Wiederherstellung). Dient als key des Tabs, damit der seine
  // Daten neu lädt.
  const [datenStand, setDatenStand] = useState(0);
  // Suchtreffer, den der Ziel-Tab öffnen soll (siehe useSprungziel).
  const [sprungziel, setSprungziel] = useState(null);
  const sprungzielErledigt = useCallback(() => setSprungziel(null), []);
  // Zurückgenommene Changelog-IDs (neueste zuletzt) und der neueste
  // Eintrag zum Zeitpunkt des letzten Rückgängigmachens — siehe handleUndo.
  const undoStackRef = useRef([]);
  const neuesterEintragRef = useRef(null);
  const [themeSetting, setThemeSetting] = useState('system');
  const [palette, setPalette] = useState('standard');
  const [searchOpen, setSearchOpen] = useState(false);
  // Suchbegriff, mit dem die Suche öffnet (aus der Befehlspalette).
  const [suchStart, setSuchStart] = useState('');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [abschlussOffen, setAbschlussOffen] = useState(false);
  const [playerOpen, setPlayerOpen] = useState(false);
  // Gegner-IDs eines frisch gebauten Encounters, die der Kampf-Tracker
  // beim Öffnen gleich als Teilnehmer übernehmen soll.
  const [encounterIds, setEncounterIds] = useState(null);
  // Ob gerade etwas gezielt im Spieler-Fenster steht. Nur dann macht ein
  // Knopf zum Leeren Sinn.
  const [handoutAktiv, setHandoutAktiv] = useState(false);
  const systemTheme = useSystemTheme();
  const [kalender, speichereKalender] = useKalender();
  const { pins } = usePinnwand();
  const [sicherheit, speichereSicherheit] = useSicherheit();
  const xKarteAktiv = Boolean(sicherheit?.xKarte);
  const toggleXKarte = useCallback(() => {
    if (sicherheit) void speichereSicherheit({ ...sicherheit, xKarte: !sicherheit.xKarte });
  }, [sicherheit, speichereSicherheit]);
  // Pinnwand ein-/ausgeblendet; gemerkt je Rechner.
  const [pinnwandOffen, setPinnwandOffen] = useState(() => {
    try { return localStorage.getItem('schirmwerk.pinnwand') !== 'zu'; } catch { return true; }
  });
  const togglePinnwand = useCallback(() => setPinnwandOffen((offen) => {
    try { localStorage.setItem('schirmwerk.pinnwand', offen ? 'zu' : 'auf'); } catch { /* nur bis zum Neustart */ }
    return !offen;
  }), []);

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
    // Ohne detail neu nachsehen: nach einer KI-Antwort, die per
    // show_to_players etwas gezeigt haben kann (useChat).
    const pruefen = () => api.invoke('meta:get', 'playerHandout')
      .then((roh) => setHandoutAktiv(Boolean(leseHandout(roh))))
      .catch(() => {});
    pruefen();
    const beiHandout = (e) => (typeof e.detail?.aktiv === 'boolean' ? setHandoutAktiv(e.detail.aktiv) : pruefen());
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

  // Sprung zu einem Eintrag aus einem Tab heraus (z.B. Beziehungsnetz).
  useEffect(() => {
    const beiSprung = (e) => {
      const { type, id } = e.detail || {};
      const tab = TYPE_TABS[type];
      if (!tab) return;
      setActiveTab(tab);
      setSprungziel({ type, id });
    };
    window.addEventListener(SPRUNG_EVENT, beiSprung);
    return () => window.removeEventListener(SPRUNG_EVENT, beiSprung);
  }, []);

  // "Abend abschliessen" lässt sich aus dem Log-Tab und der Palette öffnen.
  useEffect(() => {
    const oeffnen = () => setAbschlussOffen(true);
    window.addEventListener('schirmwerk:abendAbschluss', oeffnen);
    return () => window.removeEventListener('schirmwerk:abendAbschluss', oeffnen);
  }, []);

  // Ein Auftrag an die KI braucht ein sichtbares Chatfenster.
  useEffect(() => {
    const aufklappen = () => setChatCollapsed(false);
    window.addEventListener(KI_AUFTRAG_EVENT, aufklappen);
    return () => window.removeEventListener(KI_AUFTRAG_EVENT, aufklappen);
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
      api.on('campaign:switched', (_event, name) => {
        setActiveCampaign(String(name || 'default'));
        setDatenStand((n) => n + 1);
        // Changelog-IDs gelten nur in ihrer Datenbank.
        undoStackRef.current = [];
      }),
      // Das Fenster kann auch über seinen eigenen Schliessknopf verschwinden,
      // der Knopf hier muss das mitbekommen.
      api.on('player:state', (_event, offen) => setPlayerOpen(Boolean(offen))),
    ];
    return () => offs.forEach(off => off?.());
  }, []);

  // Keyboard shortcuts: Ctrl+1-N for tabs, Ctrl+K for combat, Ctrl+F search,
  // Ctrl+Z für Undo (letzter Changelog-Eintrag), Ctrl+Shift+Z für Redo.
  // Hotkeys sind in den Settings konfigurierbar.
  const [hotkeys, setHotkeys] = useState(HOTKEY_DEFAULTS);

  // Eine Abfrage für alles, was aus den Einstellungen gebraucht wird —
  // beim Start und nach jedem Schliessen des Einstellungsdialogs. Vorher
  // nur beim Start: geänderte Hotkeys wirkten erst nach einem Neustart,
  // und die gespeicherte Schriftgrösse erst, wenn man den Dialog öffnete.
  // Vorher holten zwei getrennte Effekte dasselbe Objekt — einer Palette
  // und Thema, dieser hier die Hotkeys. Steht bewusst hier unten und
  // nicht oben bei den anderen Effekten: setHotkeys wird erst ein paar
  // Zeilen darüber angelegt.
  useEffect(() => {
    const api = window?.electron?.ipc;
    if (settingsOpen || !api?.invoke) return;
    api.invoke('settings:get').then((res) => {
      if (Number.isFinite(res?.ui?.fontSize)) {
        document.documentElement.style.setProperty('--font-size-base', `${res.ui.fontSize}px`);
      }
      if (typeof res?.ui?.palette === 'string') {
        setPalette(res.ui.palette);
        // Auch direkt: der Dialog setzt das Attribut zur Vorschau selbst,
        // und bei unverändertem State liefe der Effekt oben nicht erneut —
        // eine verworfene Vorschau bliebe sonst stehen.
        document.documentElement.setAttribute('data-palette', res.ui.palette);
      }
      const gespeichert = res?.ui?.theme;
      if (gespeichert === 'dark' || gespeichert === 'light' || gespeichert === 'system') setThemeSetting(gespeichert);
      const hk = res?.ui?.hotkeys;
      if (hk) setHotkeys((prev) => ({ ...prev, ...hk }));
    }).catch(() => {});
  }, [settingsOpen]);

  // Strg+Z / Strg+Shift+Z. Rückgängig machen schreibt keinen eigenen
  // Changelog-Eintrag — deshalb merkt sich die Oberfläche, welche Einträge
  // sie schon zurückgenommen hat. Vorher nahm jedes Strg+Z wieder den
  // neuesten Eintrag (ab dem zweiten Mal wirkungslos), und Redo rief nur
  // noch einmal Undo auf.
  const aendereVerlauf = useCallback(async (kanal, id) => {
    const result = await window.electron.ipc.invoke(kanal, id);
    if (result?.ok) window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
    return Boolean(result?.ok);
  }, []);

  const handleUndo = useCallback(async () => {
    try {
      const entries = await window?.electron?.ipc?.invoke('changelog:getAll');
      if (!Array.isArray(entries)) return;
      // Schon per "KI-Änderungen zurücknehmen" verworfene Einträge
      // überspringen: Strg+Z nähme sie sonst ein zweites Mal zurück und
      // schiene wirkungslos.
      const ziel = entries.find((e) => !undoStackRef.current.includes(e.id) && !String(e.source ?? '').endsWith(':zurueck'));
      if (ziel && await aendereVerlauf('changelog:undo', ziel.id)) {
        undoStackRef.current.push(ziel.id);
        neuesterEintragRef.current = entries[0].id;
      }
    } catch (err) { swallowError(err, 'handleUndo'); }
  }, [aendereVerlauf]);

  const handleRedo = useCallback(async () => {
    const id = undoStackRef.current.at(-1);
    if (id == null) return;
    try {
      // Seit dem Rückgängigmachen etwas Neues geändert? Dann wäre Redo ein
      // Sprung über fremde Änderungen hinweg — die Kette ist zu Ende.
      const entries = await window.electron.ipc.invoke('changelog:getAll');
      if (entries?.[0]?.id !== neuesterEintragRef.current) {
        undoStackRef.current = [];
        return;
      }
      if (await aendereVerlauf('changelog:redo', id)) undoStackRef.current.pop();
    } catch (err) { swallowError(err, 'handleRedo'); }
  }, [aendereVerlauf]);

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
        setSuchStart('');
        setSearchOpen(prev => !prev);
        return;
      }
      if (e.code === hotkeys.palette) {
        e.preventDefault();
        setPaletteOpen(prev => !prev);
        return;
      }
      if (e.code === hotkeys.quickNote) {
        e.preventDefault();
        void schnellnotiz(t, kalender);
        return;
      }
      if (e.code === hotkeys.xCard) {
        // In Eingabefeldern bleibt Strg+X Ausschneiden.
        const ziel = e.target;
        if (ziel instanceof HTMLElement && (ziel.isContentEditable || ziel.tagName === 'INPUT' || ziel.tagName === 'TEXTAREA')) return;
        e.preventDefault();
        toggleXKarte();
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
  }, [handleUndo, handleRedo, hotkeys, toggleXKarte, t, kalender]);

  // Feste Aktionen der Befehlspalette; was von Daten abhängt (Tabellen,
  // Karten, Einträge), ergänzt die Palette selbst.
  const paletteAktionen = useMemo(() => {
    const liste = TABS.map((tab) => ({
      id: `tab:${tab.id}`, titel: t('paletteGoTo', { name: t(tab.i18nKey) }), stichwoerter: 'tab gehe',
      run: () => setActiveTab(tab.id),
    }));
    liste.push(
      { id: 'kampf', titel: t('paletteCombat'), stichwoerter: 'kampf combat initiative', run: () => setCombatOpen(true) },
      { id: 'spieler', titel: t('palettePlayerView'), stichwoerter: 'spielersicht beamer', run: () => void handleTogglePlayer() },
      { id: 'suche', titel: t('paletteSearch'), stichwoerter: 'suche finden', run: () => { setSuchStart(''); setSearchOpen(true); } },
      { id: 'chat', titel: t('paletteChat'), stichwoerter: 'ki chat', run: () => setChatCollapsed((c) => !c) },
      { id: 'kampagne', titel: t('paletteCampaign'), stichwoerter: 'kampagne backup export', run: () => setCampaignOpen(true) },
      { id: 'xkarte', titel: xKarteAktiv ? t('safetyXClear') : t('safetyXShow'), stichwoerter: 'x-karte sicherheit pause', run: toggleXKarte },
      { id: 'schnellnotiz', titel: t('quickNoteTitle'), stichwoerter: 'notiz schnell protokoll merken', run: () => void schnellnotiz(t, kalender) },
      { id: 'import', titel: t('importLabelShort'), stichwoerter: 'abenteuer import kaufabenteuer pdf', run: () => setCampaignOpen(true) },
      { id: 'recap', titel: t('recapPlayers'), stichwoerter: 'was bisher geschah recap zusammenfassung', run: () => frageKi(recapAuftrag(t)) },
      ...KULTUREN.map((k) => ({
        id: `name:${k}`, titel: t('paletteName', { kultur: t(`culture_${k}`) }), stichwoerter: 'name namen generator nsc',
        run: () => void kopiereName(erzeugeName(k), t),
      })),
      { id: 'abend', titel: t('eveningButton'), stichwoerter: 'abend abschliessen sitzung ende protokoll', run: () => setAbschlussOffen(true) },
      { id: 'einstellungen', titel: t('paletteSettings'), stichwoerter: 'einstellungen settings', run: () => setSettingsOpen(true) },
    );
    if (pins.length > 0) liste.push({ id: 'pinnwand', titel: t('palettePinboard'), stichwoerter: 'pinnwand', run: togglePinnwand });
    if (handoutAktiv) liste.push({ id: 'handout', titel: t('handoutClear'), stichwoerter: 'spieler handout', run: () => verbergeHandout(t) });
    if (kalender?.enabled) {
      liste.push(
        { id: 'zeit1h', titel: t('paletteTime', { schritt: t('kalPlus1h') }), stichwoerter: 'kalender zeit uhr', run: () => speichereKalender(vorstellen(kalender, 60)) },
        { id: 'zeit4h', titel: t('paletteTime', { schritt: t('kalPlus4h') }), stichwoerter: 'kalender zeit uhr', run: () => speichereKalender(vorstellen(kalender, 240)) },
        { id: 'morgen', titel: t('paletteTime', { schritt: t('kalNextMorning') }), stichwoerter: 'kalender zeit rast', run: () => speichereKalender(naechsterMorgen(kalender)) },
      );
    }
    return liste;
  }, [t, pins.length, handoutAktiv, kalender, speichereKalender, togglePinnwand, handleTogglePlayer, xKarteAktiv, toggleXKarte]);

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
            {kalender?.enabled && (
              <button
                type="button"
                className="app-header-button app-header-kalender"
                onClick={() => setActiveTab('dashboard')}
                title={t('kalTitle')}
              >
                {beschreibeZeit(kalender, t)}
              </button>
            )}
            {pins.length > 0 && (
              <button
                type="button"
                className={`app-header-button ${pinnwandOffen ? 'is-active' : ''}`}
                onClick={togglePinnwand}
                aria-pressed={pinnwandOffen}
                title={t('pinboardToggleTitle')}
              >
                {t('pinboardButton', { n: pins.length })}
              </button>
            )}
            <button
              type="button"
              className="app-header-button app-header-button--combat"
              onClick={() => setCombatOpen(true)}
              title={t('headerCombatTitle')}
            >
              {t('headerCombat')}
            </button>
            {xKarteAktiv && (
              <button
                type="button"
                className="app-header-button app-header-button--handout"
                onClick={toggleXKarte}
                title={t('safetyXTitle')}
              >
                {t('safetyXClear')}
              </button>
            )}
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
          {/* key: Nach einem Kampagnenwechsel zeigte der offene Tab sonst die
              alte Kampagne weiter — und ein offener Editor schrieb per
              Auto-Save einen alten Datensatz unter derselben ID in die neue. */}
          <main className="app-main-content" key={datenStand}>{renderActiveTab(activeTab, { sprungziel, onSprungzielErledigt: sprungzielErledigt })}</main>

          {pinnwandOffen && pins.length > 0 && <PinnwandPanel stand={`${activeTab}:${datenStand}`} />}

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
      {abschlussOffen && <AbendAbschluss onClose={() => setAbschlussOffen(false)} />}
      {paletteOpen && (
        <CommandPalette
          aktionen={paletteAktionen}
          onClose={() => setPaletteOpen(false)}
          onRegelsuche={(q) => { setSuchStart(q); setSearchOpen(true); }}
        />
      )}
      {searchOpen && <SearchModal
        startAnfrage={suchStart}
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={(tab, treffer) => {
          setActiveTab(tab);
          setSprungziel({ type: treffer.type, id: treffer.id });
        }}
      />}
    </div>
  );
}
