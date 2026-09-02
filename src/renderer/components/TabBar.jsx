import React from 'react';
import { useT } from '../hooks/useT.js';

export default function TabBar({ tabs, activeTab, onChange }) {
  const t = useT();
  return (
    <nav className="tabbar" aria-label={t('tabbarAria')}>
      {tabs.map((tab) => {
        const isActive = tab.id === activeTab;
        return (
          <button
            key={tab.id}
            type="button"
            className={`tabbar-tab ${isActive ? 'is-active' : ''}`}
            onClick={() => onChange(tab.id)}
          >
            <span className="tabbar-tab-label">{tab.label}</span>
          </button>
        );
      })}
    </nav>
  );
}

