// @ts-check
// Undo/Redo per Tastatur und Neuladen nach einem Kampagnenwechsel.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});

const verlauf = (page) => page.evaluate(() => window.__schirmwerkVerlauf);

test('Strg+Z geht Schritt für Schritt zurück, Strg+Shift+Z wieder vor', async ({ page }) => {
  // Vorher nahm jedes Strg+Z wieder den neuesten Eintrag zurück, und
  // Redo rief nur noch einmal Undo auf.
  await page.keyboard.press('Control+z');
  await expect.poll(() => verlauf(page)).toHaveLength(1);
  await page.keyboard.press('Control+z');
  await expect.poll(() => verlauf(page)).toHaveLength(2);
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(() => verlauf(page)).toHaveLength(3);
  expect(await verlauf(page)).toEqual([
    ['changelog:undo', 3],
    ['changelog:undo', 2],
    ['changelog:redo', 2],
  ]);
});

test('lädt den offenen Tab nach einem Kampagnenwechsel neu', async ({ page }) => {
  // Vorher zeigte der Tab die alte Kampagne weiter.
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  const abfragen = () => page.evaluate(() => window.__schirmwerkAbfragen['story:getAll'] ?? 0);
  await expect(page.locator('.story-tab')).toBeVisible();
  await page.waitForTimeout(300);
  const vorher = await abfragen();
  expect(vorher).toBeGreaterThan(0);
  await page.evaluate(() => window.__schirmwerkEmit('campaign:switched', 'Andere'));
  await expect.poll(abfragen).toBeGreaterThan(vorher);
});
