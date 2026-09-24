// @ts-check
// Fehlerwege: was passiert, wenn der Hauptprozess etwas ablehnt.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('meldet einen gescheiterten Speichervorgang, statt still nichts zu tun', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => (kanal === 'quests:create'
      // So kommt ein Fehler aus ipcMain.handle im Renderer an.
      ? Promise.reject(new Error("Error invoking remote method 'quests:create': Error: NOT NULL constraint failed: quests.title"))
      : echt(kanal, arg));
  });
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await page.locator('.story-add-btn').first().click();
  await page.locator('.story-btn--primary').click();
  await expect(page.locator('.toast-container')).toContainText('NOT NULL constraint failed: quests.title');
  await expect(page.locator('.toast-container')).not.toContainText('Error invoking remote method');
});

test('der Recap aus dem Log-Tab erscheint im Chat', async ({ page }) => {
  // Vorher lief die Anfrage am Chatfenster vorbei: dort erschien nichts.
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-recap-btn').first().click();
  await expect(page.locator('.chat-plain').last()).toContainText('Was bisher geschah');
});

test('speichert eine Änderung auch beim sofortigen Tab-Wechsel', async ({ page }) => {
  // Der Auto-Save wartet 1,5 s. Vorher verwarf das Abbauen des Editors
  // den wartenden Speichervorgang — die letzten Eingaben waren weg.
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await page.locator('.story-tree .story-scene-item').first().click();
  await page.locator('.story-input').first().fill('Den Brief verbrennen');
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();

  await expect.poll(() => page.evaluate(() => window.__schirmwerkSchreibvorgaenge
    .filter(([k]) => k === 'quests:update').map(([, a]) => a.data.title)))
    .toEqual(['Den Brief verbrennen']);
});

test('speichert eine Änderung auch beim Wechsel des Unterreiters', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await page.locator('.story-tree .story-scene-item').first().click();
  await page.locator('.story-input').first().fill('Den Fährmann bestechen');
  await page.locator('.story-subtab', { hasText: 'Fraktionen' }).click();

  await expect.poll(() => page.evaluate(() => window.__schirmwerkSchreibvorgaenge
    .filter(([k]) => k === 'quests:update').map(([, a]) => a.data.title)))
    .toEqual(['Den Fährmann bestechen']);
});

test('Charakter- und NSC-Bogen verlieren beim Tab-Wechsel nichts', async ({ page }) => {
  // Beide Bögen hatten keinen Auto-Save: ein kurzer Blick in einen
  // anderen Tab verwarf alles Ungespeicherte, ohne Warnung.
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => { window.__aufrufe.push([k, a]); return echt(k, a); };
  });
  await page.goto('/');
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await page.locator('.char-card', { hasText: 'Alrik' }).click();
  await page.locator('textarea.char-textarea').last().fill('Hat Angst vor Wasser.');
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();

  await page.getByText('Bela Krämer').first().click();
  await page.getByPlaceholder('Was treibt diesen NPC an?').fill('Rache am Hafenmeister');
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();

  const aufrufe = (k) => page.evaluate((x) => window.__aufrufe.filter(([n]) => n === x).map(([, a]) => a), k);
  await expect.poll(async () => (await aufrufe('characters:update')).map((a) => [a.id, a.data.notes]))
    .toEqual([[1, 'Hat Angst vor Wasser.']]);
  await expect.poll(async () => (await aufrufe('npcs:update')).map((a) => [a.id, a.data.motivation]))
    .toEqual([[2, 'Rache am Hafenmeister']]);
});

test('schliesst die Werkzeug-Rückfrage, wenn die Anfrage abgebrochen wird', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.goto('/');
  await page.evaluate(() => window.__schirmwerkEmit('tool:confirmRequest', {
    requestId: 'c1', toolName: 'create_npc', toolArgs: { name: 'X' }, isWrite: true, humanDescription: 'NPC "X" erstellen',
  }));
  await expect(page.getByText('NPC "X" erstellen')).toBeVisible();
  await page.evaluate(() => window.__schirmwerkEmit('tool:confirmCancel', { requestId: 'c1' }));
  await expect(page.getByText('NPC "X" erstellen')).toHaveCount(0);
});
