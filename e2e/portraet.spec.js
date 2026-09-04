// @ts-check
// Portraetbilder in Charakterbogen, Gegnerbogen und Bestiarium.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});

test.describe('Porträt im Charakterbogen', () => {
  test.beforeEach(async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
    await page.locator('.char-card', { hasText: 'Alrik' }).click();
  });

  test('zeigt das hinterlegte Bild', async ({ page }) => {
    const bild = page.locator('.portrait-bild');
    await expect(bild).toBeVisible();
    await expect(bild).toHaveAttribute('src', /^data:image\/png;base64,/);
  });

  test('bietet Ersetzen und Entfernen an', async ({ page }) => {
    await expect(page.locator('.portrait-btn', { hasText: 'Bild ersetzen' })).toBeVisible();
    await expect(page.locator('.portrait-btn', { hasText: 'Entfernen' })).toBeVisible();
  });

  test('entfernt das Bild und zeigt danach den Platzhalter', async ({ page }) => {
    await page.locator('.portrait-btn', { hasText: 'Entfernen' }).click();
    await expect(page.locator('.portrait-platzhalter')).toBeVisible();
    await expect(page.locator('.portrait-bild')).toHaveCount(0);
    await expect(page.locator('.portrait-btn', { hasText: 'Bild wählen' })).toBeVisible();
  });
});

test.describe('Porträt ohne gespeicherten Eintrag', () => {
  test('weist auf das Speichern hin, statt einen toten Knopf zu zeigen', async ({ page }) => {
    // Ein Bild braucht eine ID, an der es haengen kann.
    await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
    await page.locator('.char-btn--new').click();
    await expect(page.locator('.portrait--leer')).toBeVisible();
    await expect(page.locator('.portrait-btn')).toHaveCount(0);
  });
});

test.describe('Porträt im Gegnerbogen', () => {
  test('ist vorhanden und noch leer', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
    await page.locator('.npc-list-item').first().click();
    await expect(page.locator('.portrait-platzhalter')).toBeVisible();
    await expect(page.locator('.portrait-btn', { hasText: 'Bild wählen' })).toBeVisible();
  });
});

test.describe('Porträt im Bestiarium', () => {
  test('erscheint neben den Grunddaten der Vorlage', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
    await page.locator('.npc-btn--bestiary').click();
    await page.locator('.bestiary-item-main', { hasText: 'Ghul' }).click();
    await expect(page.locator('.bestiary-kopf .portrait')).toBeVisible();
    await expect(page.locator('#tpl-name')).toHaveValue('Ghul');
  });
});
