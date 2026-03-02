import React from 'react';

export default function StoryTab() {
  return (
    <section className="tab-page">
      <header className="tab-page-header">
        <h1 className="tab-page-title">📖 Story</h1>
        <p className="tab-page-subtitle">
          Szenen, Akte und Kapitel deiner Kampagne. Aktuell ist dies nur eine Platzhalter-Ansicht.
        </p>
      </header>

      <div className="tab-page-placeholder">
        Hier wird später der vollständige Story-Editor mit Szenen-Hierarchie und Markdown-Editor
        implementiert.
      </div>
    </section>
  );
}

