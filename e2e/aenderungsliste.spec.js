// @ts-check
// Änderungsprotokoll: KI-Abzeichen und schon zurückgenommene KI-Änderungen.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

test('zeigt KI-Änderungen mit Abzeichen und zurückgenommene als erledigt', async ({ page }) => {
  await page.addInitScript(installElectronStub);
  await page.addInitScript(() => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => (k === 'changelog:getAll'
      ? Promise.resolve([
        { id: 3, entity_type: 'handout', entity_id: 1, action: 'create', source: 'manual', timestamp: '2026-09-26 10:02:00' },
        { id: 2, entity_type: 'npc', entity_id: 7, action: 'create', source: 'ki:r1:zurueck', timestamp: '2026-09-26 10:01:00' },
        { id: 1, entity_type: 'npc', entity_id: 8, action: 'create', source: 'ki:r2', timestamp: '2026-09-26 10:00:00' },
      ])
      : echt(k, a));
  });
  await page.goto('/');
  await page.getByTitle('Änderungsprotokoll anzeigen').click();
  const zeilen = page.locator('.changelog-entry');
  await expect(zeilen).toHaveCount(3);
  await expect(zeilen.nth(0)).toContainText('Handout');
  await expect(zeilen.nth(0).locator('.changelog-badge--ai')).toHaveCount(0);
  await expect(zeilen.nth(1).locator('.changelog-badge--ai')).toHaveCount(1);
  await expect(zeilen.nth(1).locator('.changelog-undo-btn')).toBeDisabled();
  await expect(zeilen.nth(2).locator('.changelog-badge--ai')).toHaveCount(1);
  await expect(zeilen.nth(2).locator('.changelog-undo-btn')).toBeEnabled();
});
