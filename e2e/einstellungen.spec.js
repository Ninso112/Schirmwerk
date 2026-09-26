// @ts-check
// Gespeicherte Darstellung und Hotkeys gelten sofort, nicht erst nach
// dem Öffnen des Dialogs oder einem Neustart.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

/** Stub, dessen settings:get das zuletzt Gespeicherte liefert. */
async function starte(page, ui) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((start) => {
    let gespeichert = { api: {}, ui: { theme: 'dark', palette: 'standard', ...start } };
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      if (kanal === 'settings:get') return Promise.resolve(gespeichert);
      if (kanal === 'settings:set') {
        gespeichert = { ...gespeichert, ...arg, ui: { ...gespeichert.ui, ...arg.ui } };
        return Promise.resolve(gespeichert);
      }
      return echt(kanal, arg);
    };
  }, ui);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
}

const schriftgroesse = (page) => page.evaluate(
  () => document.documentElement.style.getPropertyValue('--font-size-base'),
);

test('wendet die gespeicherte Schriftgrösse beim Start an', async ({ page }) => {
  await starte(page, { fontSize: 17 });
  await expect.poll(() => schriftgroesse(page)).toBe('17px');
});

test('übernimmt geänderte Hotkeys ohne Neustart', async ({ page }) => {
  await starte(page, { fontSize: 13, hotkeys: { search: 'KeyF' } });
  // Wie nach dem Speichern im Dialog: neuer Wert, dann Dialog zu.
  await page.evaluate(() => window.electron.ipc.invoke('settings:set', { ui: { hotkeys: { search: 'KeyJ' } } }));
  await page.evaluate(() => window.__schirmwerkEmit('app:openSettings'));
  await expect(page.locator('.settings-dialog, [role="dialog"]').first()).toBeVisible();
  await page.keyboard.press('Escape');
  // Die Einstellungen werden nach dem Schliessen asynchron neu gelesen:
  // so lange drücken, bis das neue Kürzel greift.
  const suche = page.locator('.search-modal, .search-overlay').first();
  // Das Kürzel schaltet um: nur drücken, solange die Suche noch zu ist —
  // ein Wiederholen unter Last schloss sie sonst gleich wieder.
  await expect(async () => {
    if (!(await suche.isVisible())) await page.keyboard.press('Control+j');
    await expect(suche).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 10_000 });
});
