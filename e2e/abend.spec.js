// @ts-check
// KI-Rücknahme, Verlauf, Spotlight, Beute, Fristen, Handouts, Steigerung.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

/** Stub plus Mitschnitt der invoke-Argumente und eigene Antworten je Kanal. */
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

test('nimmt alle Änderungen einer KI-Antwort auf einmal zurück', async ({ page }) => {
  await starte(page, {
    'chat:history': [{ id: 1, role: 'assistant', content: 'Ich habe zwei NSCs angelegt.', created_at: '2026-09-24 20:00:00', request_id: 'r1', aenderungen: 2 }],
    'changelog:undoRequest': { ok: true, anzahl: 2, fehler: [] },
  });
  const knopf = page.locator('.chat-undo-btn');
  await expect(knopf).toHaveText(/2 Änderung/);
  await knopf.click();
  await page.locator('.confirm-btn--allow').click();
  await expect(knopf).toHaveCount(0);
  expect(await aufrufe(page, 'changelog:undoRequest')).toEqual(['r1']);
});

test('zeigt den Verlauf eines NSC mit Feldänderungen', async ({ page }) => {
  await starte(page, {
    'changelog:forEntry': [{
      id: 5, action: 'update', timestamp: '2026-09-24 20:00:00', source: 'ki:r1',
      old_value: JSON.stringify({ disposition: 'Freundlich', updated_at: 'a' }),
      new_value: JSON.stringify({ disposition: 'Feindselig', updated_at: 'b' }),
    }],
  });
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
  await page.getByText('Bela Krämer').first().click();
  await page.locator('.npc-btn', { hasText: 'Verlauf' }).click();
  const dialog = page.locator('.verlauf-dialog');
  await expect(dialog.locator('.verlauf-feld')).toContainText('Haltung');
  await expect(dialog.locator('.verlauf-feld')).toContainText('Feindselig');
  await expect(dialog).toContainText('durch die KI');
  expect(await aufrufe(page, 'changelog:forEntry')).toEqual([{ table: 'npcs', id: 2 }]);
});

test('zählt das Spotlight und nennt, wer zu kurz kommt', async ({ page }) => {
  await starte(page);
  const zeile = page.locator('.spotlight-zeile', { hasText: 'Alrik' });
  await zeile.click();
  await zeile.click();
  await expect(zeile.locator('.spotlight-zahl')).toHaveText('2');
  await expect(page.locator('.spotlight-fazit')).toContainText('Bela Wagemut');
});

test('verteilt Beute nach dem Kampf und ergänzt den Katalog', async ({ page }) => {
  await starte(page);
  await page.locator('.app-header-button--combat').click();
  await page.locator('.combat-btn--danger').click();
  await expect(page.locator('.combat-beute')).toBeVisible();
  await page.getByLabel('Beutestück').fill('Goldring');
  await page.keyboard.press('Enter');
  await page.getByLabel('Wer bekommt Goldring?').selectOption({ label: 'Alrik Sonnenschild' });
  await page.locator('.combat-btn--primary', { hasText: 'Verteilen' }).click();

  await expect(page.locator('.combat-beute')).toHaveCount(0);
  const updates = await page.evaluate(() => window.__schirmwerkCharUpdates);
  expect(updates.at(-1)).toEqual({ id: 1, data: { inventory: ['Laterne des Hafenmeisters', 'Zwei Kupfermünzen', 'Goldring'] } });
  expect((await aufrufe(page, 'items:create')).map((i) => i.name)).toEqual(['Goldring']);
});

test('Beute überschreibt nichts, was während des Kampfes ins Inventar kam', async ({ page }) => {
  await starte(page);
  await page.locator('.app-header-button--combat').click();
  await page.locator('.combat-btn--danger').click();
  await expect(page.locator('.combat-beute')).toBeVisible();
  // Inzwischen hat die KI Alrik einen Schlüssel gegeben.
  await page.evaluate(() => {
    const [alrik, ...rest] = window.__schirmwerkDaten['characters:getAll'];
    window.__schirmwerkDaten['characters:getAll'] = [{ ...alrik, inventory: [...alrik.inventory, 'Rostiger Schlüssel'] }, ...rest];
  });
  await page.getByLabel('Beutestück').fill('Goldring');
  await page.keyboard.press('Enter');
  await page.getByLabel('Wer bekommt Goldring?').selectOption({ label: 'Alrik Sonnenschild' });
  await page.locator('.combat-btn--primary', { hasText: 'Verteilen' }).click();
  await expect(page.locator('.combat-beute')).toHaveCount(0);
  const updates = await page.evaluate(() => window.__schirmwerkCharUpdates);
  expect(updates.at(-1).data.inventory).toEqual(['Laterne des Hafenmeisters', 'Zwei Kupfermünzen', 'Rostiger Schlüssel', 'Goldring']);
});

test('meldet eine verstrichene Frist und hält sie in der Chronik fest', async ({ page }) => {
  await starte(page, {
    'quests:getAll': [{ id: 7, title: 'Das Ritual verhindern', status: 'Aktiv', priority: 'Kritisch', deadline_minutes: 600 }],
  }, () => { window.__schirmwerkMeta.worldCalendar = JSON.stringify({ enabled: true, minuten: 480, wetter: '' }); });
  await expect(page.locator('.dashboard-kal-frist')).toContainText('Das Ritual verhindern');
  await page.locator('.dashboard-kal-btn', { hasText: '+4 Std' }).click();
  await expect(page.locator('.confirm-dialog')).toContainText('Das Ritual verhindern');
  await page.locator('.confirm-btn--allow').click();
  await expect.poll(() => aufrufe(page, 'chronicle:create'))
    .toEqual([{ text: 'Frist verstrichen: Das Ritual verhindern', world_minutes: 600 }]);
});

test('schickt ein vorbereitetes Handout mit einem Klick zu den Spielern', async ({ page }) => {
  await starte(page, { 'handouts:getAll': [{ id: 3, title: 'Brief des Grafen', text: 'Kommt allein.', image_path: '/tmp/siegel.png' }] });
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-subtab', { hasText: 'Handouts' }).click();
  await page.locator('.handouts-eintrag .log-btn', { hasText: 'An Spieler zeigen' }).click();
  const gezeigt = JSON.parse(await page.evaluate(() => window.__schirmwerkHandout));
  expect(gezeigt).toMatchObject({ title: 'Brief des Grafen', text: 'Kommt allein.', imagePath: '/tmp/siegel.png' });
});

test('steigert geprobte Skills nach Hausregel und deckelt bei 100', async ({ page }) => {
  await starte(page, {
    'diceLog:list': [
      { id: 1, character_name: 'Alrik Sonnenschild', skill_name: 'Recherche', outcome: 'Erfolg', timestamp: '2026-09-24 20:00:00', roll_result: 40 },
    ],
  });
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await page.locator('.char-btn', { hasText: 'Steigerung nach dem Abend' }).click();
  await page.getByLabel('Punkte für Recherche von Alrik Sonnenschild').fill('30');
  await page.locator('.confirm-btn--allow', { hasText: 'Übernehmen' }).click();
  await expect.poll(() => aufrufe(page, 'characters:update'))
    .toEqual([{ id: 1, data: { skills: { Wissen: { Recherche: 100 } } } }]);
});

test('Dashboard bleibt beim Nachladen stehen, halb getipptes Wetter bleibt', async ({ page }) => {
  await starte(page, {}, () => {
    window.__schirmwerkMeta.worldCalendar = JSON.stringify({ enabled: true, minuten: 480, wetter: '' });
    // Wie echtes IPC: die Antwort braucht einen Umlauf, sonst fasst React
    // "Lade…" und "fertig" zusammen und der Fehler zeigte sich nie.
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a) => (k === 'sessions:getAll'
      ? new Promise((r) => setTimeout(() => r(echt(k, a)), 150))
      : echt(k, a));
  });
  const wetter = page.getByPlaceholder('z.B. Nieselregen, kalter Wind');
  await wetter.fill('Nieselr');
  // Eine KI-Änderung: alle Tabs laden nach.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('schirmwerk:undo')));
  await page.waitForTimeout(300);
  await expect(page.locator('.dashboard-loading')).toHaveCount(0);
  await expect(wetter).toHaveValue('Nieselr');
});
