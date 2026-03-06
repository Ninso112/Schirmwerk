import React, { useEffect, useState, useCallback } from 'react';
import TabBar from './TabBar.jsx';
import ChatPanel from './ChatPanel.jsx';
import StoryTab from './StoryTab.jsx';
import DiceTab from './DiceTab.jsx';
import CharacterTab from './CharacterTab.jsx';
import EnemyTab from './EnemyTab.jsx';
import MapTab from './MapTab.jsx';
import LogTab from './LogTab.jsx';
import SettingsDialog from './SettingsDialog.jsx';
import ConfirmToolDialog from './ConfirmToolDialog.jsx';

const TABS = [
  { id: 'story', label: 'Story', icon: '📖' },
  { id: 'dice', label: 'Würfel', icon: '🎲' },
  { id: 'characters', label: 'Charaktere', icon: '👥' },
  { id: 'enemies', label: 'Gegner', icon: '⚔️' },
  { id: 'map', label: 'Karte', icon: '🗺️' },
  { id: 'log', label: 'Log', icon: '📝' },
];

function renderActiveTab(id) {
  switch (id) {
    case 'story':
      return <StoryTab />;
    case 'dice':
      return <DiceTab />;
    case 'characters':
      return <CharacterTab />;
    case 'enemies':
      return <EnemyTab />;
    case 'map':
      return <MapTab />;
    case 'log':
      return <LogTab />;
    default:
      return null;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState('story');
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [chatWidth, setChatWidth] = useState(360);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const handleToggleChat = useCallback(() => {
    setChatCollapsed((prev) => !prev);
  }, []);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.on) return;
    const off = api.on('app:openSettings', () => setSettingsOpen(true));
    return () => off?.();
  }, []);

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
            <div className="app-header-title">Schirmwerk</div>
            <div className="app-header-subtitle">HTBAH Spielleitungs-Assistent (Basislayout)</div>
          </div>
          <button type="button" className="app-header-button" onClick={() => setSettingsOpen(true)}>
            Einstellungen
          </button>
        </div>
      </header>

      <div className="app-shell">
        <TabBar tabs={TABS} activeTab={activeTab} onChange={setActiveTab} />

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

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ConfirmToolDialog />
    </div>
  );
}

