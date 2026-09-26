// @ts-check
// Portraets in der Spieleransicht sind optional. Eigene Datei, weil das
// zweite Fenster direkt mit dem Hash geladen werden muss — ein reiner
// Hash-Wechsel auf einer geladenen Seite startet den Renderer nicht neu.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

/** Laedt die Spieleransicht mit einer bestimmten Einstellung. */
async function oeffneSpielersicht(page, anzeigen) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((wert) => {
    // Nach dem Stub: der Gegner bekommt ein Bild, die Spielfigur nicht.
    // So wird auch der Platzhalter geprüft, der die Namen in einer
    // Flucht hält.
    window.__schirmwerkPortraits = {
      'npc:2': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    };
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => (kanal === 'settings:get'
      ? Promise.resolve({ api: {}, ui: { theme: 'dark', palette: 'standard', playerPortraits: wert } })
      : echt(kanal, arg));
  }, anzeigen);
  await page.goto('/#spieler');
  await expect(page.locator('.player-root')).toBeVisible({ timeout: 10_000 });
}

test.describe('Porträts in der Spieleransicht', () => {
  test('zeigt sie, wenn die Einstellung an ist', async ({ page }) => {
    await oeffneSpielersicht(page, true);
    await expect(page.locator('.player-combat-portrait')).toHaveCount(2);
    // Der Gegner hat ein Bild, die Spielfigur nicht — der Platzhalter
    // haelt die Namen trotzdem in einer Flucht.
    await expect(page.locator('img.player-combat-portrait')).toHaveCount(1);
    await expect(page.locator('.player-combat-portrait--leer')).toHaveCount(1);
  });

  test('holt ein geändertes Porträt neu und verwirft alle beim Kampagnenwechsel', async ({ page }) => {
    await oeffneSpielersicht(page, true);
    await expect(page.locator('img.player-combat-portrait')).toHaveCount(1);
    // Die Spielleitung wählt für die Spielfigur ein Porträt.
    await page.evaluate(() => {
      window.__schirmwerkPortraits['character:1'] = window.__schirmwerkPortraits['npc:2'];
      window.__schirmwerkEmit('spieler:aktualisieren', 'portrait:choose');
    });
    await expect(page.locator('img.player-combat-portrait')).toHaveCount(2);
    // Andere Kampagne: dieselben Nummern, andere Figuren ohne Bild.
    await page.evaluate(() => {
      window.__schirmwerkPortraits = {};
      window.__schirmwerkEmit('campaign:switched', 'Zweite');
    });
    await expect(page.locator('img.player-combat-portrait')).toHaveCount(0);
  });

  test('lässt sie weg, wenn die Einstellung aus ist', async ({ page }) => {
    // Der Standard: was die Gruppe sieht, ist eine bewusste Entscheidung.
    await oeffneSpielersicht(page, false);
    await expect(page.locator('.player-combat-row')).toHaveCount(2);
    await expect(page.locator('.player-combat-portrait')).toHaveCount(0);
  });

  test('verrät weiterhin keine Gegner-LP als Zahl', async ({ page }) => {
    // Ein Bild dazuzunehmen darf die Trennung nicht aufweichen.
    await oeffneSpielersicht(page, true);
    await expect(page.locator('.player-combat-bar')).toHaveCount(1);
    await expect(page.locator('.player-root')).not.toContainText('3/20');
  });
});
