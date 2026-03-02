import React from 'react';

export default function TabBar({ tabs, activeTab, onChange }) {
  return (
    <nav className="tabbar" aria-label="Haupt-Tabs">
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            className={`tabbar-tab ${isActive ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            <span className="tabbar-tab-icon" aria-hidden="true">
              {tab.icon}
            </span>
            <span className="tabbar-tab-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

