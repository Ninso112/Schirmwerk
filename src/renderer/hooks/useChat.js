import { useCallback, useEffect, useRef, useState } from 'react';
import { getLocale } from '../../shared/uiStrings.js';

function createMessage(role, content) {
  return {
    id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
    role,
    content,
    timestamp: Date.now(),
  };
}

function toApiMessages(messages) {
  return messages
    .filter(Boolean)
    .filter((m) => m.role === 'system' || m.role === 'user' || m.role === 'assistant')
    .map((m) => ({ role: m.role, content: m.content }));
}

const WILLKOMMEN = createMessage(
  'assistant',
  [
    'Willkommen bei **Schirmwerk**.',
    '',
    '- Schreibe eine Nachricht und drücke **Enter** zum Senden.',
    '- **Shift+Enter** macht eine neue Zeile.',
  ].join('\n'),
);

/** @param {{thread?: 'spiel'|'vorbereitung', tools?: any, model?: string, temperature?: number, maxTokens?: number}} options */
export default function useChat(options = {}) {
  const thread = options.thread || 'spiel';
  const [messages, setMessages] = useState(() => [WILLKOMMEN]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Gespeicherten Verlauf der Kampagne nachladen. Ohne das begann jeder
  // App-Start bei der Willkommensnachricht und der über einen Spielabend
  // aufgebaute Gesprächskontext war weg. Ein Kampagnenwechsel tauscht die
  // Datenbank und damit den Verlauf, deshalb hängt der Effekt zusätzlich
  // am campaign:switched-Zähler.
  const [verlaufToken, setVerlaufToken] = useState(0);
  // Für welchen Verlauf die Nachrichten schon geladen sind. Ein Auftrag,
  // der in einen anderen Verlauf wechselt, wartet darauf (ChatPanel) —
  // sonst überschriebe das nachgeladene Protokoll die frische Frage.
  const [geladenFuer, setGeladenFuer] = useState(null);
  const verlaufKey = `${verlaufToken}:${thread}`;

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return undefined;

    // Antworten verwerfen, die nach einem weiteren Wechsel eintreffen —
    // sonst überschreibt der Verlauf der alten Kampagne den neuen.
    let veraltet = false;
    api.invoke('chat:history', thread)
      .then((rows) => {
        if (veraltet) return;
        setGeladenFuer(verlaufKey);
        if (!Array.isArray(rows) || rows.length === 0) {
          setMessages([WILLKOMMEN]);
          return;
        }
        setMessages(rows.map((r) => ({
          id: `db-${r.id}`,
          role: r.role,
          content: r.content,
          requestId: r.request_id || null,
          aenderungen: Number(r.aenderungen) || 0,
          timestamp: r.created_at ? Date.parse(`${r.created_at}Z`) : Date.now(),
        })));
      })
      .catch(() => {
        // Kein Verlauf verfügbar: Willkommensnachricht bleibt.
        if (!veraltet) setGeladenFuer(verlaufKey);
      });

    return () => { veraltet = true; };
  }, [verlaufToken, thread, verlaufKey]);

  useEffect(() => {
    const api = window?.electron?.ipc;
    if (!api?.on) return undefined;
    return api.on('campaign:switched', () => setVerlaufToken((n) => n + 1));
  }, []);

  const clearHistory = useCallback(async () => {
    const api = window?.electron?.ipc;
    if (!api?.invoke) return;
    try {
      await api.invoke('chat:clearHistory', thread);
      setMessages([WILLKOMMEN]);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [thread]);

  const activeRequestRef = useRef(null);
  // Merkt sich, dass der Nutzer selbst abgebrochen hat: die Meldung soll
  // dann ruhiger ausfallen als bei einem echten Fehler.
  const selbstAbgebrochenRef = useRef(false);
  const unsubscribeRef = useRef(null);
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  /**
   * Bricht die laufende Anfrage ab. Der Hauptprozess hält den
   * AbortController — hier wird nur der Wunsch gemeldet.
   */
  const abort = useCallback(async () => {
    const api = window?.electron?.ipc;
    const requestId = activeRequestRef.current;
    if (!api?.invoke || !requestId) return;
    selbstAbgebrochenRef.current = true;
    try {
      await api.invoke('chat:abort', requestId);
    } catch {
      // Der Hauptprozess kennt die Anfrage nicht mehr — dann ist sie durch.
    }
  }, []);

  const cleanupStream = useCallback(() => {
    unsubscribeRef.current?.();
    unsubscribeRef.current = null;
    activeRequestRef.current = null;
  }, []);

  useEffect(() => {
    return () => cleanupStream();
  }, [cleanupStream]);

  const sendMessage = useCallback(
    async (userInput) => {
      const api = window?.electron?.ipc;
      if (!api?.invoke || !api?.on) {
        const message = 'IPC ist nicht verfügbar.';
        setError(message);
        setMessages((prev) => [...prev, createMessage('error', message)]);
        setLoading(false);
        cleanupStream();
        return;
      }

      const content = String(userInput ?? '').trimEnd();
      if (!content.trim() || loading) return;

      setError('');
      setLoading(true);

      const userMsg = createMessage('user', content);
      const assistantMsg = createMessage('assistant', '');
      const requestId = assistantMsg.id;

      activeRequestRef.current = requestId;
      selbstAbgebrochenRef.current = false;

      setMessages((prev) => [...prev, userMsg, assistantMsg]);

      const off = api.on('chat:streamChunk', (_event, payload) => {
        if (!payload || payload.requestId !== requestId) return;

        if (typeof payload.delta === 'string' && payload.delta.length > 0) {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantMsg.id ? { ...m, content: `${m.content}${payload.delta}` } : m)),
          );
        }

        if (typeof payload.error === 'string' && payload.error.length > 0) {
          setError(payload.error);
        }

        if (payload.done) {
          setLoading(false);
          cleanupStream();
        }
      });

      unsubscribeRef.current = off;

      try {
        const historyForApi = toApiMessages([...messagesRef.current, userMsg]);

        const result = await api.invoke('chat:sendMessage', {
          requestId,
          thread,
          // Die KI antwortet in der Sprache der Oberfläche.
          sprache: getLocale(),
          messages: historyForApi,
          tools: options.tools,
          model: options.model,
          temperature: options.temperature,
          maxTokens: options.maxTokens,
          stream: true,
        });

        const finalText =
          typeof result === 'string'
            ? result
            : typeof result?.content === 'string'
              ? result.content
              : typeof result?.message === 'string'
                ? result.message
                : '';

        // Die KI kann per show_to_players etwas gezeigt haben; die
        // Kopfzeile sieht dann nach (App).
        window.dispatchEvent(new CustomEvent('schirmwerk:handout'));
        const aenderungen = Number(result?.aenderungen) || 0;
        // Die offenen Tabs zeigen sonst erst nach einem Wechsel, was die KI
        // angelegt oder geändert hat. Dasselbe Signal wie nach Strg+Z.
        if (aenderungen > 0) window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
        setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id
          ? { ...m, content: finalText || m.content, requestId, aenderungen }
          : m)));
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unbekannter Fehler beim Senden.';
        const selbst = selbstAbgebrochenRef.current;
        // Erst Stream-Listener abbestellen, dann State updaten.
        // Damit kommen keine verwaisten chat:streamChunk-Events mehr an,
        // die eine bereits entfernte assistantMsg referenzieren.
        cleanupStream();
        setLoading(false);

        if (selbst) {
          // Selbst abgebrochen: kein Fehlerbanner. Bereits gestreamter
          // Text bleibt stehen — er war ja richtig, nur unvollständig.
          setError('');
          setMessages((prev) => prev
            .filter((m) => m.id !== assistantMsg.id || m.content.trim().length > 0)
            .map((m) => (m.id === assistantMsg.id ? { ...m, content: `${m.content}\n\n*[abgebrochen]*` } : m)));
          return;
        }

        setError(message);
        setMessages((prev) => [...prev.filter((m) => m.id !== assistantMsg.id), createMessage('error', message)]);
      }
    },
    [cleanupStream, loading, thread, options.maxTokens, options.model, options.temperature, options.tools],
  );

  /** Nimmt alle Änderungen einer Antwort zurück (siehe changelog:undoRequest). */
  const nimmZurueck = useCallback(async (nachricht) => {
    const api = window?.electron?.ipc;
    if (!api?.invoke || !nachricht?.requestId) return null;
    const ergebnis = await api.invoke('changelog:undoRequest', nachricht.requestId);
    setMessages((prev) => prev.map((m) => (m.id === nachricht.id ? { ...m, aenderungen: 0 } : m)));
    window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
    return ergebnis;
  }, []);

  return { messages, loading, error, sendMessage, clearHistory, abort, nimmZurueck, verlaufGeladen: geladenFuer === verlaufKey };
}

