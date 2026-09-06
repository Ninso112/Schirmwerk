// @ts-check
// Die Spieleransicht laedt auf Zuruf neu, nicht mehr im Zwei-Sekunden-Takt.
// Eigene Datei, weil das zweite Fenster direkt mit dem Hash geladen werden
// muss — ein reiner Hash-Wechsel startet den Renderer nicht neu.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

/**
 * Laedt die Spieleransicht und macht die Antworten des Stubs im Test
 * veraenderbar: window.__stand haelt, was der naechste Aufruf liefert.
 */
async function oeffneSpielersicht(page) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    window.__stand = {
      szenentitel: 'Der Hafen bei Nacht',
      palette: 'standard',
      abfragen: 0,
    };
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      if (kanal === 'story:getAll') {
        window.__stand.abfragen += 1;
        return Promise.resolve([{
          id: 5, title: window.__stand.szenentitel, act: 1, chapter: 2,
          status: 'Aktiv', sort_order: 0, description: 'Nebel liegt über den Kaimauern.',
          dm_notes: 'GEHEIM-SZENE: Der Hafenmeister ist der Mörder.',
        }]);
      }
      if (kanal === 'settings:get') {
        return Promise.resolve({
          api: {},
          ui: { theme: 'dark', palette: window.__stand.palette, playerPortraits: false },
        });
      }
      return echt(kanal, arg);
    };
  });
  await page.goto('/#spieler');
  await expect(page.locator('.player-root')).toBeVisible({ timeout: 10_000 });
}

test.describe('Spieleransicht aktualisiert sich auf Zuruf', () => {
  test('übernimmt eine geänderte Szene nach der Benachrichtigung', async ({ page }) => {
    await oeffneSpielersicht(page);
    await expect(page.locator('.player-scene-title')).toHaveText('Der Hafen bei Nacht');

    // Etwas aendert sich im Hauptprozess ...
    await page.evaluate(() => { window.__stand.szenentitel = 'Die Krypta unter dem Markt'; });
    // ... ohne Benachrichtigung bleibt das Bild zunaechst stehen.
    await expect(page.locator('.player-scene-title')).toHaveText('Der Hafen bei Nacht');

    await page.evaluate(() => window.__schirmwerkEmit('spieler:aktualisieren', 'story:update'));
    await expect(page.locator('.player-scene-title')).toHaveText('Die Krypta unter dem Markt');
  });

  test('zieht auch einen Palettenwechsel mitten in der Sitzung nach', async ({ page }) => {
    // Der eigentliche Fehler: die Darstellung wurde nur einmal beim Oeffnen
    // gelesen. Wer mitten im Spiel umstellte, sah das Spielerfenster auf dem
    // alten Schema stehenbleiben, bis er es schloss und neu oeffnete.
    await oeffneSpielersicht(page);
    await expect(page.locator('html')).toHaveAttribute('data-palette', 'standard');

    await page.evaluate(() => { window.__stand.palette = 'pergament'; });
    await page.evaluate(() => window.__schirmwerkEmit('spieler:aktualisieren', 'settings:set'));

    await expect(page.locator('html')).toHaveAttribute('data-palette', 'pergament');
  });

  test('fragt im Ruhezustand nicht mehr im Sekundentakt ab', async ({ page }) => {
    // Vorher: alle 2s eine Runde von fuenf IPC-Aufrufen, also rund 150
    // SQLite-Abfragen pro Minute im Leerlauf. Jetzt traegt die
    // Benachrichtigung, der Takt ist nur noch Netz.
    await oeffneSpielersicht(page);
    await expect(page.locator('.player-scene-title')).toBeVisible();

    const zuBeginn = await page.evaluate(() => window.__stand.abfragen);
    await page.waitForTimeout(6000);
    const danach = await page.evaluate(() => window.__stand.abfragen);

    // In sechs Sekunden haette der alte Takt mindestens drei weitere
    // Runden erzeugt.
    expect(danach - zuBeginn).toBeLessThan(2);
  });

  test('überlebt eine Benachrichtigung ohne Nutzlast', async ({ page }) => {
    // Electron ruft Listener als (event, ...args). Wer das erste Argument
    // fuer die Nutzlast haelt, schiebt das Event-Objekt in den State — genau
    // daran ist die Anwendung bei campaign:switched schon einmal gestorben.
    await oeffneSpielersicht(page);
    await page.evaluate(() => window.__schirmwerkEmit('spieler:aktualisieren'));
    await expect(page.locator('.player-root')).toBeVisible();
    await expect(page.locator('.player-scene-title')).toHaveText('Der Hafen bei Nacht');
  });
});
