// @ts-check
// Spieleransicht (zweites Fenster). Eigene Datei, weil sie mit dem Hash
// '#spieler' geladen werden muss: ein Hash-Wechsel auf einer bereits
// geladenen Seite loest keinen Neustart des Renderers aus.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/#spieler');
  await expect(page.locator('.player-root')).toBeVisible({ timeout: 10_000 });
});

test.describe('Spieleransicht', () => {
  test('zeigt die laufende Szene', async ({ page }) => {
    await expect(page.locator('.player-scene-title')).toHaveText('Der Hafen bei Nacht');
    await expect(page.locator('.player-scene-text')).toContainText('Nebel liegt über den Kaimauern.');
  });

  test('verrät keine Spielleitungs-Geheimnisse', async ({ page }) => {
    // Der eigentliche Zweck der Ansicht. dm_notes und secrets sind im
    // Schema als spielleitungsseitig gedacht und dürfen hier nie landen.
    const text = await page.locator('.player-root').innerText();
    expect(text).not.toContain('GEHEIM-SZENE');
    expect(text).not.toContain('GEHEIM-ORT');
    expect(text).not.toContain('Mörder');
  });

  test('zeigt Gegner-LP nur als Balken, Spielerfiguren als Zahl', async ({ page }) => {
    // Die Gruppe soll den Zustand eines Gegners schätzen, nicht ablesen.
    await expect(page.locator('.player-combat-hp')).toHaveCount(1);
    await expect(page.locator('.player-combat-hp')).toHaveText('8/12');

    await expect(page.locator('.player-combat-bar')).toHaveCount(1);
    await expect(page.locator('.player-root')).not.toContainText('3/20');
  });

  test('markiert, wer am Zug ist', async ({ page }) => {
    await expect(page.locator('.player-combat-row.is-active')).toHaveCount(1);
    await expect(page.locator('.player-combat-row.is-active')).toContainText('Alrik Sonnenschild');
  });

  test('hat weder Chat noch Tabs noch Einstellungen', async ({ page }) => {
    await expect(page.locator('.chat-panel')).toHaveCount(0);
    await expect(page.locator('.app-header-button')).toHaveCount(0);
    await expect(page.locator('.tabbar')).toHaveCount(0);
  });

  test('zeigt die Karte mit Markern', async ({ page }) => {
    await expect(page.locator('.player-map')).toBeVisible();
    await expect(page.locator('.player-map-marker')).toHaveCount(1);
    // Der unbekannte Ort bleibt verborgen, samt Namen im Tooltip.
    await expect(page.locator('.player-map-marker[title="GEHEIM-VERSTECK"]')).toHaveCount(0);
  });
});
