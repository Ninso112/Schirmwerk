// @ts-check
// Eine haengende Chat-Anfrage muss sich abbrechen lassen. Vorher wartete
// die App unbegrenzt und es half nur ein Neustart.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await expect(page.locator('.chat-panel')).toBeVisible({ timeout: 10_000 });
});

test.describe('Chat abbrechen', () => {
  test('zeigt erst beim Warten einen Abbrechen-Knopf', async ({ page }) => {
    await expect(page.locator('.chat-send-button--abort')).toHaveCount(0);
    await expect(page.locator('.chat-send-button')).toHaveText('Senden');

    await page.locator('#chat-input').fill('Beschreibe die Szene');
    await page.locator('.chat-send-button').click();

    await expect(page.locator('.chat-send-button--abort')).toBeVisible();
    await expect(page.locator('.chat-send-button--abort')).toHaveText('Abbrechen');
  });

  test('meldet den Abbruch an den Hauptprozess', async ({ page }) => {
    await page.locator('#chat-input').fill('Hallo');
    await page.locator('.chat-send-button').click();
    await page.locator('.chat-send-button--abort').click();

    const abbrueche = await page.evaluate(() => window.__schirmwerkAbbrueche);
    expect(abbrueche).toHaveLength(1);
    // Die requestId muss mitgehen, sonst weiss der Hauptprozess nicht,
    // welche der laufenden Anfragen gemeint ist.
    expect(typeof abbrueche[0]).toBe('string');
    expect(abbrueche[0].length).toBeGreaterThan(0);
  });

  test('behält den Text der Anfrage im Verlauf', async ({ page }) => {
    await page.locator('#chat-input').fill('Wer wartet im Hafen?');
    await page.locator('.chat-send-button').click();
    await page.locator('.chat-send-button--abort').click();

    await expect(page.locator('.chat-message.is-user').last())
      .toContainText('Wer wartet im Hafen?');
  });

  test('sperrt die Eingabe während des Wartens', async ({ page }) => {
    await page.locator('#chat-input').fill('Hallo');
    await page.locator('.chat-send-button').click();
    await expect(page.locator('#chat-input')).toBeDisabled();
  });
});
