// @ts-check
// Gegenstands-Katalog und Charakter-Inventar sind zwei Listen. Sie
// bleiben es — verbunden werden sie ueber den Namen, damit ein
// ausgehaendigter Gegenstand nicht zweimal getippt werden muss.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});

test.describe('Aushändigen aus dem Katalog', () => {
  test.beforeEach(async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await page.locator('.items-list-item').first().click();
  });

  test('zeigt, wer den Gegenstand schon trägt', async ({ page }) => {
    await expect(page.locator('.items-carriers')).toContainText('Alrik Sonnenschild');
  });

  test('schreibt ihn ins Inventar der gewählten Figur', async ({ page }) => {
    await page.locator('#item-give').selectOption({ label: 'Bela Wagemut' });

    const updates = await page.evaluate(() => window.__schirmwerkCharUpdates);
    expect(updates).toHaveLength(1);
    expect(updates[0].id).toBe(9);
    expect(updates[0].data.inventory).toEqual(['Laterne des Hafenmeisters']);
  });

  test('lässt den Katalog dabei unangetastet', async ({ page }) => {
    // Der Katalog listet, was es im Abenteuer gibt — nicht, wer es
    // gerade in der Tasche hat.
    await page.locator('#item-give').selectOption({ label: 'Bela Wagemut' });
    await expect(page.locator('.items-list-item')).toHaveCount(1);
    await expect(page.locator('#item-quantity')).toHaveValue('1');
  });

  test('setzt die Auswahl danach zurück', async ({ page }) => {
    // Sie ist ein Knopf, kein Zustand: sonst sähe es aus, als "gehöre"
    // der Gegenstand jetzt dieser Figur.
    await page.locator('#item-give').selectOption({ label: 'Bela Wagemut' });
    await expect(page.locator('#item-give')).toHaveValue('');
  });
});

test.describe('Inventar im Charakterbogen', () => {
  test.beforeEach(async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
    await page.locator('.char-card', { hasText: 'Alrik' }).click();
  });

  test('markiert Einträge, die es im Katalog gibt', async ({ page }) => {
    const zeilen = page.locator('.char-inventory-row');
    await expect(zeilen.filter({ hasText: 'Laterne des Hafenmeisters' })
      .locator('.char-inventory-known')).toHaveCount(1);
  });

  test('lässt frei eingetippte Einträge unmarkiert', async ({ page }) => {
    // Ein Inventar darf Dinge enthalten, die nicht im Katalog stehen.
    await expect(page.locator('.char-inventory-row', { hasText: 'Zwei Kupfermünzen' })
      .locator('.char-inventory-known')).toHaveCount(0);
  });

  test('bietet den Katalog als Vorschlagsliste an', async ({ page }) => {
    const liste = page.locator('#char-katalog-liste option');
    await expect(liste).toHaveCount(1);
    await expect(liste.first()).toHaveAttribute('value', 'Laterne des Hafenmeisters');
    await expect(page.getByPlaceholder('Gegenstand hinzufügen...')).toHaveAttribute('list', 'char-katalog-liste');
  });
});
