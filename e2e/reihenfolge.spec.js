// @ts-check
// Drag-and-Drop-Reihenfolge wird gespeichert, nicht nur angezeigt.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('speichert die per Drag-and-Drop gesetzte Quest-Reihenfolge', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();

  const eintraege = page.locator('.story-tree .story-scene-item');
  await expect(eintraege).toHaveCount(2);
  await eintraege.nth(1).dragTo(eintraege.nth(0));

  await expect(eintraege.nth(0)).toContainText('Den Fährmann bezahlen');
  const gespeichert = await page.evaluate(() => window.__schirmwerkReihenfolgen);
  expect(gespeichert).toEqual([['quests:reorder', [8, 7]]]);
});
