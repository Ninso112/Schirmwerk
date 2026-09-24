// @ts-check
// Zufallstabellen, Schnell-NSC und Nebel des Krieges.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.describe('Hauptfenster', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installElectronStub);
    await page.goto('/');
    await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  });

  test('würfelt auf einer Zufallstabelle', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
    const karte = page.locator('.dice-tables-card');
    await karte.locator('.dice-button', { hasText: 'Würfeln' }).click();
    await expect(karte.locator('.dice-formula-total')).toHaveText(/^(Nieselregen|Seenebel)$/);
  });

  test('legt eine Zufallstabelle mit einer Zeile je Eintrag an', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
    const karte = page.locator('.dice-tables-card');
    await karte.locator('.dice-button', { hasText: 'Neue Tabelle' }).click();
    await karte.locator('input.dice-input').fill('Gerüchte');
    await karte.locator('textarea').fill('Der Wirt lügt\n\n  Im Hafen spukt es  ');
    await karte.locator('.dice-button', { hasText: 'Speichern' }).click();

    const angelegt = await page.evaluate(() => window.__schirmwerkSchreibvorgaenge
      .filter(([k]) => k === 'randomTables:create').map(([, arg]) => arg));
    expect(angelegt).toEqual([{ name: 'Gerüchte', entries: ['Der Wirt lügt', 'Im Hafen spukt es'] }]);
  });

  test('Schnell-NSC am Ort beauftragt die KI mit Ort und Verknüpfung', async ({ page }) => {
    await page.locator('.chat-panel-toggle').click(); // zuklappen: der Auftrag muss ihn wieder öffnen
    await expect(page.locator('.chat-panel')).toHaveClass(/is-collapsed/);

    await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
    await page.locator('.map-subtab', { hasText: 'Orte' }).click();
    await page.locator('.map-loc-item', { hasText: 'Ravenna' }).click();
    await page.locator('.map-btn', { hasText: 'Schnell-NSC' }).click();

    await expect(page.locator('.chat-panel')).not.toHaveClass(/is-collapsed/);
    const nachricht = page.locator('.chat-panel').getByText(/Erfinde spontan einen NSC/);
    await expect(nachricht).toContainText('Ravenna');
    await expect(nachricht).toContainText('link_npc_to_location');
  });

  test('schaltet den Nebel für die Karte ein und speichert ihn', async ({ page }) => {
    await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
    await page.locator('.map-tool-btn', { hasText: 'Nebel: aus' }).click();
    await expect(page.locator('.map-tool-btn', { hasText: 'Nebel: an' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Aufdecken', exact: true })).toBeVisible();

    const gespeichert = JSON.parse(await page.evaluate(() => window.__schirmwerkNebel));
    expect(gespeichert).toEqual({ enabled: true, ops: [] });
  });
});

test.describe('Spieleransicht mit Nebel', () => {
  test('verrät keinen Marker unter dem Nebel', async ({ page }) => {
    await page.addInitScript(installElectronStub);
    await page.addInitScript(() => {
      window.__schirmwerkNebel = JSON.stringify({ enabled: true, ops: [] });
    });
    await page.goto('/#spieler');
    await expect(page.locator('.player-map-fog')).toBeAttached();
    await expect(page.locator('.player-map-marker')).toHaveCount(0);
  });
});

test.describe('Beziehungsnetz', () => {
  test('zeigt die Verknüpfungen und springt per Klick zum Eintrag', async ({ page }) => {
    await page.addInitScript(installElectronStub);
    await page.goto('/');
    await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
    await page.locator('.story-subtab', { hasText: 'Beziehungen' }).click();

    // Bela (NSC), Ravenna (Ort), Krämergilde (Fraktion), Die Lagerhalle (Szene).
    await expect(page.locator('.netz-knoten')).toHaveCount(4);
    await expect(page.locator('.netz-kante')).toHaveCount(3);

    await page.locator('.netz-knoten', { hasText: 'Ravenna' }).click();
    await expect(page.locator('.map-loc-editor input.map-input').first()).toHaveValue('Ravenna');
  });
});

test.describe('Kompendium', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(installElectronStub);
    await page.goto('/');
    await page.locator('.app-header-button', { hasText: 'Ravenna' }).click();
  });

  const ladeMarkdown = async (page) => {
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.locator('.settings-button', { hasText: 'Als Markdown speichern' }).click(),
    ]);
    const datei = await download.path();
    const { readFileSync } = await import('node:fs');
    return { name: download.suggestedFilename(), text: readFileSync(datei, 'utf8') };
  };

  test('enthält für die Spielleitung auch die Geheimnisse', async ({ page }) => {
    const { name, text } = await ladeMarkdown(page);
    expect(name).toBe('Ravenna.md');
    expect(text).toContain('# Ravenna');
    expect(text).toContain('GEHEIM-ORT');
    expect(text).toContain('GEHEIM-SZENE');
  });

  test('lässt in der Spielerfassung alles hinter dem Schirm weg', async ({ page }) => {
    await page.getByLabel(/Spielerfassung/).check();
    const { name, text } = await ladeMarkdown(page);
    expect(name).toBe('Ravenna-spieler.md');
    expect(text).toContain('### Der Hafen bei Nacht');
    expect(text).not.toContain('GEHEIM');
    expect(text).not.toContain('Die Lagerhalle'); // geplante Szene
  });
});
