// @ts-check
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

// Ohne die Context Bridge blendet der Renderer einen Hinweis ein und
// ersetzt dabei #root — die Tests wuerden dann nur diese Meldung pruefen.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
});

test.describe('Grundgerüst', () => {
  test('Kopfzeile und Tab-Leiste sind da', async ({ page }) => {
    await expect(page.locator('.app-header-title')).toHaveText('Schirmwerk');
    await expect(page.locator('.tabbar')).toBeVisible();
  });

  test('Chat-Panel ist sichtbar', async ({ page }) => {
    await expect(page.locator('.chat-panel')).toBeVisible();
  });

  test('kein Browser-Modus-Hinweis', async ({ page }) => {
    await expect(page.getByText('läuft im falschen Modus')).toHaveCount(0);
  });
});

test.describe('Navigation', () => {
  // Jeder Tab mit einem Element, das nur er rendert.
  const tabs = [
    ['Dashboard', '.dashboard-tab'],
    ['Story', '.story-tab'],
    ['Würfel', '.dice-grid'],
    ['Charaktere', '.char-grid'],
    ['Gegner', '.npc-layout'],
    ['Gegenstände', '.items-layout'],
    ['Karte', '.map-tab'],
    ['Log', '.log-tab'],
  ];

  for (const [name, marker] of tabs) {
    test(`Tab "${name}" rendert seinen Inhalt`, async ({ page }) => {
      await page.locator('.tabbar-tab', { hasText: name }).click();
      await expect(page.locator(marker).first()).toBeVisible({ timeout: 5_000 });
    });
  }
});

test.describe('Gegenstände', () => {
  test('zeigt den Katalog der Kampagne', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await expect(page.locator('.items-list-item')).toHaveCount(1);
    await expect(page.locator('.items-list-name')).toHaveText('Laterne des Hafenmeisters');
    await expect(page.locator('.items-rarity')).toHaveText('Selten');
  });

  test('öffnet einen Gegenstand zum Bearbeiten', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
    await page.locator('.items-list-item').first().click();
    await expect(page.locator('#item-name')).toHaveValue('Laterne des Hafenmeisters');
    await expect(page.locator('#item-effect')).toHaveValue('Brennt auch bei Regen.');
  });
});

test.describe('Kampagnen', () => {
  test('zeigt die tatsächlich geöffnete Kampagne', async ({ page }) => {
    await expect(page.locator('.app-header-button', { hasText: 'Ravenna' })).toBeVisible();
  });

  test('überlebt einen Kampagnenwechsel aus dem Hauptprozess', async ({ page }) => {
    // Der Listener bekam den Namen aus dem ersten Argument — dort steht
    // aber das Electron-Event. Das Objekt landete im State und React warf
    // beim Rendern, die ganze App fiel in die ErrorBoundary.
    await page.evaluate(() => window.__schirmwerkEmit('campaign:switched', 'Nachtwache'));

    await expect(page.locator('.app-header-button', { hasText: 'Nachtwache' })).toBeVisible();
    await expect(page.getByText('Schirmwerk konnte nicht starten')).toHaveCount(0);
  });
});

test.describe('Karte', () => {
  test('stellt das gemerkte Kartenbild wieder her', async ({ page }) => {
    // Der Pfad lag nur im State von MapTab — ein Tab-Wechsel baut die
    // Komponente ab und die hochgeladene Karte war weg.
    await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
    await expect(page.locator('.map-content')).toBeVisible();
    await expect(page.locator('.map-empty')).toHaveCount(0);
  });

  test('zeichnet sichtbare Marker in der Akzentfarbe', async ({ page }) => {
    // Beim Entfernen der Emoji blieb .map-marker ohne Inhalt zurück —
    // das Element hatte weder Hintergrund noch Rahmen und war unsichtbar.
    await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
    const punkt = page.locator('.map-marker-dot').first();
    await expect(punkt).toBeVisible();

    const stil = await punkt.evaluate((e) => {
      const cs = getComputedStyle(e);
      return { bg: cs.backgroundColor, w: e.getBoundingClientRect().width };
    });
    expect(stil.w).toBeGreaterThan(0);
    expect(stil.bg).not.toBe('rgba(0, 0, 0, 0)');
  });
});

test.describe('Dialoge', () => {
  test('Einstellungen lassen sich öffnen', async ({ page }) => {
    await page.locator('.app-header-button', { hasText: 'Einstellungen' }).click();
    await expect(page.locator('.settings-overlay')).toBeVisible({ timeout: 5_000 });
  });

  test('Volltextsuche öffnet per Strg+F', async ({ page }) => {
    await page.keyboard.press('Control+f');
    await expect(page.locator('.search-modal, .search-modal-overlay').first())
      .toBeVisible({ timeout: 5_000 });
  });
});

test.describe('Farbschemata', () => {
  test('Palettenwechsel färbt die Oberfläche um', async ({ page }) => {
    await page.locator('.app-header-button', { hasText: 'Einstellungen' }).click();
    await page.locator('.settings-tab').nth(2).click();

    const vorher = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim());

    await page.locator('.settings-palette', { hasText: 'Gruvbox' }).click();

    const nachher = await page.evaluate(() =>
      getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim());

    expect(nachher).not.toBe(vorher);
    expect(nachher).toBe('#282828');
  });

  test('jede Vorschau-Kachel zeigt ihre eigenen Farben', async ({ page }) => {
    await page.locator('.app-header-button', { hasText: 'Einstellungen' }).click();
    await page.locator('.settings-tab').nth(2).click();

    const akzente = await page.evaluate(() =>
      [...document.querySelectorAll('.settings-palette-swatch--accent')]
        .map((e) => getComputedStyle(e).backgroundColor));

    expect(akzente.length).toBeGreaterThan(5);
    expect(new Set(akzente).size).toBe(akzente.length);
  });
});
