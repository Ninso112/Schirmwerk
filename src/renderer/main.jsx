import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './components/App.jsx';
import PlayerView from './components/PlayerView.jsx';
import './styles/global.css';
// Nach global.css: die Paletten überschreiben die Standard-Variablen.
import './styles/themes.css';

// Diagnose: Läuft die App im Electron-Fenster oder im normalen Browser?
if (typeof window !== 'undefined' && !window.electron) {
  console.warn(
    '[Schirmwerk] window.electron ist nicht verfügbar. ' +
      'Die App läuft im normalen Browser statt im Electron-Fenster. ' +
      'IPC-Funktionen (Datenbank, Backup, AI-Chat) sind deaktiviert. ' +
      'Starte die App mit `npm run dev` und verwende das Electron-Fenster, ' +
      'NICHT den Browser-Tab auf http://localhost:5173/.',
  );

  // Sichtbarer Hinweis im UI
  setTimeout(() => {
    const root = document.getElementById('root');
    if (root) {
      root.innerHTML = `
        <div style="padding: 40px; color: #f5f5ff; font-family: system-ui; max-width: 700px; margin: 40px auto;">
          <h1 style="color: #ff6b6b;">Schirmwerk läuft im falschen Modus</h1>
          <p style="line-height: 1.6;">
            Diese Seite wurde im normalen Browser geöffnet, nicht im Electron-Fenster.
            Dadurch ist <code style="background: #1a1a2e; padding: 2px 6px; border-radius: 4px;">window.electron</code> nicht verfügbar
            und alle IPC-Funktionen (Datenbank, Backup, AI-Chat) sind deaktiviert.
          </p>
          <h2>So startest du es richtig:</h2>
          <ol style="line-height: 1.8;">
            <li>Schließe diesen Browser-Tab.</li>
            <li>Stelle sicher, dass kein Electron-Fenster im Hintergrund offen ist: <code style="background: #1a1a2e; padding: 2px 6px; border-radius: 4px;">pkill -KILL -f electron</code></li>
            <li>Starte <code style="background: #1a1a2e; padding: 2px 6px; border-radius: 4px;">npm run dev</code> im Projektverzeichnis.</li>
            <li>Es öffnet sich automatisch ein Electron-Fenster mit dem Titel "Schirmwerk".</li>
            <li>Verwende NUR dieses Fenster, nicht den Browser-Tab.</li>
          </ol>
          <p style="margin-top: 24px; color: #a9a9c7; font-size: 14px;">
            Falls das Electron-Fenster nicht sichtbar ist: prüfe Task-Leiste,
            Alt+Tab, oder andere Desktops.
          </p>
        </div>
      `;
    }
  }, 100);
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }
  static getDerivedStateFromError(error) {
    return { error };
  }
  componentDidCatch(error, info) {
    console.error('[Schirmwerk] React-Fehler:', error, info);
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{ padding: 24, color: '#f5f5ff', fontFamily: 'monospace' }}>
          <h1>Schirmwerk konnte nicht starten</h1>
          <pre style={{ whiteSpace: 'pre-wrap', background: '#1a1a2e', padding: 12, borderRadius: 8 }}>
            {String(this.state.error?.message || this.state.error)}
            {'\n\n'}
            {this.state.error?.stack}
          </pre>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');

if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);

  // Beide Fenster laden dasselbe Bundle. Der Hash entscheidet, ob der
  // Spielleitungs-Schirm oder die Spieler-Ansicht gerendert wird — so
  // braucht das zweite Fenster keinen eigenen Einstiegspunkt und keine
  // zweite Vite-Konfiguration.
  const istSpielerFenster = window.location.hash === '#spieler';

  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        {istSpielerFenster ? <PlayerView /> : <App />}
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

