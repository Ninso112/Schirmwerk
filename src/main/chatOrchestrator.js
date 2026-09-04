// @ts-check
// Orchestrator für den KI-Chat-Loop mit Tool-Use.
// Extrahiert aus main.js, um die 124 LOC mit 5 Verantwortlichkeiten
// aufzubrechen.

import { sendChatMessage } from './api.js';
import { buildSystemPrompt } from './systemPrompt.js';
import { buildContext } from './database/context.js';
import { executeTool } from './toolExecutor.js';
import { getSettings } from './settings.js';
import { TOOLS, WRITE_TOOLS } from '../shared/tools.js';
import { MAX_TOOL_ITERATIONS } from '../shared/constants.js';

/**
 * @typedef {Object} ChatMessage
 * @property {'system'|'user'|'assistant'|'tool'} role
 * @property {string} content
 * @property {Array<{id: string, function: {name: string, arguments: string}}>} [tool_calls]
 * @property {string} [tool_call_id]
 */

/**
 * @typedef {Object} ChatRequestInput
 * @property {string} [requestId]
 * @property {ChatMessage[]} [messages]
 * @property {unknown[]} [tools]
 * @property {string} [model]
 * @property {number} [temperature]
 * @property {number} [maxTokens]
 * @property {string} [apiKey]
 * @property {string} [apiBackend]
 * @property {string} [ollamaEndpoint]
 */

/**
 * @typedef {Object} PreparedChatRequest
 * @property {string} requestId
 * @property {ChatMessage[]} messages
 * @property {unknown[]} tools
 * @property {string} model
 * @property {number} temperature
 * @property {number} maxTokens
 * @property {string} apiKey
 * @property {string} apiBackend
 * @property {string} ollamaEndpoint
 */

/**
 * Bereitet den System-Prompt vor, filtert bestehende System-Messages
 * aus den User-Messages und merged sie mit den extrahierten Settings.
 * @param {ChatRequestInput|ChatMessage[]} payload
 * @returns {PreparedChatRequest}
 */
export function prepareChatRequest(payload) {
  const input = Array.isArray(payload) ? { messages: payload } : payload || {};

  const requestId =
    typeof input.requestId === 'string' && input.requestId.length > 0
      ? input.requestId
      : `chat-${Date.now()}-${Math.random().toString(16).slice(2)}`;

  let context = {};
  try {
    context = buildContext();
  } catch {
    // DB noch nicht bereit (z.B. beim ersten Start)
  }

  const systemPromptText = buildSystemPrompt(context);
  const systemMessage = { role: 'system', content: systemPromptText };

  const userMessages = Array.isArray(input.messages)
    ? input.messages.filter((m) => m?.role !== 'system')
    : [];
  const messages = [systemMessage, ...userMessages];

  const tools = Array.isArray(input.tools) ? input.tools : TOOLS;
  const settings = getSettings();
  const apiKey =
    typeof input.apiKey === 'string' && input.apiKey.trim()
      ? input.apiKey.trim()
      : settings.api.apiKey;
  const model =
    typeof input.model === 'string' && input.model.trim()
      ? input.model.trim()
      : settings.api.model;
  const temperature =
    typeof input.temperature === 'number' && Number.isFinite(input.temperature)
      ? input.temperature
      : settings.api.temperature;
  const maxTokens =
    typeof input.maxTokens === 'number' && Number.isFinite(input.maxTokens)
      ? input.maxTokens
      : settings.api.maxTokens;
  const apiBackend = settings.api.apiBackend || 'openrouter';
  const ollamaEndpoint = settings.api.ollamaEndpoint || 'http://localhost:11434';

  return {
    requestId,
    messages,
    tools,
    model,
    temperature,
    maxTokens,
    apiKey,
    apiBackend,
    ollamaEndpoint,
  };
}

/** Einheitlicher Fehler für einen Abbruch zwischen zwei Schritten. */
function abbruchFehler() {
  const err = new Error('Anfrage abgebrochen.');
  err.name = 'AbortError';
  err.abgebrochen = true;
  return err;
}

/**
 * Sendet an den Renderer, sofern es ihn noch gibt. Ohne diese Prüfung
 * wirft send() auf zerstörten WebContents ("Object has been destroyed"),
 * z.B. wenn das Fenster während einer laufenden Antwort geschlossen wird.
 */
function safeSend(sender, channel, payload) {
  if (!sender || sender.isDestroyed?.()) return;
  try {
    sender.send(channel, payload);
  } catch { /* Renderer ist zwischenzeitlich weg */ }
}

/**
 * Führt einen einzelnen Tool-Call aus, inklusive User-Bestätigung
 * für WRITE_TOOLS. Pusht Status-Events an den Renderer.
 */
async function executeSingleToolCall(tc, { sender, requestId, requestConfirmation }) {
  const toolName = tc.function.name;
  let toolArgs = {};
  try { toolArgs = JSON.parse(tc.function.arguments || '{}'); } catch { /* ignore */ }

  // Renderer informieren, dass ein Tool läuft
  safeSend(sender, 'chat:streamChunk', { requestId, delta: `\n\n*[Tool: ${toolName}]*\n`, done: false });

  if (WRITE_TOOLS.has(toolName)) {
    const approved = await requestConfirmation(sender, toolName, toolArgs);
    if (!approved) {
      return {
        role: 'tool',
        tool_call_id: tc.id,
        content: 'Tool-Ausführung vom Nutzer abgelehnt.',
      };
    }
  }

  return {
    role: 'tool',
    tool_call_id: tc.id,
    content: String(executeTool(toolName, toolArgs)),
  };
}

/**
 * Haupt-Loop: iteriert über Tool-Calls bis das LLM eine Antwort ohne
 * Tool-Use liefert oder die Iterationsgrenze erreicht ist.
 * @param {PreparedChatRequest & { sender: Electron.WebContents, requestConfirmation: Function }} params
 * @returns {Promise<{requestId: string, content: string}>}
 */
export async function runChatLoop({ requestId, messages, tools, model, temperature, maxTokens, apiKey, apiBackend, ollamaEndpoint, sender, requestConfirmation, signal }) {
  const callOptions = { stream: false, apiKey, apiBackend, ollamaEndpoint, signal };
  let conversationMessages = [...messages];

  for (let iteration = 0; iteration < MAX_TOOL_ITERATIONS; iteration++) {
    // Auch zwischen zwei Werkzeug-Runden prüfen: ein Abbruch soll nicht
    // erst nach dem nächsten vollständigen Modell-Aufruf greifen.
    if (signal?.aborted) throw abbruchFehler();

    const isLastIteration = iteration >= MAX_TOOL_ITERATIONS - 1;

    // Non-streaming call, um tool_calls zu detektieren
    const result = await sendChatMessage(
      conversationMessages, tools, model, temperature, maxTokens, callOptions,
    );

    if (result.tool_calls && result.tool_calls.length > 0 && !isLastIteration) {
      conversationMessages.push({
        role: 'assistant',
        content: result.content ?? '',
        tool_calls: result.tool_calls,
      });

      for (const tc of result.tool_calls) {
        if (signal?.aborted) throw abbruchFehler();
        const toolMessage = await executeSingleToolCall(tc, { sender, requestId, requestConfirmation });
        conversationMessages.push(toolMessage);
      }
      continue;
    }

    // Kein Tool-Call mehr → finale Antwort streamen
    const finalResult = await sendChatMessage(
      conversationMessages, tools, model, temperature, maxTokens, {
        stream: true,
        apiKey,
        apiBackend,
        ollamaEndpoint,
        signal,
        onDelta: (delta) => { safeSend(sender, 'chat:streamChunk', { requestId, delta }); },
      },
    );
    safeSend(sender, 'chat:streamChunk', { requestId, done: true });
    return { requestId, content: finalResult.content ?? '' };
  }

  // Iterationsgrenze erreicht
  safeSend(sender, 'chat:streamChunk', { requestId, done: true });
  return { requestId, content: 'Maximale Tool-Iterationen erreicht.' };
}
