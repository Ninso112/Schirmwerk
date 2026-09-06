import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

// Das Spielerfenster wird zentral angestossen: registerIpcHandlers() legt
// sich einmalig um ipcMain.handle und benachrichtigt nach jedem Handler,
// dessen Kanal nicht als "nur lesend" gefuehrt wird.
//
// Diese Tests halten die Liste an der Wirklichkeit fest. Sie ist eine
// Negativliste, und die Richtung ist der eigentliche Entwurf: ein nicht
// eingetragener Kanal erzeugt ein ueberfluessiges Neuladen (harmlos),
// nicht ein veraltetes Bild vor der Gruppe (still und schaedlich).

const main = readFileSync('src/main/main.js', 'utf8');

const registrierteKanaele = [...main.matchAll(/ipcMain\.handle\('([a-zA-Z:]+)'/g)]
  .map((m) => m[1]);

const leseliste = (() => {
  const block = main.match(/const NUR_LESENDE_KANAELE = new Set\(\[([\s\S]*?)\]\)/);
  if (!block) throw new Error('NUR_LESENDE_KANAELE nicht gefunden');
  return [...block[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
})();

describe('Leseliste fuer die Spieler-Benachrichtigung', () => {
  it('nennt nur Kanaele, die es wirklich gibt', () => {
    // Ein Tippfehler oder ein umbenannter Kanal wuerde die Ausnahme still
    // verlieren: der Kanal gaelte wieder als schreibend und loeste bei
    // jedem Lesezugriff ein Neuladen aus.
    const echte = new Set(registrierteKanaele);
    const erfunden = leseliste.filter((k) => !echte.has(k));
    expect(erfunden, `kein solcher Kanal: ${erfunden.join(', ')}`).toEqual([]);
  });

  it('laesst keinen offensichtlichen Lese-Kanal aus', () => {
    // Kein Korrektheits-, sondern ein Sparsamkeitstest: diese Kanaele
    // aendern nichts, ein Neuladen waere reine Arbeit ohne Anlass.
    const siehtLesendAus = registrierteKanaele.filter((k) =>
      /:(get|getAll|getById|getActive|getMany|list|load|facets|history|backups|isOpen|global|getVersion|getOllamaModels)$/.test(k),
    );
    expect(siehtLesendAus.length).toBeGreaterThan(20);
    const fehlend = siehtLesendAus.filter((k) => !leseliste.includes(k));
    expect(fehlend, `fehlt in der Leseliste: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('fuehrt keinen schreibenden Kanal als lesend', () => {
    // Andersherum der gefaehrliche Fall: stuende hier ein Schreibkanal,
    // bliebe genau seine Aenderung beim Spielerfenster unsichtbar.
    const schreibendeWoerter = /:(set|save|create|update|delete|clear|reset|switch|import|export|undo|toggle|copy|choose|restore|backupNow|sendMessage|roll)$/;
    const falschEinsortiert = leseliste.filter((k) => schreibendeWoerter.test(k));
    expect(falschEinsortiert, `schreibt, gilt aber als lesend: ${falschEinsortiert.join(', ')}`).toEqual([]);
  });
});

describe('Verdrahtung im Hauptprozess', () => {
  it('stellt ipcMain.handle nach der Registrierung wieder her', () => {
    // Ohne das Zuruecksetzen wuerde ein zweiter Aufruf von
    // registerIpcHandlers() jeden Handler doppelt einpacken.
    expect(main).toMatch(/ipcMain\.handle = rohesHandle;/);
  });

  it('benachrichtigt erst nach erfolgreichem Handler', () => {
    // Eine geworfene Ausnahme hat nichts geaendert; das await muss also
    // vor der Benachrichtigung stehen.
    const wrapper = main.match(/rohesHandle\(kanal, async \(event, \.\.\.args\) => \{([\s\S]*?)\n {4}\}\)/);
    expect(wrapper, 'Wrapper nicht gefunden').toBeTruthy();
    const körper = wrapper[1];
    expect(körper.indexOf('await behandler')).toBeLessThan(körper.indexOf('benachrichtigeSpielerfenster'));
  });

  it('sendet nichts, wenn kein Spielerfenster offen ist', () => {
    expect(main).toMatch(/if \(!playerWindow \|\| playerWindow\.isDestroyed\(\)\) return;/);
  });
});
