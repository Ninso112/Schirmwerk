// @ts-check
// Mausrad-Zoom um den Cursor: der Kartenpunkt darunter bleibt stehen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('zoomt um den Mauszeiger statt um die Ecke', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  const leinwand = page.locator('.map-canvas');
  const inhalt = page.locator('.map-content');
  await expect(inhalt).toBeVisible();

  const box = await leinwand.boundingBox();
  const mx = 200;
  const my = 150;
  // Kartenkoordinate unter dem Cursor aus der aktuellen Transformation.
  const punkt = () => inhalt.evaluate((el, [x, y]) => {
    const [, tx, ty, s] = el.style.transform.match(/translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/).map(Number);
    return [(x - tx) / s, (y - ty) / s];
  }, [mx, my]);

  const vorher = await punkt();
  await page.mouse.move(box.x + mx, box.y + my);
  await page.mouse.wheel(0, -100);
  await expect(page.locator('.map-zoom-label')).not.toHaveText('Zoom: 100%');
  const nachher = await punkt();
  expect(nachher[0]).toBeCloseTo(vorher[0], 1);
  expect(nachher[1]).toBeCloseTo(vorher[1], 1);
});
