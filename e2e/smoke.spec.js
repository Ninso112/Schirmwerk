// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Schirmwerk Smoke-Test', () => {
  test('Startseite lädt und zeigt Tabs', async ({ page }) => {
    await page.goto('/');
    // Header sollte erscheinen
    await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
    // Standard-Tabs sollten da sein
    await expect(page.locator('.tabbar')).toBeVisible();
  });

  test('Tab-Wechsel via Klick', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible();
    // Klicke auf "Würfel"-Tab
    await page.getByText('Würfel').first().click();
    // Würfel-Tab-Inhalt sollte sichtbar werden
    await expect(page.locator('.dice-grid')).toBeVisible({ timeout: 5_000 });
  });
});
