// @ts-check
// Eingebettete Bilder, Hinweise, Gruppen/Sammelschaden/Aufschieben im Kampf,
// Begegnungstabellen und "Abend abschliessen".
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

async function starte(page, antworten = {}, vorher = null) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((a) => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      window.__aufrufe.push([kanal, arg]);
      return kanal in a ? Promise.resolve(a[kanal]) : echt(kanal, arg);
    };
  }, antworten);
  if (vorher) await page.addInitScript(vorher);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
}
const aufrufe = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, a]) => a), kanal);

test('legt eine Karte mit eingebettetem Bild an und zeigt es', async ({ page }) => {
  await starte(page, {
    'images:choose': { ok: true, ref: 'bild:7', name: 'Kanalisation Süd' },
    'images:get': PNG,
  }, () => { window.__schirmwerkKarten = [{ id: 1, name: 'Hafen', image_path: 'bild:7', fog: '' }]; });
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  await expect(page.locator('.map-image')).toHaveAttribute('src', PNG);

  await page.locator('.map-tool-btn', { hasText: 'Neue Karte' }).click();
  await expect(page.locator('.confirm-dialog input')).toHaveValue('Kanalisation Süd');
  await page.locator('.confirm-btn--allow').click();
  await expect.poll(() => aufrufe(page, 'maps:create')).toEqual([{ name: 'Kanalisation Süd', image_path: 'bild:7' }]);
});

test('enthüllt einen Hinweis direkt in der Liste', async ({ page }) => {
  await starte(page, { 'clues:getAll': [{ id: 3, title: 'Blutiger Handschuh', revealed: 0 }] });
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Hinweise' }).click();
  // click statt check: der Stub liefert nach dem Neuladen wieder verborgen.
  await page.getByLabel('Blutiger Handschuh enthüllt').click();
  await expect.poll(() => aufrufe(page, 'clues:update')).toEqual([{ id: 3, data: { revealed: 1 } }]);
});

test('Kampf: Schaden auf mehrere und Zug aufschieben', async ({ page }) => {
  await starte(page);
  await page.locator('.app-header-button--combat').click();
  const teilnehmer = page.locator('.combat-participant');
  await teilnehmer.nth(0).locator('.combat-auswahl').check();
  await teilnehmer.nth(1).locator('.combat-auswahl').check();
  await page.locator('.combat-sammel-wert').fill('2');
  await page.locator('.combat-sammel .combat-hp-btn--dmg').click();
  await expect(teilnehmer.nth(0)).toContainText('6/12 LP');
  await expect(teilnehmer.nth(1)).toContainText('1/20 LP');

  // Alrik ist dran und schiebt auf: Hafenschläger ist sofort am Zug.
  await page.locator('.combat-btn', { hasText: 'Zug aufschieben' }).click();
  await expect(teilnehmer.nth(0)).toContainText('Hafenschläger');
  await expect(teilnehmer.nth(0)).toHaveClass(/is-active/);
  await expect(page.locator('.combat-log-entries')).toContainText('Alrik Sonnenschild schiebt den Zug auf');
});

test('würfelt eine Begegnung am Ort und öffnet den Kampf', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  await page.locator('.map-subtab', { hasText: 'Orte' }).click();
  await page.locator('.map-loc-item', { hasText: 'Ravenna' }).click();
  await page.locator('.map-btn', { hasText: '+ Begegnung' }).click();
  await page.getByLabel('Vorlage aus dem Bestiarium').selectOption({ label: 'Stadtwache' });
  await page.getByLabel('Anzahl').fill('2');
  await page.locator('.map-btn', { hasText: 'Begegnung würfeln' }).click();

  const angelegt = await page.evaluate(() => window.__schirmwerkAngelegt.map((n) => n.name));
  expect(angelegt).toEqual(['Stadtwache 1', 'Stadtwache 2']);
  await expect(page.locator('.combat-dialog')).toBeVisible();
});

test('Abend abschliessen: Protokoll mit Chronik und Sicherung', async ({ page }) => {
  await starte(page, {
    'chronicle:getAll': [{ id: 1, text: 'Der Hafenmeister flieht.', created_at: '2026-09-24 20:00:00' }],
    'backups:create': { ok: true, path: '/tmp/sicherung.db' },
  });
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-abend-btn').click();
  const dialog = page.locator('.abend-dialog');
  await expect(dialog.getByLabel('Zusammenfassung')).toHaveValue(/Der Hafenmeister flieht\./);
  await dialog.locator('.confirm-btn--allow', { hasText: 'Als Sitzung 4 speichern' }).click();
  await dialog.locator('.confirm-btn', { hasText: 'Jetzt sichern' }).click();
  await expect.poll(async () => (await aufrufe(page, 'sessions:create')).map((s) => s.session_number)).toEqual([4]);
  await expect.poll(() => aufrufe(page, 'backups:create')).toEqual(['Ravenna']);
});
