import { PROVIDERS } from '../shared/providers.js';

/**
 * Entfernt versehentlich in Fehlermeldungen oder Log-Strings enthaltene
 * API-Keys, bevor sie geloggt oder angezeigt werden. Schützt davor, dass
 * z.B. eine 401-Antwort des Providers den Key im Klartext enthält.
 */
export function redactApiKey(input) {
  if (typeof input !== 'string') return input;
  // Reihenfolge wichtig: spezifischere Patterns zuerst.
  return input
    .replace(/Bearer\s+[A-Za-z0-9_-]{16,}/gi, 'Bearer [REDACTED]')
    .replace(/sk-or-[A-Za-z0-9_-]{16,}/g, 'sk-or-[REDACTED]')
    .replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, 'sk-[REDACTED]');
}

/**
 * Validiert eine Ollama-Endpoint-URL gegen SSRF.
 * Erlaubt nur http(s) und private/Loopback-Hosts.
 */
export function validateOllamaEndpoint(raw) {
  const candidate = String(raw || '').trim();
  if (!candidate) {
    return { ok: true, url: 'http://localhost:11434' };
  }
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Ungültige URL.' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Nur http und https erlaubt.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
  // Private Bereiche nur als echte IPv4-Adresse: ein Präfix-Test allein
  // liess auch Namen wie "10.angreifer.de" durch, die per DNS überallhin
  // zeigen können.
  const isIpv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.test(host) && host.split('.').every((o) => Number(o) <= 255);
  const isPrivate = isIpv4 && /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2[0-9]|3[0-1])\.)/.test(host);
  if (!isLoopback && !isPrivate) {
    return { ok: false, error: 'Ollama-Endpoint muss Loopback oder privates Netz sein.' };
  }
  // Ein angehängtes "/v1" (so steht die OpenAI-kompatible Adresse in vielen
  // Anleitungen) weg: getApiBase hängt es selbst an, sonst hiesse es
  // …/v1/v1, und /api/tags für die Modellliste läge unter /v1/api/tags.
  parsed.pathname = parsed.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '');
  return { ok: true, url: parsed.toString().replace(/\/$/, '') };
}

/** Anbieter-Eintrag; Unbekanntes fällt auf OpenRouter zurück. */
function getProvider(apiBackend) {
  return PROVIDERS[apiBackend] || PROVIDERS.openrouter;
}

function getOllamaBase(ollamaEndpoint) {
  const validation = validateOllamaEndpoint(ollamaEndpoint || 'http://localhost:11434');
  if (!validation.ok) {
    throw new Error(`Ollama-Endpoint ungültig: ${validation.error}`);
  }
  return validation.url;
}

/** Wurzel der OpenAI-kompatiblen API (…/v1) des gewählten Backends. */
function getApiBase({ apiBackend, ollamaEndpoint } = {}) {
  if (apiBackend === 'ollama') return `${getOllamaBase(ollamaEndpoint)}/v1`;
  return getProvider(apiBackend).baseUrl;
}

class ProviderError extends Error {
  constructor(message, { status = null, retryAfterMs = null, cause = null } = {}) {
    super(redactApiKey(String(message || '')));
    this.name = 'ProviderError';
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    if (cause) this.cause = cause;
  }
}

/**
 * Wartet `ms`, bricht aber bei `signal` sofort ab. Vorher lief die Pause
 * zwischen zwei Versuchen weiter: nach einem 429 mit langem Retry-After
 * half "Abbrechen" erst, wenn die Wartezeit um war.
 */
function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const abbruch = () => {
      clearTimeout(timer);
      const err = new Error('Anfrage abgebrochen.');
      err.name = 'AbortError';
      err.abgebrochen = true;
      reject(err);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener?.('abort', abbruch);
      resolve();
    }, ms);
    if (signal?.aborted) abbruch();
    else signal?.addEventListener?.('abort', abbruch, { once: true });
  });
}

// Länger als das wartet niemand vor dem Bildschirm: ein Retry-After von
// einer Stunde wird als Fehler gemeldet statt still abgesessen.
const MAX_RETRY_WARTEN_MS = 60_000;

function getApiKey(explicitKey, apiBackend) {
  const key =
    explicitKey ||
    getProvider(apiBackend).envKeys.map((name) => process.env[name]).find(Boolean) ||
    '';
  return typeof key === 'string' ? key.trim() : '';
}

/** Auth- und Kennungs-Header für den Anbieter; Ollama braucht keine. */
function providerHeaders(apiBackend, apiKey) {
  if (apiBackend === 'ollama') return {};
  const headers = { Authorization: `Bearer ${apiKey}` };
  if (getProvider(apiBackend) === PROVIDERS.openrouter) {
    headers['HTTP-Referer'] = process.env.OPENROUTER_HTTP_REFERER || 'http://localhost';
    headers['X-Title'] = process.env.OPENROUTER_APP_TITLE || 'Schirmwerk';
  }
  return headers;
}

async function readErrorBody(response) {
  const contentType = response.headers.get('content-type') || '';

  try {
    if (contentType.includes('application/json')) {
      const json = await response.json();
      const message =
        json?.error?.message ||
        json?.message ||
        json?.error ||
        (typeof json === 'string' ? json : null);
      return message ? String(message) : JSON.stringify(json);
    }

    const text = await response.text();
    return text ? String(text) : null;
  } catch {
    return null;
  }
}

function getRetryAfterMs(response) {
  const header = response.headers.get('retry-after');
  if (!header) return null;

  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;

  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) return Math.max(0, dateMs - Date.now());

  return null;
}

/** Baut aus einer Fehlerantwort des Anbieters eine lesbare Meldung. */
async function antwortFehler(response, art) {
  const details = await readErrorBody(response);
  const hint =
    response.status === 401 || response.status === 403
      ? ' (API-Key ungültig oder nicht berechtigt)'
      : response.status === 429
        ? ' (Rate-Limit)'
        : '';
  return new ProviderError(
    `${art} fehlgeschlagen (${response.status} ${response.statusText})${hint}${details ? `: ${details}` : ''}`,
    { status: response.status, retryAfterMs: getRetryAfterMs(response) },
  );
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

/**
 * Standard-Zeitlimit einer Anfrage in Millisekunden.
 *
 * Es ist ein LEERLAUF-Limit, kein Gesamtlimit: die Uhr wird bei jedem
 * Textstück neu gestartet. Eine lange Antwort darf beliebig lange
 * dauern, solange sie fliesst — nur Stillstand bricht ab. Ein Gesamt-
 * limit würde genau die ausführlichen Antworten abschneiden, für die
 * man das Modell benutzt.
 */
export const CHAT_TIMEOUT_MS = 90_000;

/**
 * Verbindet das Abbruch-Signal des Aufrufers mit einem Wachhund.
 *
 * Ohne das wartete die App unbegrenzt, wenn der Anbieter nicht
 * antwortete — es half nur ein Neustart.
 */
function mitZeitlimit(externesSignal, ms) {
  const controller = new AbortController();
  let timer = null;
  let abgelaufen = false;

  const beiExternemAbbruch = () => controller.abort();

  const neuStarten = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => { abgelaufen = true; controller.abort(); }, ms);
  };

  if (externesSignal) {
    if (externesSignal.aborted) controller.abort();
    else externesSignal.addEventListener('abort', beiExternemAbbruch, { once: true });
  }
  neuStarten();

  return {
    signal: controller.signal,
    neuStarten,
    istAbgelaufen: () => abgelaufen,
    aufraeumen: () => {
      if (timer) clearTimeout(timer);
      timer = null;
      externesSignal?.removeEventListener?.('abort', beiExternemAbbruch);
    },
  };
}

/** Erkennt einen Abbruch — egal ob durch den Nutzer oder den Wachhund. */
export function istAbbruch(err) {
  return err?.name === 'AbortError' || err?.code === 20 || err?.abgebrochen === true;
}

function isRetryableError(err) {
  // Ein Abbruch ist eine Entscheidung, kein Ausfall: weder der Wunsch des
  // Nutzers noch eine Zeitüberschreitung darf zu einem neuen Versuch
  // führen. Sonst wartete man nach einem "Abbrechen" noch dreimal so lang.
  if (istAbbruch(err)) return false;
  // Ein abgebrochener Stream, der schon Text ausgeliefert hat, darf nicht
  // wiederholt werden — der Nutzer sähe den Anfang sonst doppelt.
  if (err?.noRetry) return false;
  if (err instanceof ProviderError) {
    if (typeof err.status === 'number') return isRetryableStatus(err.status);
    return false;
  }

  // Fetch wirft bei Netzwerkfehlern typischerweise TypeError (ohne Statuscode)
  if (err instanceof TypeError) return true;

  return false;
}

function normalizeMessages(messages) {
  if (!Array.isArray(messages)) return [];

  return messages
    .filter(Boolean)
    .map((m) => {
      const msg = { role: m.role, content: m.content ?? '' };
      if (Array.isArray(m.tool_calls) && m.tool_calls.length > 0) msg.tool_calls = m.tool_calls;
      if (typeof m.tool_call_id === 'string') msg.tool_call_id = m.tool_call_id;
      return msg;
    })
    .filter((m) => typeof m.role === 'string' && (typeof m.content === 'string' || Array.isArray(m.tool_calls)));
}

async function postChatJson({ apiKey, body, extraHeaders = {}, signal, apiBackend, ollamaEndpoint }) {
  const url = `${getApiBase({ apiBackend, ollamaEndpoint })}/chat/completions`;

  const headers = {
    'Content-Type': 'application/json',
    ...extraHeaders,
    ...providerHeaders(apiBackend, apiKey),
  };

  return fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });
}

async function sendNonStreaming({ apiKey, body, signal, apiBackend, ollamaEndpoint }) {
  const response = await postChatJson({ apiKey, body: { ...body, stream: false }, signal, apiBackend, ollamaEndpoint });

  if (!response.ok) throw await antwortFehler(response, 'API-Request');

  const json = await response.json();
  const message = json?.choices?.[0]?.message;
  const toolCalls = message?.tool_calls;
  if (Array.isArray(toolCalls) && toolCalls.length > 0) {
    return { content: null, tool_calls: toolCalls };
  }
  return { content: message?.content ?? '', tool_calls: null };
}

async function sendStreaming({ apiKey, body, onDelta, lebenszeichen, signal, apiBackend, ollamaEndpoint }) {
  const response = await postChatJson({ apiKey, body: { ...body, stream: true }, signal, apiBackend, ollamaEndpoint });

  if (!response.ok) throw await antwortFehler(response, 'API-Stream');

  if (!response.body) {
    throw new ProviderError('API-Stream: kein Response-Body erhalten.');
  }

  const decoder = new TextDecoder();
  const reader = response.body.getReader();

  let buffer = '';
  let fullText = '';
  let done = false;
  const toolCallsMap = {}; // index → { id, type, function: { name, arguments } }

  /** Eine SSE-Zeile auswerten; true bei [DONE]. */
  const verarbeite = (rawLine) => {
    const line = rawLine.trim();
    if (!line.startsWith('data:')) return false;

    const data = line.slice('data:'.length).trim();
    if (!data) return false;
    if (data === '[DONE]') return true;

    let json;
    try {
      json = JSON.parse(data);
    } catch {
      return false;
    }

    const delta =
      json?.choices?.[0]?.delta?.content ??
      json?.choices?.[0]?.message?.content ??
      json?.choices?.[0]?.text ??
      '';

    if (typeof delta === 'string' && delta.length > 0) {
      fullText += delta;
      onDelta?.(delta);
    }

    const deltaToolCalls = json?.choices?.[0]?.delta?.tool_calls;
    if (Array.isArray(deltaToolCalls)) {
      for (const tc of deltaToolCalls) {
        const idx = tc.index ?? 0;
        if (!toolCallsMap[idx]) {
          toolCallsMap[idx] = { id: tc.id ?? '', type: 'function', function: { name: tc.function?.name ?? '', arguments: '' } };
        }
        if (tc.function?.arguments) {
          toolCallsMap[idx].function.arguments += tc.function.arguments;
        }
        if (tc.id && !toolCallsMap[idx].id) toolCallsMap[idx].id = tc.id;
        if (tc.function?.name && !toolCallsMap[idx].function.name) toolCallsMap[idx].function.name = tc.function.name;
      }
    }
    return false;
  };

  try {
    while (!done) {
      const { value, done: streamDone } = await reader.read();
      if (streamDone) break;
      // Jedes Stück zählt als Lebenszeichen, nicht nur sichtbarer Text: ein
      // Modell, das lange nur Werkzeug-Argumente oder Denkschritte streamt,
      // lief sonst nach CHAT_TIMEOUT_MS in den Wachhund.
      lebenszeichen?.();

      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      done = lines.some(verarbeite);
    }
    // Endet der Stream ohne abschliessenden Zeilenumbruch, stand die letzte
    // Zeile noch im Puffer — und mit ihr das Ende der Antwort.
    if (!done) (buffer + decoder.decode()).split('\n').some(verarbeite);
  } finally {
    // Verbindung in jedem Fall freigeben, auch wenn read() geworfen hat.
    try { reader.releaseLock(); } catch { /* Reader bereits freigegeben */ }
    try { await response.body.cancel(); } catch { /* Stream bereits beendet */ }
  }

  const accToolCalls = Object.values(toolCallsMap);
  // Tool-Calls auch dann melden, wenn das Modell zusätzlich Text geliefert
  // hat. Vorher wurden sie in dem Fall stillschweigend verworfen.
  if (accToolCalls.length > 0) {
    return { content: fullText || null, tool_calls: accToolCalls };
  }
  return { content: fullText, tool_calls: null };
}

async function sendWithRetry(executor, { maxRetries, baseDelayMs, signal }) {
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await executor();
    } catch (err) {
      if (!isRetryableError(err)) throw err;
      if (attempt === maxRetries) throw err;

      const backoff = Math.round(baseDelayMs * 2 ** attempt + Math.random() * 200);
      const retryAfterMs = err instanceof ProviderError ? err.retryAfterMs : null;
      const delay = typeof retryAfterMs === 'number' ? Math.max(backoff, retryAfterMs) : backoff;
      if (delay > MAX_RETRY_WARTEN_MS) throw err;
      await sleep(delay, signal);
    }
  }

  throw new Error('Unreachable: sendWithRetry konnte nicht terminieren.');
}

export async function sendChatMessage(
  messages,
  tools,
  model = process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
  temperature = 0.7,
  maxTokens = 4096,
  options = {},
) {
  const normalized = normalizeMessages(messages);
  const apiBackend = options.apiBackend || 'openrouter';
  const apiKey = getApiKey(options.apiKey, apiBackend);

  // Ollama läuft lokal und kennt keine Authentifizierung — postChatJson
  // setzt dort auch keinen Authorization-Header. Nur die Cloud-Anbieter
  // brauchen einen Key.
  if (!apiKey && apiBackend !== 'ollama') {
    const provider = getProvider(apiBackend);
    throw new Error(`${provider.label} API-Key fehlt. Hinterlege ihn in den Einstellungen oder setze \`${provider.envKeys[0]}\` in der Umgebung.`);
  }

  const body = {
    model,
    messages: normalized,
    temperature,
    max_tokens: maxTokens,
    ...(Array.isArray(tools) && tools.length > 0 ? { tools } : {}),
  };

  const maxRetries = Number.isFinite(options.maxRetries) ? options.maxRetries : 3;
  const baseDelayMs = Number.isFinite(options.baseDelayMs) ? options.baseDelayMs : 450;

  const tryStreaming = Boolean(options.stream);
  const onDelta = typeof options.onDelta === 'function' ? options.onDelta : null;
  const ollamaEndpoint = options.ollamaEndpoint || 'http://localhost:11434';

  // Merkt sich, ob bereits Text beim Aufrufer angekommen ist. Sobald das
  // passiert ist, darf weder ein Retry noch der Non-Streaming-Fallback den
  // Text erneut von vorne liefern.
  let deltaDelivered = false;

  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : CHAT_TIMEOUT_MS;
  // Der Wachhund gehört zum einzelnen Versuch, nicht zum ganzen Aufruf:
  // ein Retry bekommt ein frisches Zeitfenster.
  let wachhund = null;

  const trackedOnDelta = onDelta
    ? (delta) => {
      deltaDelivered = true;
      // Es fliesst — die Uhr auf null.
      wachhund?.neuStarten();
      onDelta(delta);
    }
    : null;

  /**
   * Übersetzt einen Abbruch in eine Meldung, mit der der Nutzer etwas
   * anfangen kann. Ein nacktes "AbortError" sagt niemandem, ob er selbst
   * abgebrochen hat oder der Anbieter nicht antwortete.
   */
  const alsAbbruchFehler = (err) => {
    if (!istAbbruch(err)) return err;
    const abgelaufen = wachhund?.istAbgelaufen();
    const fehler = new Error(abgelaufen
      ? `Keine Antwort seit ${Math.round(timeoutMs / 1000)} Sekunden — Anfrage abgebrochen.`
      : 'Anfrage abgebrochen.');
    fehler.name = 'AbortError';
    fehler.abgebrochen = true;
    fehler.zeitueberschreitung = Boolean(abgelaufen);
    return fehler;
  };

  const mitWachhund = async (arbeit) => {
    wachhund = mitZeitlimit(options.signal, timeoutMs);
    try {
      return await arbeit(wachhund.signal);
    } finally {
      wachhund.aufraeumen();
    }
  };

  const ohneStream = async () => {
    try {
      return await mitWachhund((signal) => sendNonStreaming({
        apiKey, body, signal, apiBackend, ollamaEndpoint,
      }));
    } catch (err) {
      throw alsAbbruchFehler(err);
    }
  };

  const executor = async () => {
    if (!tryStreaming || !trackedOnDelta) return ohneStream();
    try {
      return await mitWachhund((signal) => sendStreaming({
        apiKey, body, onDelta: trackedOnDelta, lebenszeichen: () => wachhund?.neuStarten(), signal, apiBackend, ollamaEndpoint,
      }));
    } catch (err) {
      if (deltaDelivered && err && typeof err === 'object') err.noRetry = true;
      throw alsAbbruchFehler(err);
    }
  };

  try {
    return await sendWithRetry(executor, { maxRetries, baseDelayMs, signal: options.signal });
  } catch (err) {
    if (tryStreaming && onDelta && !deltaDelivered && err instanceof ProviderError && isRetryableStatus(err.status)) {
      return await sendWithRetry(ohneStream, { maxRetries, baseDelayMs, signal: options.signal });
    }
    throw err;
  }
}

// Ohne Limit blieb "Modelle laden" bei einem stummen Endpunkt ewig hängen.
const MODELS_TIMEOUT_MS = 15_000;

/**
 * Listet die Modell-IDs des Backends. Ollama über /api/tags (liefert auch
 * Modelle, die /v1/models nicht kennt), alle anderen über das
 * OpenAI-übliche /models.
 */
export async function getModels({ apiBackend = 'openrouter', apiKey, ollamaEndpoint } = {}) {
  if (apiBackend === 'ollama') {
    const base = getOllamaBase(ollamaEndpoint);
    const response = await fetch(`${base}/api/tags`, { method: 'GET', signal: AbortSignal.timeout(MODELS_TIMEOUT_MS) });
    if (!response.ok) {
      throw new Error(`Ollama antwortet nicht (${response.status}). Läuft Ollama auf ${base}?`);
    }
    const json = await response.json();
    return (json?.models || []).map((m) => m.name || m.model || String(m));
  }

  const key = getApiKey(apiKey, apiBackend);
  const response = await fetch(`${getApiBase({ apiBackend })}/models`, {
    method: 'GET',
    headers: key ? providerHeaders(apiBackend, key) : {},
    signal: AbortSignal.timeout(MODELS_TIMEOUT_MS),
  });
  if (!response.ok) throw await antwortFehler(response, 'Modellliste');
  const json = await response.json();
  return (json?.data || [])
    .map((m) => m?.id)
    .filter((id) => typeof id === 'string' && id)
    .sort((a, b) => a.localeCompare(b));
}
