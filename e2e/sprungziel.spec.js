// @ts-check
// Ein Suchtreffer öffnet den gefundenen Eintrag — vorher wechselte er nur
// den Tab, und man musste dort noch einmal suchen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

const TREFFER = {
  quest: { type: 'quests', id: 8, title: 'Den Fährmann bezahlen' },
  npc: { type: 'npcs', id: 2, title: 'Bela Krämer' },
  notiz: { type: 'notes', id: 11, title: 'Der Hafenmeister' },
  ort: { type: 'locations', id: 4, title: 'Ravenna' },
  gegenstand: { type: 'items', id: 3, title: 'Laterne des Hafenmeisters' },
  charakter: { type: 'characters', id: 1, title: 'Alrik Sonnenschild' },
};

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((treffer) => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => (kanal === 'search:global'
      ? Promise.resolve([{ ...treffer[arg], typeLabel: arg, snippet: '', score: 1 }])
      : echt(kanal, arg));
  }, TREFFER);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});

for (const [suchwort, { title }] of Object.entries(TREFFER)) {
  test(`öffnet den Treffer „${title}"`, async ({ page }) => {
    await page.keyboard.press('Control+f');
    await page.locator('.search-modal-input').fill(suchwort);
    await page.locator('.search-modal-result').first().click();
    // Der Eintrag steht im Editor bzw. Bogen — erkennbar am Namensfeld.
    await page.waitForFunction(
      (name) => [...document.querySelectorAll('input')].some((i) => i.value === name),
      title,
      { timeout: 5000 },
    );
  });
}

test('öffnet einen Gegenstand auch aus der offenen Bibliothek heraus', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await page.keyboard.press('Control+f');
  await page.locator('.search-modal-input').fill('gegenstand');
  await page.locator('.search-modal-result').first().click();
  await expect(page.locator('#item-name')).toHaveValue('Laterne des Hafenmeisters');
});
