// @ts-check
// Grenzen am Tisch mit X-Karte, Ansehen bei Fraktionen, "Was bisher
// geschah" fürs Spielerfenster und der Namensgenerator.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

async function starte(page, antworten = {}, pfad = '/') {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((a) => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      window.__aufrufe.push([kanal, arg]);
      if (kanal === 'meta:get' && `meta:${arg}` in a) return Promise.resolve(a[`meta:${arg}`]);
      return kanal in a ? Promise.resolve(a[kanal]) : echt(kanal, arg);
    };
  }, antworten);
  await page.goto(pfad);
}
const aufrufe = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, a]) => a), kanal);

test('Lines & Veils speichern, X-Karte zeigen und aufheben', async ({ page }) => {
  await starte(page);
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  await page.getByPlaceholder('z.B. Gewalt gegen Kinder').fill('Spinnen');
  await page.getByPlaceholder('z.B. Folter').click();
  await expect.poll(async () => (await aufrufe(page, 'meta:set')).filter((a) => a.key === 'safety').map((a) => JSON.parse(a.value).lines))
    .toContain('Spinnen');

  await page.getByRole('button', { name: 'X-Karte zeigen' }).click();
  // Die Kopfzeile bietet das Aufheben an, auch ausserhalb des Dashboards.
  const aufheben = page.locator('.app-header-actions').getByRole('button', { name: 'X-Karte aufheben' });
  await expect(aufheben).toBeVisible();
  await aufheben.click();
  await expect(aufheben).toHaveCount(0);
  const [letzte] = (await aufrufe(page, 'meta:set')).filter((a) => a.key === 'safety').slice(-1);
  expect(JSON.parse(letzte.value)).toMatchObject({ lines: 'Spinnen', xKarte: false });
});

test('Spielerfenster zeigt die X-Karte', async ({ page }) => {
  await starte(page, { 'meta:safety': JSON.stringify({ xKarte: true }) }, '/#spieler');
  await expect(page.getByRole('alert')).toContainText('Kurze Pause');
});

test('Ansehen bei einer Fraktion senken warnt bei Feindschaft', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Fraktionen' }).click();
  await page.locator('.story-scene-item', { hasText: 'Krämergilde' }).click();
  const senken = page.getByRole('button', { name: 'Ansehen senken' });
  await senken.click();
  await senken.click();
  await expect(page.getByText('-2 · Feindlich')).toBeVisible();
  await expect(page.getByText('Krämergilde ist der Gruppe jetzt feindlich gesinnt.')).toBeVisible();
  await expect.poll(async () => (await aufrufe(page, 'factions:update')).map((a) => a.data.reputation)).toContain(-2);
});

test('Was bisher geschah geht mit show_to_players an die KI', async ({ page }) => {
  await starte(page);
  await page.getByRole('button', { name: 'Was bisher geschah — für die Spieler' }).click();
  await expect.poll(async () => JSON.stringify((await aufrufe(page, 'chat:sendMessage')).at(-1)?.messages ?? []))
    .toContain('show_to_players');
});

test('Namensgenerator würfelt sechs Namen', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  await page.getByLabel('Kultur').selectOption('zwergisch');
  await page.getByRole('button', { name: 'Namen würfeln' }).click();
  await expect(page.locator('.namen-liste button')).toHaveCount(6);
});
