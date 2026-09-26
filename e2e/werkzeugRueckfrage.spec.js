// @ts-check
// Rückfragen der KI vor dem Schreiben: Warteschlange und automatische Genehmigung.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

async function starte(page) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    window.__antworten = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => {
      if (k === 'tool:confirmResponse') window.__antworten.push(a);
      return echt(k, a);
    };
  });
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
}
const frage = (page, id, text) => page.evaluate(([i, t]) => window.__schirmwerkEmit('tool:confirmRequest', {
  requestId: i, toolName: 'create_npc', toolArgs: {}, isWrite: true, humanDescription: t,
}), [id, text]);
const antworten = (page) => page.evaluate(() => window.__antworten);

test('zwei gleichzeitige Rückfragen gehen beide nicht verloren', async ({ page }) => {
  await starte(page);
  await frage(page, 'a', 'NPC "Erster" erstellen');
  await frage(page, 'b', 'NPC "Zweiter" erstellen');
  await expect(page.getByText('NPC "Erster" erstellen')).toBeVisible();
  await page.locator('.confirm-btn--allow').click();
  await expect(page.getByText('NPC "Zweiter" erstellen')).toBeVisible();
  await page.locator('.confirm-btn--deny').click();
  expect(await antworten(page)).toEqual([{ requestId: 'a', approved: true }, { requestId: 'b', approved: false }]);
});

test('automatische Genehmigung lässt sich abschalten und gilt nur bis zum Neustart', async ({ page }) => {
  await starte(page);
  await frage(page, 'a', 'NPC "Erster" erstellen');
  await page.getByLabel('Schreib-Tools automatisch genehmigen').check();
  await page.locator('.confirm-btn--allow').click();
  // Kein Dialog mehr — aber ein Hinweis mit Ausschalter.
  await frage(page, 'b', 'NPC "Zweiter" erstellen');
  await expect.poll(() => antworten(page)).toContainEqual({ requestId: 'b', approved: true });
  await expect(page.locator('.confirm-auto-hinweis')).toBeVisible();

  // Neustart: ohne "Als Standard" wird wieder gefragt.
  await page.reload();
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  await expect(page.locator('.confirm-auto-hinweis')).toHaveCount(0);
  await frage(page, 'c', 'NPC "Dritter" erstellen');
  await expect(page.getByText('NPC "Dritter" erstellen')).toBeVisible();
  await page.locator('.confirm-btn--deny').click();

  // "Wieder fragen" schaltet ab.
  await frage(page, 'd', 'NPC "Vierter" erstellen');
  await page.getByLabel('Schreib-Tools automatisch genehmigen').check();
  await page.locator('.confirm-btn--allow').click();
  await page.getByRole('button', { name: 'Wieder fragen' }).click();
  await frage(page, 'e', 'NPC "Fünfter" erstellen');
  await expect(page.getByText('NPC "Fünfter" erstellen')).toBeVisible();
});
