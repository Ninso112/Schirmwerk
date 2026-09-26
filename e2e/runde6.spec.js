// @ts-check
// Charaktererschaffung nach Regelwerk, Geistesblitze, schwere Verwundung,
// Spieler-Initiative, Szenen-Erinnerung, Übernahme und Aufräumen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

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

test('erstellt einen Charakter nach Regelwerk', async ({ page }) => {
  await starte(page, { 'characters:create': 42 });
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await page.getByRole('button', { name: 'Nach Regelwerk erstellen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Charakter nach Regelwerk erstellen' });
  await dialog.getByLabel('Name', { exact: true }).fill('Howky');
  await dialog.getByLabel('Fähigkeit in Handeln').fill('Klettern');
  await dialog.getByLabel('Punkte für Klettern').fill('45');
  await dialog.getByLabel('Fähigkeit in Wissen').fill('Recherche');
  await dialog.getByLabel('Punkte für Recherche').fill('355');
  await expect(dialog).toContainText('Ausgegeben: 400 von 400 Punkten — übrig: 0');
  // Recherche 355 + Begabungswert 36 läge über 100.
  await expect(dialog).toContainText('Recherche läge über 100');
  await dialog.getByLabel('Punkte für Recherche').fill('55');
  await dialog.getByRole('button', { name: 'Charakter anlegen' }).click();
  const [angelegt] = await aufrufe(page, 'characters:create');
  expect(angelegt).toMatchObject({
    name: 'Howky', hp_current: 100, hp_max: 100,
    begabungen: { Handeln: 5, Wissen: 6, Soziales: 0 },
    skills: { Handeln: { Klettern: 50 }, Wissen: { Recherche: 61 } },
  });
});

test('setzt in der Gruppenprobe einen Geistesblitz ein', async ({ page }) => {
  await starte(page, {
    'characters:getAll': [{ id: 1, name: 'Ada', is_player_character: 1, skills: { Handeln: { Klettern: 20 } },
      begabungen: { Handeln: 25 }, geistesblitz_verbraucht: {} }],
  }, () => { Math.random = () => 0.345; }); // W100 → 35: Misserfolg, nicht kritisch
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  await page.locator('.dice-gruppe-card input').fill('Klettern');
  await page.locator('.dice-gruppe-card .dice-button--formula').click();
  await page.locator('.dice-gruppe-card button', { hasText: 'Geistesblitz (3)' }).click();
  expect(await aufrufe(page, 'characters:update')).toEqual([{ id: 1, data: { geistesblitz_verbraucht: { Handeln: 1 } } }]);
  await expect(page.locator('.dice-gruppe-tabelle')).toContainText('(Geistesblitz)');
});

test('Kampf: mehr als 60 LP auf einmal macht bewusstlos', async ({ page }) => {
  await starte(page, {
    'combat:load': { phase: 'combat', round: 1, currentTurnIndex: 0, combatLog: [], participants: [
      { id: 1, isPlayer: true, name: 'Ada', hp_current: 100, hp_max: 100, statusEffects: [] },
    ] },
  });
  await page.locator('.app-header-button--combat').click();
  const feld = page.getByLabel('LP-Änderung für Ada');
  await feld.fill('-61');
  await feld.press('Enter');
  await expect(page.locator('.combat-participant')).toContainText('39/100 LP');
  await expect(page.locator('.combat-log-entries')).toContainText('bewusstlos');
  await expect(page.locator('.combat-status-btn.is-active')).toHaveCount(1);
});

test('Initiative: Spieler eintippen, nur Gegner würfeln', async ({ page }) => {
  await starte(page, { 'combat:load': null });
  await page.locator('.app-header-button--combat').click();
  await page.locator('.combat-selector-item', { hasText: 'Alrik Sonnenschild' }).click();
  await page.locator('.combat-selector-item', { hasText: 'Bela Wagemut' }).click();
  await page.locator('.combat-selector-item', { hasText: 'Bela Krämer' }).click();
  const alrik = page.getByLabel('Initiative von Alrik Sonnenschild');
  await alrik.fill('7');
  await alrik.press('Enter');
  await expect(page.getByLabel('Initiative von Bela Wagemut')).toBeFocused();
  await page.keyboard.type('4');
  await page.getByRole('button', { name: 'Nur Gegner würfeln' }).click();
  await expect(alrik).toHaveValue('7');
  await expect(page.getByLabel('Initiative von Bela Wagemut')).toHaveValue('4');
  await expect(page.getByLabel('Initiative von Bela Krämer')).not.toHaveValue('0');
});

test('zeigt die Erinnerung, wenn eine Szene aktiv wird', async ({ page }) => {
  await starte(page, {
    'story:getAll': [{ id: 9, title: 'Die Lagerhalle', act: 1, chapter: 1, status: 'Geplant', sort_order: 0, reminder: 'Musik wechseln!' }],
  });
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-scene-item', { hasText: 'Die Lagerhalle' }).click();
  await page.locator('.story-select').first().selectOption('Aktiv');
  await expect(page.locator('.confirm-dialog')).toContainText('Musik wechseln!');
});

test('übernimmt Inhalte aus einer anderen Kampagne und räumt auf', async ({ page }) => {
  await starte(page, {
    'campaign:stats': { groesse: 5242880, bilder: 3, bilderBytes: 4194304, verwaist: 1, verwaistBytes: 1048576 },
    'campaign:cleanup': { entfernt: 1, frei: 1048576 },
    'campaign:listFrom': [{ id: 4, titel: 'Wetter' }, { id: 5, titel: 'Gerüchte' }],
    'campaign:copyFrom': 1,
  });
  await page.locator('.app-header-button', { hasText: 'Ravenna' }).click();
  await expect(page.locator('.campaign-dialog')).toContainText('1 ersetzte Bilder (1.0 MB)');
  await page.getByLabel('Gerüchte').check();
  await page.getByRole('button', { name: '1 übernehmen' }).click();
  expect(await aufrufe(page, 'campaign:copyFrom')).toEqual([{ quelle: 'default', typ: 'random_tables', ids: [5] }]);
  await page.getByRole('button', { name: 'Aufräumen' }).click();
  await expect(page.locator('.settings-status')).toContainText('1 Bilder entfernt, 1.0 MB frei geworden.');
});
