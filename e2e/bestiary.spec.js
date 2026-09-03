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
    // Nicht aus einer festen Liste im Code — eigene Werte sollen von
    // selbst auftauchen, unbelegte gar nicht erst erscheinen.
    await expect(leiste(page, 'Setting').locator('.bestiary-chip'))
      .toHaveText(['Alle', 'Endzeit', 'Fantasy']);
    await expect(leiste(page, 'Gattung').locator('.bestiary-chip'))
      .toHaveText(['Alle', 'Mensch', 'Ork', 'Untot']);
    await expect(leiste(page, 'Kampfrolle').locator('.bestiary-chip'))
      .toHaveText(['Alle', 'Anführer', 'Bestie', 'Handlanger', 'Nahkämpfer', 'Späher']);
    // Deutsche Kollation: Ö sortiert bei O, also vor Ruinen.
    await expect(leiste(page, 'Umgebung').locator('.bestiary-chip'))
      .toHaveText(['Alle', 'Ödland', 'Ruinen', 'Stadt', 'Wald']);
    await expect(leiste(page, 'Schlagworte').locator('.bestiary-chip'))
      .toHaveText(['Alle', 'brüllt', 'laut', 'leise', 'untot']);
  });

  test('filtert nach Kampfrolle', async ({ page }) => {
    // Das Merkmal für den Encounter-Bau: "ein Anführer und fünf Handlanger".
    await leiste(page, 'Kampfrolle').locator('.bestiary-chip', { hasText: 'Anführer' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Ork-Häuptling');
  });

  test('filtert nach Umgebung', async ({ page }) => {
    await leiste(page, 'Umgebung').locator('.bestiary-chip', { hasText: 'Wald' }).click();
    await expect(page.locator('.bestiary-item-name')).toHaveText(['Ork-Späher', 'Ork-Häuptling']);
  });

  test('filtert nach Auftreten', async ({ page }) => {
    await leiste(page, 'Auftreten').locator('.bestiary-chip', { hasText: 'Horde' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Ghul');
  });

  test('filtert nach Schlagwort', async ({ page }) => {
    await leiste(page, 'Schlagworte').locator('.bestiary-chip', { hasText: 'laut' }).click();
    await expect(page.locator('.bestiary-item-name')).toHaveText(['Plünderer', 'Ghul']);
  });

  test('lässt alle Merkmale zugleich greifen', async ({ page }) => {
    await leiste(page, 'Setting').locator('.bestiary-chip', { hasText: 'Fantasy' }).click();
    await leiste(page, 'Gattung').locator('.bestiary-chip', { hasText: 'Ork' }).click();
    await leiste(page, 'Kampfrolle').locator('.bestiary-chip', { hasText: 'Späher' }).click();
    await expect(page.locator('.bestiary-item')).toHaveCount(1);
    await expect(page.locator('.bestiary-item-name')).toHaveText('Ork-Späher');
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
    await expect(page.locator('#tpl-combat_role')).toHaveValue('Bestie');
    await expect(page.locator('#tpl-environment')).toHaveValue('Ruinen');
    await expect(page.locator('#tpl-occurrence')).toHaveValue('Horde');
    // Ablageform ",untot,laut," wird als lesbare Liste angezeigt.
    await expect(page.locator('#tpl-tags')).toHaveValue('untot, laut');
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

test.describe('Encounter-Baukasten', () => {
  test('legt die ausgewählte Gruppe auf einmal an', async ({ page }) => {
    const zeile = (name) => page.locator('.bestiary-item', { hasText: name });
    // 1x Anführer, 3x Handlanger — der Fall, für den es gebaut ist.
    await zeile('Ork-Häuptling').locator('.bestiary-count-stepper button').nth(1).click();
    for (let i = 0; i < 3; i++) {
      await zeile('Plünderer').locator('.bestiary-count-stepper button').nth(1).click();
    }
    await expect(page.locator('.bestiary-basket-text')).toContainText('4');

    await page.locator('.bestiary-basket .settings-button--primary').click();

    const angelegt = await page.evaluate(() => window.__schirmwerkAngelegt.map((n) => n.name));
    expect(angelegt).toEqual(['Ork-Häuptling', 'Plünderer 1', 'Plünderer 2', 'Plünderer 3']);
  });

  test('öffnet danach den Kampf-Tracker mit den neuen Gegnern', async ({ page }) => {
    await page.locator('.bestiary-item', { hasText: 'Ghul' })
      .locator('.bestiary-count-stepper button').nth(1).click();
    await page.locator('.bestiary-basket .settings-button--primary').click();
    await expect(page.locator('.combat-overlay')).toBeVisible({ timeout: 5_000 });
  });

  test('zeigt den Korb erst, wenn etwas ausgewählt ist', async ({ page }) => {
    await expect(page.locator('.bestiary-basket')).toHaveCount(0);
    await page.locator('.bestiary-item').first()
      .locator('.bestiary-count-stepper button').nth(1).click();
    await expect(page.locator('.bestiary-basket')).toBeVisible();
  });

  test('lässt sich wieder leeren', async ({ page }) => {
    await page.locator('.bestiary-item').first()
      .locator('.bestiary-count-stepper button').nth(1).click();
    await page.locator('.bestiary-basket .settings-button', { hasText: 'Leeren' }).click();
    await expect(page.locator('.bestiary-basket')).toHaveCount(0);
  });
});
