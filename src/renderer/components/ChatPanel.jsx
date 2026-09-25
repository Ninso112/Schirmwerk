import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import SafeMarkdown from './SafeMarkdown.jsx';
import useChat from '../hooks/useChat.js';
import ChangelogViewer from './ChangelogViewer.jsx';
import { confirmDialog } from './ConfirmDialog.jsx';
import { useT } from '../hooks/useT.js';
import { showToast } from '../hooks/useToast.js';
import { KI_AUFTRAG_EVENT } from '../utils/kiAuftrag.js';
import { useVerlinkbareNamen } from '../hooks/useVerlinkbareNamen.js';
import { verlinkeNamen } from '../../shared/chatLinks.js';
import '../styles/chat.css';

const QUICK_PROMPTS = [
  { label: 'Szene', prompt: 'Beschreibe die aktuelle Szene atmosphärisch für die Spieler.' },
  { label: 'NPC', prompt: 'Lass den wichtigsten NPC der aktuellen Szene sprechen.' },
  { label: 'Encounter', prompt: 'Erstelle einen spannenden Zufallsencounter passend zur aktuellen Szene.' },
  { label: 'Hint', prompt: 'Gib einen subtilen Hinweis für die Spieler auf den nächsten Handlungsstrang.' },
  { label: 'Zusammenfassung', prompt: 'Fasse die bisherigen Ereignisse kurz zusammen.' },
  { label: 'Ort', prompt: 'Beschreibe den aktuellen Ort detailliert mit Atmosphäre und wichtigen Details.' },
  { label: 'Gegner', prompt: 'Erstelle einen interessanten Gegner passend zum aktuellen Spiellevel.' },
];

function formatTimestamp(timestamp) {
  try {
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    return new Intl.DateTimeFormat('de-DE', { hour: '2-digit', minute: '2-digit' }).format(date);
  } catch {
    return '';
  }
}

export default function ChatPanel({ collapsed, onToggle }) {
  const t = useT();
  // Spielabend oder Vorbereitung. Gemerkt je Rechner — reine Bequemlichkeit.
  const [thread, setThread] = useState(() => {
    try { return localStorage.getItem('schirmwerk.chatThread') === 'vorbereitung' ? 'vorbereitung' : 'spiel'; } catch { return 'spiel'; }
  });
  const waehleThread = useCallback((naechster) => {
    setThread(naechster);
    try { localStorage.setItem('schirmwerk.chatThread', naechster); } catch { /* ohne Speicher gilt es nur bis zum Neustart */ }
  }, []);
  const { messages, loading, error, sendMessage, clearHistory, abort, nimmZurueck, verlaufGeladen } = useChat({ thread });

  const handleZuruecknehmen = useCallback(async (msg) => {
    const ok = await confirmDialog({
      title: t('chatUndoTitle'),
      message: t('chatUndoConfirm', { n: msg.aenderungen }),
      confirmLabel: t('chatUndoAction'),
      danger: true,
    });
    if (!ok) return;
    const ergebnis = await nimmZurueck(msg).catch(() => null);
    if (ergebnis?.ok) showToast(t('chatUndoDone', { n: ergebnis.anzahl }), 'success');
    else showToast(t('chatUndoPartial', { fehler: (ergebnis?.fehler || []).join('; ') }), 'error');
  }, [nimmZurueck, t]);
  const [inputValue, setInputValue] = useState('');
  const [contextInfo, setContextInfo] = useState(null);
  const [changelogOpen, setChangelogOpen] = useState(false);
  // Nach jeder Antwort neu: die KI kann gerade etwas angelegt haben.
  const verlinkbar = useVerlinkbareNamen(loading);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;

    const loadContext = async () => {
      // Nur laden, wenn der Tab sichtbar ist
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      try {
        const ctx = await api.invoke('context:build');
        setContextInfo(ctx);
      } catch {
        // DB noch nicht bereit
      }
    };

    loadContext();
    const interval = setInterval(loadContext, 30_000);
    const onVisibility = () => { if (document.visibilityState === 'visible') loadContext(); };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const endRef = useRef(null);
  const inputRef = useRef(null);

  const canSend = useMemo(() => !loading && inputValue.trim().length > 0, [inputValue, loading]);

  const scrollToBottom = useCallback(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, []);

  useEffect(() => {
    if (!collapsed) scrollToBottom();
  }, [collapsed, messages, loading, scrollToBottom]);

  const handleSend = useCallback(async (content) => {
    const text = content ?? inputValue;
    if (!text.trim() || loading) return;
    if (!content) setInputValue('');
    await sendMessage(text);
    queueMicrotask(() => inputRef.current?.focus());
  }, [inputValue, loading, sendMessage]);

  // Aufträge aus anderen Tabs (z.B. Schnell-NSC). Läuft schon eine
  // Antwort, geht der Auftrag nicht still verloren, sondern wird gemeldet.
  // Will der Auftrag in einen anderen Verlauf, wartet er, bis dessen
  // Protokoll geladen ist (siehe unten).
  const [wartend, setWartend] = useState(null);
  useEffect(() => {
    const beiAuftrag = (e) => {
      const prompt = e.detail?.prompt;
      if (typeof prompt !== 'string' || !prompt.trim()) return;
      if (loading) {
        showToast(t('chatBusy'), 'info');
        return;
      }
      const ziel = e.detail?.thread;
      if (ziel && ziel !== thread) {
        setWartend({ prompt, thread: ziel });
        waehleThread(ziel);
        return;
      }
      void handleSend(prompt);
    };
    window.addEventListener(KI_AUFTRAG_EVENT, beiAuftrag);
    return () => window.removeEventListener(KI_AUFTRAG_EVENT, beiAuftrag);
  }, [handleSend, loading, t, thread, waehleThread]);

  useEffect(() => {
    if (!wartend || wartend.thread !== thread || !verlaufGeladen || loading) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWartend(null);
    void handleSend(wartend.prompt);
  }, [wartend, thread, verlaufGeladen, loading, handleSend]);

  const handleKeyDown = useCallback(
    (event) => {
      if (event.key !== 'Enter') return;
      if (event.shiftKey) return;
      event.preventDefault();
      void handleSend();
    },
    [handleSend],
  );

  const handleQuickPrompt = useCallback((prompt) => {
    void handleSend(prompt);
  }, [handleSend]);

  const handleClearHistory = useCallback(async () => {
    const ok = await confirmDialog({
      title: t('chatClearTitle'),
      message: t('chatClearConfirm'),
      confirmLabel: t('delete'),
      danger: true,
    });
    if (ok) await clearHistory();
  }, [clearHistory, t]);

  return (
    <aside className={`chat-panel ${collapsed ? 'is-collapsed' : ''}`}>
      <header className="chat-panel-header">
        <button
          type="button"
          className="chat-panel-toggle"
          onClick={onToggle}
          aria-label={collapsed ? t('chatOpen') : t('chatCollapse')}
        >
          {collapsed ? t('chatOpen') : t('chatCollapse')}
        </button>
        {!collapsed && (
          <>
            <div className="chat-panel-title-row">
              <div className="chat-panel-title">{t('chatTitle')}</div>
              {contextInfo && (
                <div className="chat-context-indicator" title={t('chatContextTitle')}>
                  {[
                    contextInfo.rulesLoaded && t('chatContextRules'),
                    t('chatContextChars', { n: contextInfo.characters?.length ?? 0 }),
                    t('chatContextNpcs', { n: contextInfo.npcs?.length ?? 0 }),
                    contextInfo.currentScene && `${contextInfo.currentScene.title}`,
                  ].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>
            <div className="chat-panel-header-actions">
              <button
                type="button"
                className="chat-changelog-btn"
                onClick={() => setChangelogOpen(true)}
                title={t('chatChangelogTitle')}
              >
                {t('chatChangelogButton')}
              </button>
              <button
                type="button"
                className="chat-changelog-btn"
                onClick={handleClearHistory}
                disabled={loading}
                title={t('chatClearTitle')}
              >
                {t('chatClearButton')}
              </button>
            </div>
          </>
        )}
      </header>
      {!collapsed && (
        <div className="chat-thread-row" role="tablist" aria-label={t('chatThreadAria')}>
          {[['spiel', 'chatThreadGame'], ['vorbereitung', 'chatThreadPrep']].map(([id, key]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={thread === id}
              className={`chat-thread-btn ${thread === id ? 'is-active' : ''}`}
              onClick={() => { setWartend(null); waehleThread(id); }}
              // Mitten in einer Antwort umzuschalten, schriebe sie in den falschen Verlauf.
              disabled={loading && thread !== id}
              title={t(`${key}Title`)}
            >
              {t(key)}
            </button>
          ))}
        </div>
      )}

      {!collapsed && (
        <div className="chat-panel-body">
          <div className="chat-messages" role="log" aria-label={t('chatHistoryAria')}>
            {messages.map((msg) => {
              const isAssistant = msg.role === 'assistant';
              const isUser = msg.role === 'user';
              const isError = msg.role === 'error';

              return (
                <div
                  key={msg.id}
                  className={[
                    'chat-message',
                    isAssistant ? 'is-assistant' : '',
                    isUser ? 'is-user' : '',
                    isError ? 'is-error' : '',
                  ].join(' ')}
                >
                  <div className="chat-message-meta">
                    <span className="chat-message-role">
                      {isUser ? t('chatRoleUser') : isError ? t('error') : t('chatRoleAssistant')}
                    </span>
                    <span className="chat-message-time">{formatTimestamp(msg.timestamp)}</span>
                  </div>

                  <div className="chat-bubble">
                    {isAssistant ? (
                      <div className="chat-markdown">
                        <SafeMarkdown>{verlinkeNamen(msg.content, verlinkbar)}</SafeMarkdown>
                        {msg.aenderungen > 0 && (
                          <button type="button" className="chat-undo-btn" onClick={() => handleZuruecknehmen(msg)} title={t('chatUndoHint')}>
                            {t('chatUndoButton', { n: msg.aenderungen })}
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="chat-plain">{msg.content}</div>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && messages[messages.length - 1]?.role !== 'assistant' && (
              <div className="chat-message is-assistant is-loading">
                <div className="chat-message-meta">
                  <span className="chat-message-role">{t('chatRoleAssistant')}</span>
                  <span className="chat-message-time">…</span>
                </div>
                <div className="chat-bubble">
                  <div className="chat-loading-indicator" aria-label={t('chatAnswering')}>
                    <span className="chat-loading-dot" />
                    <span className="chat-loading-dot" />
                    <span className="chat-loading-dot" />
                  </div>
                </div>
              </div>
            )}

            <div ref={endRef} />
          </div>

          {/* Quick-Prompts */}
          <div className="chat-quick-prompts" aria-label={t('chatQuickPrompts')}>
            {QUICK_PROMPTS.map((qp) => (
              <button
                key={qp.label}
                type="button"
                className="chat-quick-btn"
                onClick={() => handleQuickPrompt(qp.prompt)}
                disabled={loading}
                title={qp.prompt}
              >
                {qp.label}
              </button>
            ))}
          </div>

          <form
            className="chat-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
          >
            <div className="chat-composer-row">
              <label className="sr-only" htmlFor="chat-input">
                {t('chatMessageLabel')}
              </label>
              <textarea
                id="chat-input"
                ref={inputRef}
                className="chat-input"
                placeholder={t('placeholderChat')}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={3}
                disabled={loading}
              />

              {/* Während einer laufenden Antwort tritt der Abbrechen-Knopf
                  an die Stelle des Senden-Knopfs: senden geht ohnehin
                  nicht, und ohne ihn liesse sich eine hängende Anfrage nur
                  durch einen Neustart loswerden. */}
              {loading ? (
                <button
                  className="chat-send-button chat-send-button--abort"
                  type="button"
                  onClick={() => void abort()}
                >
                  {t('chatAbort')}
                </button>
              ) : (
                <button className="chat-send-button" type="submit" disabled={!canSend}>
                  {t('chatSend')}
                </button>
              )}
            </div>

            {error && <div className="chat-error-banner">{t('errorPrefix', { message: error })}</div>}
            <div className="chat-hint">{t('chatInputHint')}</div>
          </form>
        </div>
      )}
      <ChangelogViewer open={changelogOpen} onClose={() => setChangelogOpen(false)} />
    </aside>
  );
}
