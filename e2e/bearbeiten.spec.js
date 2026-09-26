// @ts-check
// Bearbeiten, Speichern, Abbrechen in den Listen-Editoren (Story, Log).
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
});

const schreibvorgaenge = (page, kanal) => page.evaluate(
  (k) => window.__schirmwerkSchreibvorgaenge.filter(([kanal]) => kanal === k).map(([, arg]) => arg),
  kanal,
);

test('speichert die Änderung an einer Session', async ({ page }) => {
  // SessionsView änderte nur eine lokale Kopie, gespeichert wurde der
  // unveränderte Stand aus LogTab — die Eingabe ging verloren.
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-session-item').first().click();
  await page.locator('.log-textarea').first().fill('Neu geschrieben.');
  await page.locator('.log-btn--primary').click();

  const updates = await schreibvorgaenge(page, 'sessions:update');
  expect(updates.at(-1)?.data.summary).toBe('Neu geschrieben.');
});

test('schliesst den Quest-Editor mit Abbrechen', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await page.locator('.story-tree .story-scene-item').first().click();
  await expect(page.locator('.story-editor')).toBeVisible();
  await page.locator('.story-btn', { hasText: 'Abbrechen' }).click();
  await expect(page.locator('.story-editor')).toHaveCount(0);
});

test('schreibt eine Quest beim Speichern nur einmal', async ({ page }) => {
  // Das Speichern aktualisierte die Liste, die Liste setzte den Editor neu,
  // und der Auto-Save schrieb 1,5 s später dasselbe ein zweites Mal.
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await page.locator('.story-tree .story-scene-item').first().click();
  await page.locator('.story-input').first().fill('Den Brief verbrennen');
  await page.locator('.story-btn--primary').click();
  await page.waitForTimeout(2500);
  expect(await schreibvorgaenge(page, 'quests:update')).toHaveLength(1);
});

test('zeigt im Reiter Vorbereitung keine Notizen-Ansicht', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-subtab', { hasText: 'Vorbereitung' }).click();
  await expect(page.locator('.log-folder-list')).toHaveCount(0);
});

test('speichert eine Sitzung aus dem Protokoll-Entwurf', async ({ page }) => {
  // Der Entwurf trug das Anzeigefeld ausProtokoll mit — als Spalte gibt es
  // das nicht, sessions:create scheiterte daran.
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-add-btn--wide').click();
  await page.locator('.log-btn--primary').click();
  const angelegt = await schreibvorgaenge(page, 'sessions:create');
  expect(angelegt).toHaveLength(1);
  expect(angelegt[0]).not.toHaveProperty('ausProtokoll');
});

test('speichert eine Notiz per Auto-Save genau einmal', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-subtab', { hasText: 'Notizen' }).click();
  await page.locator('.log-note-item').first().click();
  await page.locator('.log-input').first().fill('Neuer Titel');
  await page.waitForTimeout(2500);
  const updates = await schreibvorgaenge(page, 'notes:update');
  expect(updates).toHaveLength(1);
  expect(updates[0].data.title).toBe('Neuer Titel');
});

test('schliesst den Orts-Editor mit Abbrechen', async ({ page }) => {
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  await page.locator('.map-subtab').nth(1).click();
  await page.locator('.map-loc-item').first().click();
  await expect(page.locator('.map-loc-editor')).toBeVisible();
  await page.locator('.map-btn', { hasText: 'Abbrechen' }).click();
  await expect(page.locator('.map-loc-editor')).toHaveCount(0);
});

test('übersetzt den Editor-Kopf auf Englisch', async ({ page }) => {
  // Titel und Auto-Save-Hinweis standen fest auf Deutsch im Code.
  await page.evaluate(() => { localStorage.setItem('schirmwerk.locale', 'en'); });
  await page.reload();
  await page.locator('.tabbar-tab').nth(1).click();
  await page.locator('.story-subtab').nth(1).click();
  await page.locator('.story-tree .story-scene-item').first().click();
  await expect(page.locator('.story-section-title')).toHaveText('Edit quest');
  await expect(page.locator('.log-autosave-status')).toHaveText('Auto-Save active');
});

test('behält die Eingabe, wenn sofort ein anderer Eintrag gewählt wird', async ({ page }) => {
  // Der Auto-Save hielt nur einen wartenden Wert; der neu gewählte Eintrag
  // verdrängte ihn, die letzte Eingabe ging verloren.
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  const quests = page.locator('.story-tree .story-scene-item');
  await quests.first().click();
  await page.locator('.story-input').first().fill('Schnell getippt');
  await quests.nth(1).click();
  await expect.poll(async () => (await schreibvorgaenge(page, 'quests:update')).map((u) => u.data.title))
    .toContain('Schnell getippt');
});
