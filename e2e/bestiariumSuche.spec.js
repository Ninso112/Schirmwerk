// @ts-check
// Treffer aus dem Bestiarium in der Volltextsuche. Geprueft wird hier die
// Oberflaeche: Beschriftung und wohin ein Klick fuehrt. Die Suchlogik
// selbst steht in src/main/database/bestiariumSuche.test.js.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      if (kanal === 'search:global') {
        // So sieht die Antwort aus, seit beide Datenbanken durchsucht
        // werden: Kampagne und globales Bestiarium in einer Liste.
        return Promise.resolve([
          { type: 'enemy_templates', typeLabel: 'Bestiarium', id: 1,
            title: 'Sumpfhexe von Ravenna', snippet: 'Riecht nach Torf…', score: 9 },
          { type: 'npcs', typeLabel: 'NPC', id: 2,
            title: 'Torfstecher Bram', snippet: 'Sumpfführer', score: 3 },
        ]);
      }
      return echt(kanal, arg);
    };
  });
  await page.goto('/');
  await expect(page.locator('.tab-content, #root')).toBeVisible({ timeout: 10_000 });
});

test.describe('Bestiarium in der Volltextsuche', () => {
  test('zeigt Vorlagen neben Kampagnen-Treffern', async ({ page }) => {
    await page.keyboard.press('Control+f');
    await page.locator('.search-modal input[type="text"]').fill('Sumpf');

    const treffer = page.locator('.search-modal-result');
    await expect(treffer).toHaveCount(2, { timeout: 5_000 });
    await expect(treffer.first()).toContainText('Sumpfhexe von Ravenna');
    await expect(treffer.first()).toContainText('Bestiarium');
  });

  test('führt beim Anklicken in den Gegner-Reiter', async ({ page }) => {
    // Ohne Eintrag in TYPE_TABS wuerde der Dialog nur zugehen und der
    // Reiter bliebe stehen, wo er war.
    await page.keyboard.press('Control+f');
    await page.locator('.search-modal input[type="text"]').fill('Sumpf');
    await expect(page.locator('.search-modal-result').first()).toBeVisible({ timeout: 5_000 });

    await page.locator('.search-modal-result', { hasText: 'Sumpfhexe' }).click();

    await expect(page.locator('.search-modal')).toHaveCount(0);
    await expect(page.locator('.tabbar-tab', { hasText: 'Gegner' })).toHaveClass(/is-active/);
  });
});
