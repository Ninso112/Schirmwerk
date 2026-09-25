// @ts-check
// Regressionstests aus dem Fehlersuch-Lauf.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('Lines bleiben erhalten, wenn direkt danach die X-Karte kommt', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  // Langsames Nachlesen: vorher schrieb App in dieser Lücke seinen alten
  // Stand (ohne Lines) zusammen mit der X-Karte zurück.
  await page.addInitScript(() => {
    window.__sets = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => {
      if (k === 'meta:set' && a?.key === 'safety') window.__sets.push(JSON.parse(a.value));
      if (k === 'meta:get' && a === 'safety') return new Promise((r) => setTimeout(() => r(echt(k, a)), 400));
      return echt(k, a);
    };
  });
  await page.goto('/');
  await expect(page.getByPlaceholder('z.B. Gewalt gegen Kinder')).toBeVisible({ timeout: 10_000 });
  await page.getByPlaceholder('z.B. Gewalt gegen Kinder').fill('Spinnen');
  await page.locator('.dashboard-card-title').first().click();
  await page.keyboard.press('Control+x');
  await expect.poll(() => page.evaluate(() => window.__sets.at(-1))).toMatchObject({ lines: 'Spinnen', xKarte: true });
});

test('Offener Tab zeigt, was die KI gerade angelegt hat', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    let angelegt = false;
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => {
      if (k === 'chat:sendMessage') { angelegt = true; return Promise.resolve({ content: 'Szene angelegt.', aenderungen: 1 }); }
      if (k === 'story:getAll' && angelegt) {
        return echt(k, a).then((l) => [...l, { id: 99, title: 'Die Falle im Lagerhaus', act: 1, chapter: 2, status: 'Geplant', sort_order: 5, linked_npc_ids: [] }]);
      }
      return echt(k, a);
    };
  });
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await expect(page.locator('.story-scene-item').first()).toBeVisible();
  await page.getByPlaceholder('Schreibe an die KI…').fill('Leg eine Szene an');
  await page.keyboard.press('Enter');
  await expect(page.locator('.story-scene-item', { hasText: 'Die Falle im Lagerhaus' })).toBeVisible();
});
