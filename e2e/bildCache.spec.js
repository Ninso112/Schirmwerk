// @ts-check
// Bilder heissen je Kampagne "bild:1", "bild:2" … — nach einem Wechsel darf
// nicht das Bild der vorigen Kampagne stehen bleiben.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

const ROT = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';
const BLAU = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

test('Karte zeigt nach dem Kampagnenwechsel das Bild der neuen Kampagne', async ({ page }) => {
  await page.addInitScript(() => {
    window.__schirmwerkKarten = [{ id: 1, name: 'Hafen', image_path: 'bild:1', fog: '' }];
  });
  await page.addInitScript(installElectronStub);
  await page.addInitScript(([rot]) => {
    window.__bild = rot;
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => (k === 'images:get' ? Promise.resolve(window.__bild) : echt(k, a));
  }, [ROT]);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  const bild = page.locator('.map-view img').first();
  await expect(bild).toHaveAttribute('src', ROT);

  // Andere Kampagne, gleiche Nummer "bild:1", anderes Bild.
  await page.evaluate((blau) => {
    window.__bild = blau;
    window.__schirmwerkEmit('campaign:switched', 'Zweite');
  }, BLAU);
  await expect(bild).toHaveAttribute('src', BLAU);
});
