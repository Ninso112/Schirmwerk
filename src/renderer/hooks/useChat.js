import { useCallback, useEffect, useRef, useState } from 'react';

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

export default function useChat(options = {}) {
  const [messages, setMessages] = useState(() => [
    createMessage(
      'assistant',
      [
        'Willkommen bei **Schirmwerk**.',
        '',
        '- Schreibe eine Nachricht und drücke **Enter** zum Senden.',
        '- **Shift+Enter** macht eine neue Zeile.',
      ].join('\n'),
    ),
  ]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const activeRequestRef = useRef(null);
  const unsubscribeRef = useRef(null);
  const messagesRef = useRef(messages);

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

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

        if (finalText) {
          setMessages((prev) => prev.map((m) => (m.id === assistantMsg.id ? { ...m, content: finalText } : m)));
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unbekannter Fehler beim Senden.';
        // Erst Stream-Listener abbestellen, dann State updaten.
        // Damit kommen keine verwaisten chat:streamChunk-Events mehr an,
        // die eine bereits entfernte assistantMsg referenzieren.
        cleanupStream();
        setError(message);
        setMessages((prev) => [...prev.filter((m) => m.id !== assistantMsg.id), createMessage('error', message)]);
        setLoading(false);
      }
    },
    [cleanupStream, loading, messages, options.maxTokens, options.model, options.temperature, options.tools],
  );

  return { messages, loading, error, sendMessage };
}

