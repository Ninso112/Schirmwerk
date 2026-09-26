import { describe, it, expect, vi, afterEach } from 'vitest';
import http from 'node:http';

vi.mock('electron', () => ({ app: { getPath: () => '/tmp/schirmwerk-abort-test' } }));

const { sendChatMessage, istAbbruch, CHAT_TIMEOUT_MS } = await import('./api.js');

// Ein echter HTTP-Server, der sich verschieden schlecht benimmt. Gegen
// eine Attrappe des fetch waere nicht geprueft, ob der Abbruch bis zur
// Verbindung durchschlaegt — genau darum geht es hier.
let server;
let basis;

function starteServer(handler) {
  return new Promise((resolve) => {
    server = http.createServer(handler);
    server.listen(0, '127.0.0.1', () => {
      basis = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
}

afterEach(() => new Promise((resolve) => {
  if (!server) return resolve();
  server.closeAllConnections?.();
  server.close(() => resolve());
}));

const optionen = (extra = {}) => ({
  apiBackend: 'ollama',
  ollamaEndpoint: basis,
  maxRetries: 0,
  ...extra,
});

describe('Zeitlimit', () => {
  it('bricht ab, wenn der Anbieter gar nicht antwortet', async () => {
    // Verbindung annehmen und dann schweigen — der Fall, in dem die App
    // vorher unbegrenzt wartete und nur ein Neustart half.
    await starteServer(() => { /* keine Antwort, nie */ });

    const start = Date.now();
    await expect(
      sendChatMessage([{ role: 'user', content: 'hallo' }], undefined, 'm', 0.7, 100,
        optionen({ timeoutMs: 300 })),
    ).rejects.toThrow(/Keine Antwort seit/);
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it('markiert eine Zeitüberschreitung als Abbruch', async () => {
    await starteServer(() => {});
    try {
      await sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
        optionen({ timeoutMs: 200 }));
      throw new Error('haette werfen muessen');
    } catch (err) {
      expect(istAbbruch(err)).toBe(true);
      expect(err.zeitueberschreitung).toBe(true);
    }
  });

  it('lässt eine langsame, aber fliessende Antwort durch', async () => {
    // Das Limit ist ein Leerlauf-Limit: solange Text kommt, wird die Uhr
    // zurückgesetzt. Eine lange Antwort darf nicht abgeschnitten werden.
    await starteServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      let n = 0;
      const timer = setInterval(() => {
        n += 1;
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: `${n} ` } }] })}\n\n`);
        if (n === 6) {
          clearInterval(timer);
          res.write('data: [DONE]\n\n');
          res.end();
        }
      }, 60);
    });

    const stuecke = [];
    // Gesamtdauer ~360 ms, also deutlich über dem Limit von 200 ms —
    // zwischen zwei Stücken liegen aber nur 60 ms.
    const res = await sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
      optionen({ timeoutMs: 200, stream: true, onDelta: (d) => stuecke.push(d) }));

    expect(stuecke.join('').trim()).toBe('1 2 3 4 5 6');
    expect(res.content).toContain('6');
  });

  it('lässt fliessende Werkzeug-Argumente ohne Text durch', async () => {
    // Nur tool_calls, kein content: vorher setzte das die Uhr nie zurück.
    const teile = ['{"na', 'me":', '"Wi', 'rt"', '}'];
    await starteServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      let n = 0;
      const timer = setInterval(() => {
        const tc = { index: 0, ...(n === 0 ? { id: 'c1', function: { name: 'read_npc', arguments: teile[n] } } : { function: { arguments: teile[n] } }) };
        res.write(`data: ${JSON.stringify({ choices: [{ delta: { tool_calls: [tc] } }] })}\n\n`);
        n += 1;
        if (n === teile.length) {
          clearInterval(timer);
          res.write('data: [DONE]\n\n');
          res.end();
        }
      }, 60);
    });

    const res = await sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
      optionen({ timeoutMs: 200, stream: true, onDelta: () => {} }));
    expect(res.tool_calls[0].function.arguments).toBe('{"name":"Wirt"}');
  });

  it('hat ein brauchbares Standard-Limit', () => {
    expect(CHAT_TIMEOUT_MS).toBeGreaterThanOrEqual(30_000);
    expect(CHAT_TIMEOUT_MS).toBeLessThanOrEqual(300_000);
  });
});

describe('Abbruch durch den Nutzer', () => {
  it('beendet eine laufende Anfrage sofort', async () => {
    await starteServer(() => {});
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);

    const start = Date.now();
    await expect(
      sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
        optionen({ signal: controller.signal, timeoutMs: 60_000 })),
    ).rejects.toThrow(/abgebrochen/i);
    // Nicht bis zum Zeitlimit gewartet.
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it('unterscheidet den Nutzerabbruch von einer Zeitüberschreitung', async () => {
    await starteServer(() => {});
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 50);
    try {
      await sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
        optionen({ signal: controller.signal, timeoutMs: 60_000 }));
      throw new Error('haette werfen muessen');
    } catch (err) {
      expect(istAbbruch(err)).toBe(true);
      expect(err.zeitueberschreitung).toBe(false);
      expect(err.message).not.toMatch(/Keine Antwort seit/);
    }
  });

  it('startet einen abgebrochenen Versuch nicht neu', async () => {
    // Sonst wartete man nach dem Abbrechen noch dreimal so lange.
    let anfragen = 0;
    await starteServer(() => { anfragen += 1; });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);

    await expect(
      sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
        optionen({ signal: controller.signal, maxRetries: 3, baseDelayMs: 10 })),
    ).rejects.toThrow();
    expect(anfragen).toBe(1);
  });

  it('greift auch, wenn das Signal schon vorher abgebrochen war', async () => {
    await starteServer(() => {});
    const controller = new AbortController();
    controller.abort();
    await expect(
      sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
        optionen({ signal: controller.signal })),
    ).rejects.toThrow(/abgebrochen/i);
  });
});

describe('istAbbruch', () => {
  it('erkennt die verschiedenen Formen', () => {
    expect(istAbbruch({ name: 'AbortError' })).toBe(true);
    expect(istAbbruch({ abgebrochen: true })).toBe(true);
    expect(istAbbruch(new Error('irgendwas'))).toBe(false);
    expect(istAbbruch(null)).toBe(false);
  });
});

describe('Randfälle des Streams und der Wiederholung', () => {
  it('liest die letzte Zeile auch ohne abschliessenden Zeilenumbruch', async () => {
    await starteServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/event-stream' });
      res.write('data: {"choices":[{"delta":{"content":"Hal"}}]}\n\n');
      res.end('data: {"choices":[{"delta":{"content":"lo"}}]}');
    });
    const r = await sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
      optionen({ stream: true, onDelta: () => {} }));
    expect(r.content).toBe('Hallo');
  });

  it('bricht die Wartezeit vor einem neuen Versuch sofort ab', async () => {
    await starteServer((_req, res) => {
      res.writeHead(429, { 'Retry-After': '30' });
      res.end();
    });
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 200);
    const start = Date.now();
    await expect(sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
      optionen({ maxRetries: 2, signal: controller.signal }))).rejects.toThrow(/abgebrochen/);
    expect(Date.now() - start).toBeLessThan(3000);
  });

  it('sitzt ein stundenlanges Retry-After nicht aus', async () => {
    await starteServer((_req, res) => {
      res.writeHead(429, { 'Retry-After': '3600' });
      res.end();
    });
    await expect(sendChatMessage([{ role: 'user', content: 'x' }], undefined, 'm', 0.7, 100,
      optionen({ maxRetries: 2 }))).rejects.toThrow(/429/);
  });
});
