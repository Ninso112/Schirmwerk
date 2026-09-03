// @ts-check
// Bestiarium: globale Gegner-Vorlagen mit zwei unabhaengigen Filtern.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
  await page.locator('.npc-btn--bestiary').click();
  await expect(page.locator('.bestiary-dialog')).toBeVisible({ timeout: 10_000 });
});

/** Filterleiste anhand ihrer Beschriftung ansteuern. */
function leiste(page, titel) {
  return page.locator('.bestiary-filter-group', { hasText: titel });
}

test.describe('Bestiarium', () => {
  test('zeigt zunächst alle Vorlagen', async ({ page }) => {
    await expect(page.locator('.bestiary-item')).toHaveCount(5);
  });

  test('baut die Filterleisten aus den vergebenen Werten', async ({ page }) => {
    // Nicht aus einer festen Liste im Code — eigene Settings und
    // Gattungen sollen von selbst auftauchen.
    const settings = leiste(page, 'Setting').locator('.bestiary-chip');
    await expect(settings).toHaveText(['Alle', 'Endzeit', 'Fantasy']);

    const gattungen = leiste(page, 'Gattung').locator('.bestiary-chip');
    await expect(gattungen).toHaveText(['Alle', 'Mensch', 'Ork', 'Untot']);
  });

  test('filtert nach Setting', async ({ page }) => {
    await leiste(page, 'Setting').locator('.bestiary-chip', { hasText: 'Endzeit' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(2);
    await expect(page.locator('.bestiary-item-name')).toHaveText(['Plünderer', 'Ghul']);
  });

  test('filtert nach Gattung', async ({ page }) => {
    await leiste(page, 'Gattung').locator('.bestiary-chip', { hasText: 'Mensch' }).click();
    await expect(page.locator('.bestiary-item-name')).toHaveText(['Stadtwache', 'Plünderer']);
  });

  test('lässt Setting und Gattung zugleich greifen', async ({ page }) => {
    // Der Kern der Sache: ein Mensch kommt in Fantasy wie in der Endzeit
    // vor, die Filter dürfen einander nicht ersetzen.
    await leiste(page, 'Setting').locator('.bestiary-chip', { hasText: 'Fantasy' }).click();
    await leiste(page, 'Gattung').locator('.bestiary-chip', { hasText: 'Mensch' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Stadtwache');
  });

  test('filtert zusätzlich nach Schwierigkeit', async ({ page }) => {
    await leiste(page, 'Schwierigkeit').locator('.bestiary-chip', { hasText: 'Schwer' }).click();
    // Erst auf die Anzahl warten: toHaveText mit einem einzelnen String
    // scheitert an einem mehrdeutigen Locator sofort, ohne auf das
    // Nachladen zu warten.
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Ork-Häuptling');
  });

  test('durchsucht Name und Beschreibung', async ({ page }) => {
    await page.locator('.bestiary-toolbar input[type="search"]').fill('Machete');
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Plünderer');
  });

  test('meldet, wenn keine Vorlage passt', async ({ page }) => {
    await leiste(page, 'Setting').locator('.bestiary-chip', { hasText: 'Endzeit' }).click();
    await leiste(page, 'Gattung').locator('.bestiary-chip', { hasText: 'Ork' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(0);
    await expect(page.locator('.bestiary-list')).toContainText('Keine Vorlage passt');
  });

  test('öffnet eine Vorlage zum Bearbeiten', async ({ page }) => {
    await page.locator('.bestiary-item-main', { hasText: 'Ghul' }).click();
    await expect(page.locator('#tpl-name')).toHaveValue('Ghul');
    await expect(page.locator('#tpl-setting')).toHaveValue('Endzeit');
    await expect(page.locator('#tpl-species')).toHaveValue('Untot');
    await expect(page.locator('#tpl-hp')).toHaveValue('22');
  });

  test('übernimmt die gesetzten Filter in eine neue Vorlage', async ({ page }) => {
    await leiste(page, 'Setting').locator('.bestiary-chip', { hasText: 'Endzeit' }).click();
    await leiste(page, 'Gattung').locator('.bestiary-chip', { hasText: 'Untot' }).click();
    await page.locator('.bestiary-toolbar .settings-button--primary').click();

    await expect(page.locator('#tpl-name')).toHaveValue('');
    await expect(page.locator('#tpl-setting')).toHaveValue('Endzeit');
    await expect(page.locator('#tpl-species')).toHaveValue('Untot');
  });
});
