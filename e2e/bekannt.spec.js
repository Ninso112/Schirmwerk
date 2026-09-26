// @ts-check
// "Den Spielern bekannt" an NSCs, Orten und Fraktionen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => { window.__aufrufe.push([k, a]); return echt(k, a); };
  });
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});
const letzter = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, a]) => a).at(-1), kanal);

test('NSC als bekannt markieren', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
  await page.getByText('Bela Krämer').first().click();
  const schalter = page.getByLabel('Den Spielern bekannt');
  await expect(schalter).not.toBeChecked();
  await schalter.check();
  await page.getByRole('button', { name: 'Speichern' }).last().click();
  await expect.poll(async () => (await letzter(page, 'npcs:update'))?.data?.bekannt).toBe(1);
});

test('Einen Ort herzeigen macht ihn bekannt', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  await page.locator('.map-subtab', { hasText: 'Orte' }).click();
  await page.locator('.map-loc-item', { hasText: 'GEHEIM-VERSTECK' }).click();
  await expect(page.getByLabel('Den Spielern bekannt')).not.toBeChecked();
  await page.getByRole('button', { name: 'An Spieler zeigen' }).click();
  await expect.poll(() => letzter(page, 'locations:update')).toEqual({ id: 6, data: { bekannt: 1 } });
  await expect(page.getByLabel('Den Spielern bekannt')).toBeChecked();
});

test('Fraktion: Schalter im Editor', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Fraktionen' }).click();
  await page.locator('.story-scene-item', { hasText: 'Krämergilde' }).click();
  await page.getByLabel('Den Spielern bekannt').check();
  await expect.poll(async () => (await letzter(page, 'factions:update'))?.data?.bekannt).toBe(1);
});
