// Sessions-Sub-View in LogTab.
// Listet alle Sessions mit Nummer/Datum, bietet Recap-Generierung
// und einen vollstaendigen Session-Editor.

import React, { useState, useEffect, useCallback } from 'react';

export default function SessionsView({
  sessions,
  selectedSessionId,
  sessionEdit,
  onSelectSession,
  onNewSession,
  onSaveSession,
  onDeleteSession,
  onGenerateRecap,
  generatingRecap,
  savingSession,
}) {
  // Lokaler Editor-State: spiegelt sessionEdit, damit Auto-Save moeglich ist
  const [local, setLocal] = useState(sessionEdit);

  useEffect(() => {
    setLocal(sessionEdit);
  }, [sessionEdit]);

  const update = useCallback((patch) => {
    setLocal((d) => ({ ...(d || {}), ...patch }));
  }, []);

  const handleSave = useCallback(() => {
    if (local) onSaveSession(local);
  }, [local, onSaveSession]);

  return (
    <div className="log-body">
      {/* Sessions sidebar */}
      <aside className="log-sidebar">
        <div className="log-sidebar-header">
          <span>Sessions ({sessions.length})</span>
          <button type="button" className="log-add-btn" onClick={onNewSession}>+</button>
        </div>
        <div className="log-session-list">
          {[...sessions]
            .sort((a, b) => (b.session_number || 0) - (a.session_number || 0))
            .map((session) => (
              <button
                key={session.id}
                type="button"
                className={`log-session-item ${session.id === selectedSessionId ? 'is-selected' : ''}`}
                onClick={() => onSelectSession(session.id)}
              >
                <span className="log-session-number">#{session.session_number || '?'}</span>
                <span className="log-session-date">{session.date || 'kein Datum'}</span>
                {session.cliffhanger && <span className="log-session-cliff" title={session.cliffhanger}>🎭</span>}
              </button>
            ))}
          {sessions.length === 0 && <div className="log-empty">Noch keine Sessions.</div>}
        </div>

        <div className="log-recap-section">
          <div className="log-recap-title">Was bisher geschah…</div>
          <div className="log-recap-btns">
            <button type="button" className="log-recap-btn" onClick={() => onGenerateRecap('Neutral')} disabled={generatingRecap || sessions.length === 0}>Neutral</button>
            <button type="button" className="log-recap-btn" onClick={() => onGenerateRecap('Episch')} disabled={generatingRecap || sessions.length === 0}>Episch</button>
            <button type="button" className="log-recap-btn" onClick={() => onGenerateRecap('NPC-Perspektive')} disabled={generatingRecap || sessions.length === 0}>NPC</button>
          </div>
          {generatingRecap && <div className="log-generating">KI generiert…</div>}
        </div>
      </aside>

      {/* Session detail */}
      <main className="log-main">
        {local ? (
          <div className="log-editor">
            <div className="log-editor-header">
              <h2 className="log-section-title">{local.id ? `Session #${local.session_number}` : 'Neue Session'}</h2>
              <div className="log-editor-actions">
                {local.id && (
                  <button type="button" className="log-btn log-btn--danger" onClick={onDeleteSession}>Löschen</button>
                )}
                <button type="button" className="log-btn log-btn--primary" onClick={handleSave} disabled={savingSession}>
                  {savingSession ? 'Speichere…' : 'Speichern'}
                </button>
              </div>
            </div>

            <div className="log-editor-form">
              <div className="log-field-row">
                <div className="log-field">
                  <label className="log-label">Session #</label>
                  <input
                    className="log-input log-input--small"
                    type="number"
                    min={1}
                    value={local.session_number || ''}
                    onChange={(e) => update({ session_number: Number(e.target.value) })}
                  />
                </div>
                <div className="log-field">
                  <label className="log-label">Datum</label>
                  <input className="log-input" type="date" value={local.date || ''} onChange={(e) => update({ date: e.target.value })} />
                </div>
              </div>

              <div className="log-field">
                <label className="log-label">Anwesende Spieler (kommagetrennt)</label>
                <input
                  className="log-input"
                  value={Array.isArray(local.players_present) ? local.players_present.join(', ') : ''}
                  onChange={(e) => update({ players_present: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                  placeholder="Anna, Bob, Carol…"
                />
              </div>

              <div className="log-field">
                <label className="log-label">Zusammenfassung</label>
                <textarea className="log-textarea" rows={5} value={local.summary || ''} onChange={(e) => update({ summary: e.target.value })} placeholder="Was ist passiert?" />
              </div>

              <div className="log-field">
                <label className="log-label">Wichtige Entscheidungen</label>
                <textarea className="log-textarea" rows={3} value={local.decisions || ''} onChange={(e) => update({ decisions: e.target.value })} placeholder="Welche Entscheidungen haben die Spieler getroffen?" />
              </div>

              <div className="log-field">
                <label className="log-label">Cliffhanger</label>
                <textarea className="log-textarea" rows={2} value={local.cliffhanger || ''} onChange={(e) => update({ cliffhanger: e.target.value })} placeholder="Womit endet die Session?" />
              </div>
            </div>
          </div>
        ) : (
          <div className="log-placeholder">
            <div className="log-placeholder-icon">📋</div>
            <p>Wähle eine Session aus oder erstelle eine neue.</p>
          </div>
        )}
      </main>
    </div>
  );
}
