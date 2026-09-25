// Regressionstests aus dem Fehlersuch-Lauf, gegen echtes SQLite.
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const verzeichnis = fs.mkdtempSync(path.join(os.tmpdir(), 'schirmwerk-fehlersuche-'));
vi.mock('electron', () => ({ app: { getPath: () => verzeichnis } }));

const db = await import('./index.js');
const { abendEntwurf } = await import('../../shared/sessionRecap.js');

beforeAll(() => { db.initDatabase('fehlersuche'); });
afterAll(() => {
  db.closeDatabase();
  db.closeBestiary();
  fs.rmSync(verzeichnis, { recursive: true, force: true });
});

describe('dbUpdate auf einen gelöschten Eintrag', () => {
  it('schreibt kein Änderungsprotokoll (Auto-Save nach dem Löschen)', () => {
    const id = Number(db.createCharacter({ name: 'Gelöscht' }));
    db.deleteCharacter(id);
    const vorher = db.listChangelog(1000).length;
    expect(db.updateCharacter(id, { name: 'Nachzügler' })).toBe(0);
    expect(db.listChangelog(1000).length).toBe(vorher);
    // Das jüngste Undo trifft weiter das Löschen, nicht eine Geister-Änderung.
    expect(db.listChangelog(1)[0]).toMatchObject({ entity_id: id, action: 'delete' });
  });
});

describe('Abend abschliessen: Sitzung speichern', () => {
  it('speichert den Entwurf samt Hilfsfeldern (vorher: "no column named ausProtokoll")', () => {
    const entwurf = abendEntwurf({ sessions: [], changelog: [], t: (k) => k, heute: '2026-09-25' });
    expect(entwurf).toHaveProperty('ausProtokoll');
    const id = Number(db.createSession({ ...entwurf, cliffhanger: 'Ein Schuss fällt.' }));
    expect(db.getAllSessions().find((s) => s.id === id)).toMatchObject({ session_number: 1, cliffhanger: 'Ein Schuss fällt.' });
  });
});
