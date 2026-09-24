// @ts-check
// Statuseffekte im Kampf: Stapeln, Abschalten und befristete Dauer.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.app-header-button--combat').click();
  await expect(page.locator('.combat-active')).toBeVisible();
});

// Erster Teilnehmer (Alrik), Effekt "Vergiftet".
const vergiftet = (page) => page.locator('.combat-participant').first().locator('.combat-status-btn').first();

test('stapelt bis drei und schaltet beim vierten Klick ab', async ({ page }) => {
  // Vorher blieb der Stapel bei 2 hängen und liess sich nie abschalten.
  const knopf = vergiftet(page);
  await knopf.click();
  await expect(knopf).toHaveClass(/is-active/);
  await knopf.click();
  await expect(knopf.locator('.combat-status-stack')).toHaveText('2');
  await knopf.click();
  await expect(knopf.locator('.combat-status-stack')).toHaveText('3');
  await knopf.click();
  await expect(knopf).not.toHaveClass(/is-active/);
});

test('lässt einen befristeten Effekt beim Rundenwechsel ablaufen', async ({ page }) => {
  await page.locator('.combat-dauer-wahl select').selectOption('1');
  const knopf = vergiftet(page);
  await knopf.click();
  await expect(knopf.locator('.combat-status-dauer')).toHaveText('1');

  // Zwei Teilnehmer: zweimal weiter ist die nächste Runde.
  const weiter = page.locator('.combat-active-footer .combat-btn--primary');
  await weiter.click();
  await expect(knopf).toHaveClass(/is-active/);
  await weiter.click();
  await expect(knopf).not.toHaveClass(/is-active/);
  await expect(page.locator('.combat-log-entries')).toContainText('Alrik Sonnenschild: Vergiftet endet');
});
