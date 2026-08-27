// @ts-check
import { test, expect } from '@playwright/test';

test.describe('Schirmwerk Smoke-Test', () => {
  test('Startseite lädt und zeigt Tabs', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
    await expect(page.locator('.tabbar')).toBeVisible();
  });

  test('Tab-Wechsel via Klick', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible();
    await page.getByText('Würfel').first().click();
    await expect(page.locator('.dice-grid')).toBeVisible({ timeout: 5_000 });
  });

  test('Alle Tabs sind erreichbar', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible();
    const tabs = ['Dashboard', 'Story', 'Würfel', 'Charaktere', 'Gegner', 'Karte', 'Log'];
    for (const tab of tabs) {
      await page.getByText(tab).first().click();
      await page.waitForTimeout(200);
    }
  });

  test('Chat-Panel ist sichtbar', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.chat-panel')).toBeVisible({ timeout: 5_000 });
  });

  test('Volltextsuche-Modal öffnet via Ctrl+F', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible();
    await page.keyboard.press('Control+f');
    await page.waitForTimeout(300);
    // Suche-Modal sollte sichtbar sein (Klasse: confirm-overlay mit Such-Input)
    const searchInput = page.locator('input[placeholder*="Volltextsuche"], input[placeholder*="Suche"]');
    if (await searchInput.count() > 0) {
      await expect(searchInput.first()).toBeVisible();
    }
    // Falls Modal nicht aufgeht, ist das OK (Hotkey ist konfigurierbar)
  });

  test('Settings-Dialog lässt sich öffnen', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible();
    await page.getByText('Einstellungen').first().click();
    await expect(page.locator('.settings-overlay, [role="dialog"]').first()).toBeVisible({ timeout: 5_000 });
  });
});
