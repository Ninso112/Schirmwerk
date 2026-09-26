// @ts-check
// Verstärkung aus dem Encounter-Baukasten, während ein Kampf läuft.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('hängt Encounter-Gegner an den wiederhergestellten Kampf an', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => {
      if (k === 'combat:load') {
        // Die Wiederherstellung kommt absichtlich spät an.
        return new Promise((r) => setTimeout(() => r({
          phase: 'combat', round: 2, currentTurnIndex: 0, combatLog: [],
          participants: [{ id: 1, isPlayer: true, name: 'Alrik Sonnenschild', hp_current: 8, hp_max: 12, initiative: 15, statusEffects: [] }],
        }), 300));
      }
      return echt(k, a);
    };
  });
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('schirmwerk:encounter', { detail: { npcIds: [2] } })));
  const namen = page.locator('.combat-participant-name');
  await expect(namen).toHaveCount(2);
  await expect(namen.nth(0)).toContainText('Alrik Sonnenschild');
  await expect(namen.nth(1)).toContainText('Bela Krämer');
});
