import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Die Referenzen in docs/ waren mehrfach veraltet, ohne dass es auffiel.
// Diese Tests halten sie an den Code gekoppelt.

const tools = readFileSync('src/shared/tools.js', 'utf8');
const main = readFileSync('src/main/main.js', 'utf8');

describe('docs/tools.md', () => {
  it('beschreibt jedes Werkzeug aus tools.js', () => {
    const doc = readFileSync('docs/tools.md', 'utf8');
    const namen = [...tools.matchAll(/name: '([a-z_]+)'/g)].map((m) => m[1]);
    expect(namen.length).toBeGreaterThan(20);
    const fehlend = namen.filter((n) => !doc.includes(n));
    expect(fehlend, `undokumentiert: ${fehlend.join(', ')}`).toEqual([]);
  });
});

describe('docs/ipc-channels.md', () => {
  it('beschreibt jeden IPC-Kanal aus main.js', () => {
    const doc = readFileSync('docs/ipc-channels.md', 'utf8');
    const kanaele = [...main.matchAll(/ipcMain\.handle\('([a-zA-Z:]+)'/g)].map((m) => m[1]);
    expect(kanaele.length).toBeGreaterThan(30);

    // Jeden Kanal beim Namen nennen. Vorher genügte der Präfix — dadurch
    // rutschte jeder neue Kanal einer bereits dokumentierten Domäne
    // ungeprüft durch, etwa chat:history neben chat:sendMessage.
    // Ausnahme sind die gleichförmigen CRUD-Domänen, die als Tabelle mit
    // einer Sammelzeile (`characters:*`) beschrieben sind.
    const crudDomaenen = new Set([
      'characters', 'npcs', 'story', 'plotHooks', 'locations',
      'sessions', 'notes', 'quests', 'factions', 'items', 'randomTables', 'maps', 'chronicle', 'handouts', 'clues',
    ]);
    const fehlend = kanaele.filter((k) => {
      const [domaene] = k.split(':');
      if (crudDomaenen.has(domaene) && doc.includes(`${domaene}:`)) return false;
      return !doc.includes(`\`${k}\``);
    });
    expect(fehlend, `undokumentiert: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('beschreibt auch die Kanäle vom Haupt- zum Renderer-Prozess', () => {
    // Geprüft wurden bisher nur die invoke-Kanäle. Ein neuer Broadcast
    // konnte deshalb undokumentiert bleiben, ohne dass ein Test anschlug —
    // genau so ist spieler:aktualisieren zuerst durchgerutscht.
    const doc = readFileSync('docs/ipc-channels.md', 'utf8');
    const gesendet = [...main.matchAll(/send\('([a-zA-Z:]+)'/g)].map((m) => m[1]);
    const eindeutig = [...new Set(gesendet)];
    expect(eindeutig.length).toBeGreaterThan(4);
    const fehlend = eindeutig.filter((k) => !doc.includes(`\`${k}\``));
    expect(fehlend, `undokumentiert: ${fehlend.join(', ')}`).toEqual([]);
  });
});

describe('docs/architecture.md', () => {
  const doc = readFileSync('docs/architecture.md', 'utf8');

  it('verweist nicht mehr auf umbenannte oder aufgelöste Dateien', () => {
    expect(doc).not.toContain('preload.js');
    expect(doc).not.toContain('global.css (~');
  });

  it('beschreibt den aktuellen Aufbau', () => {
    for (const begriff of ['database/', 'changelog.js', 'items', 'themes.css', 'preload.cjs']) {
      expect(doc, `fehlt: ${begriff}`).toContain(begriff);
    }
  });
});
