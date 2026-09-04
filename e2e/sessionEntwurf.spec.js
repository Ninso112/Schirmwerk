// @ts-check
// Der Changelog weiss, was an einem Abend passiert ist. Daraus einen
// Entwurf des Sitzungsprotokolls bauen, statt ihn abzutippen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await expect(page.locator('.log-tab')).toBeVisible({ timeout: 10_000 });
});

test.describe('Sitzung aus dem Protokoll', () => {
  test('füllt die Zusammenfassung mit dem, was seither geschah', async ({ page }) => {
    await page.locator('.log-add-btn--wide').click();

    // Reihenfolge im Bogen: Zusammenfassung, Entscheidungen, Cliffhanger.
    await expect(page.locator('.log-textarea').first()).toHaveValue(/Ghul/);
    await expect(page.locator('.log-textarea').first()).toHaveValue(/Hafen bei Nacht/);
  });

  test('lässt Älteres als die letzte Sitzung weg', async ({ page }) => {
    // Sonst stünde bei jeder Sitzung noch einmal alles Vorherige drin.
    await page.locator('.log-add-btn--wide').click();
    await expect(page.locator('.log-textarea').first()).not.toHaveValue(/Uralter Zeuge/);
  });

  test('zählt die Sitzungsnummer hoch', async ({ page }) => {
    await page.locator('.log-add-btn--wide').click();
    await expect(page.locator('.log-input--small').first()).toHaveValue('4');
  });

  test('übernimmt die Runde der letzten Sitzung', async ({ page }) => {
    await page.locator('.log-add-btn--wide').click();
    // Das Spielerfeld eindeutig über seinen Platzhalter treffen.
    await expect(page.getByPlaceholder('Anna, Bob, Carol…')).toHaveValue('Anna, Bob');
  });

  test('lässt Entscheidungen und Cliffhanger leer', async ({ page }) => {
    // Die stehen nicht im Protokoll — die weiss nur die Spielleitung.
    await page.locator('.log-add-btn--wide').click();
    const felder = page.locator('.log-textarea');
    await expect(felder).toHaveCount(3);
    await expect(felder.nth(1)).toHaveValue('');
    await expect(felder.nth(2)).toHaveValue('');
  });

  test('meldet, wie viel übernommen wurde', async ({ page }) => {
    await page.locator('.log-add-btn--wide').click();
    await expect(page.locator('.toast, [class*="toast"]').first())
      .toContainText(/Protokoll/, { timeout: 5_000 });
  });
});
