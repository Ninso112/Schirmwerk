import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './components/App.jsx';
import './styles/global.css';

// Diagnose: Läuft die App im Electron-Fenster oder im normalen Browser?
if (typeof window !== 'undefined' && !window.electron) {
  // eslint-disable-next-line no-console
  console.warn(
    '[Schirmwerk] window.electron ist nicht verfügbar. ' +
      'Die App läuft im normalen Browser statt im Electron-Fenster. ' +
      'IPC-Funktionen (Datenbank, Backup, AI-Chat) sind deaktiviert. ' +
      'Starte die App mit `npm run dev` und verwende das Electron-Fenster, ' +
      'NICHT den Browser-Tab auf http://localhost:5173/.',
  );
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
    // eslint-disable-next-line no-console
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

  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
}

