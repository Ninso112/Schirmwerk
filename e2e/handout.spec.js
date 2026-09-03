// @ts-check
// "An Spieler zeigen": Inhalte gezielt ins zweite Fenster schieben.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.describe('An Spieler zeigen', () => {
  // Eigenes Setup je Abschnitt: das Spieler-Fenster muss direkt mit dem
  // Hash geladen werden, und ein Reload würde den Stub-Zustand verwerfen.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installElectronStub);
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  });

  test('schickt einen Gegenstand ins Spieler-Fenster', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await page.locator('.items-list-item').first().click();
    await page.locator('.items-btn', { hasText: 'An Spieler zeigen' }).click();

    const roh = await page.evaluate(() => window.__schirmwerkHandout);
    const handout = JSON.parse(roh);
    expect(handout.title).toBe('Laterne des Hafenmeisters');
    expect(handout.text).toContain('Messing, verrußt.');
    expect(handout.text).toContain('Brennt auch bei Regen.');
  });

  test('lässt die Spielleitungs-Notizen eines Gegenstands draussen', async ({ page }) => {
    // Notizen sind für den Schirm, nicht für den Tisch.
    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await page.locator('.items-list-item').first().click();
    await page.locator('#item-notes').fill('GEHEIM: gehört dem Mörder');
    await page.locator('.items-btn', { hasText: 'An Spieler zeigen' }).click();

    const roh = await page.evaluate(() => window.__schirmwerkHandout);
    expect(roh).not.toContain('GEHEIM');
  });

  test('blendet erst nach dem Zeigen einen Knopf zum Leeren ein', async ({ page }) => {
    await expect(page.locator('.app-header-button--handout')).toHaveCount(0);

    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await page.locator('.items-list-item').first().click();
    await page.locator('.items-btn', { hasText: 'An Spieler zeigen' }).click();

    const leeren = page.locator('.app-header-button--handout');
    await expect(leeren).toBeVisible();

    await leeren.click();
    await expect(leeren).toHaveCount(0);
    expect(await page.evaluate(() => window.__schirmwerkHandout)).toBe('');
  });
});

test.describe('Spieleransicht zeigt das Handout', () => {
  test('stellt es vor die laufende Szene', async ({ page }) => {
    // Die Spielleitung hat es bewusst hergezeigt — das hat Vorrang.
    await page.addInitScript(installElectronStub);
    // Nach dem Stub, damit der Wert nicht wieder auf null gesetzt wird.
    await page.addInitScript(() => {
      window.__schirmwerkHandout = JSON.stringify({
        title: 'Der Brief', text: 'Komm allein. Mitternacht.', imagePath: '',
      });
    });
    await page.goto('/#spieler');
    await expect(page.locator('.player-root')).toBeVisible({ timeout: 10_000 });

    await expect(page.locator('.player-scene-title')).toHaveText('Der Brief');
    await expect(page.locator('.player-scene-text')).toContainText('Komm allein.');
    await expect(page.locator('.player-scene')).not.toContainText('Der Hafen bei Nacht');
  });
});
