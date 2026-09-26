// @ts-check
// Bögen mit Auto-Save dürfen Änderungen von aussen (KI im Chat, Undo) nicht
// mit ihrem alten Stand überschreiben.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('Charakterbogen: KI senkt die LP, danach getippte Notizen stellen sie nicht zurück', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await page.locator('.char-card', { hasText: 'Alrik Sonnenschild' }).click();

  // Die KI zieht Alrik 5 LP ab; das Chatfenster meldet das wie nach einem Undo.
  await page.evaluate(() => {
    window.__schirmwerkDaten['characters:getAll'][0].hp_current = 3;
    window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
  });
  await page.getByPlaceholder('Freie Notizen zum Charakter...').fill('Hat den Brief.');
  await page.waitForTimeout(2200);

  const updates = await page.evaluate(() => window.__schirmwerkCharUpdates);
  expect(updates.at(-1)).toEqual({ id: 1, data: { notes: 'Hat den Brief.' } });
});

test('NSC-Bogen: Änderung der KI bleibt stehen, geschrieben wird nur das Getippte', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => { window.__aufrufe.push([k, a]); return echt(k, a); };
  });
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
  await page.getByText('Bela Krämer').first().click();

  await page.evaluate(() => {
    window.__schirmwerkDaten['npcs:getAll'][0].hp_current = 1;
    window.dispatchEvent(new CustomEvent('schirmwerk:undo'));
  });
  await page.getByPlaceholder('Was treibt diesen NPC an?').fill('Rache');
  await expect.poll(() => page.evaluate(() => window.__aufrufe.filter(([k]) => k === 'npcs:update').map(([, a]) => a).at(-1)))
    .toEqual({ id: 2, data: { motivation: 'Rache', id: 2 } });
});
