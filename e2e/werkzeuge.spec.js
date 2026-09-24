// @ts-check
// Chat-Links, getrennte KI-Verläufe, Gruppenprobe, Regelwerk-Suche,
// Chronik, Pinnwand und Befehlspalette.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

/** Stub plus Mitschnitt der invoke-Argumente und eigene Antworten je Kanal. */
async function starte(page, antworten = {}) {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((a) => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      window.__aufrufe.push([kanal, arg]);
      return kanal in a ? Promise.resolve(a[kanal]) : echt(kanal, arg);
    };
  }, antworten);
  await page.goto('/');
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
}

const aufrufe = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, a]) => a), kanal);

test('verlinkt erwähnte Einträge im Chat und springt per Klick hin', async ({ page }) => {
  await starte(page, {
    'chat:history': [{ id: 1, role: 'assistant', content: 'Bela Krämer wartet in Ravenna auf euch.', created_at: '2026-09-24 20:00:00' }],
  });
  const nachricht = page.locator('.chat-markdown').last();
  await expect(nachricht.locator('a.md-eintrag-link')).toHaveCount(2);
  await nachricht.locator('a.md-eintrag-link', { hasText: 'Ravenna' }).click();
  await expect(page.locator('.map-loc-editor input.map-input').first()).toHaveValue('Ravenna');
});

test('hält Spielabend und Vorbereitung als getrennte KI-Verläufe', async ({ page }) => {
  await starte(page);
  await page.locator('.chat-thread-btn', { hasText: 'Vorbereitung' }).click();
  await expect.poll(() => aufrufe(page, 'chat:history')).toContain('vorbereitung');
  await page.locator('.chat-input, textarea').last().fill('Plane den Überfall');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await aufrufe(page, 'chat:sendMessage')).at(-1)?.thread).toBe('vorbereitung');
});

test('würfelt eine Gruppenprobe für alle mit dem Skill', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  const karte = page.locator('.dice-gruppe-card');
  await karte.getByLabel('Skill der Gruppenprobe').fill('recherche');
  await karte.locator('.dice-button', { hasText: 'Alle würfeln' }).click();
  await expect(karte.locator('tr')).toHaveCount(2);
  await expect(karte.locator('tr', { hasText: 'Bela Wagemut' })).toContainText('hat den Skill nicht');
  const log = await aufrufe(page, 'diceLog:append');
  expect(log).toEqual([expect.objectContaining({ character_name: 'Alrik Sonnenschild', skill_value: 75 })]);
});

test('zeigt Treffer aus dem Regelwerk in der Suche', async ({ page }) => {
  await starte(page, { 'rules:search': { verfuegbar: true, treffer: [{ ausschnitt: 'Im Fernkampf zählt Deckung.', position: 3 }] } });
  await page.keyboard.press('Control+f');
  await page.locator('.search-modal-input').fill('Fernkampf');
  await expect(page.locator('.search-modal-regel')).toContainText('Im Fernkampf zählt Deckung.');
  await expect(page.locator('.search-modal-regel mark')).toHaveText('Fernkampf');
});

test('hält ein Ereignis in der Chronik fest', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-subtab', { hasText: 'Chronik' }).click();
  await page.getByLabel('Neues Ereignis').fill('Der Hafenmeister flieht.');
  await page.locator('.log-btn', { hasText: 'Festhalten' }).click();
  expect(await aufrufe(page, 'chronicle:create')).toEqual([{ text: 'Der Hafenmeister flieht.', world_minutes: null }]);
});

test('heftet einen Ort an die Pinnwand und öffnet ihn von dort', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Karte' }).click();
  await page.locator('.map-subtab', { hasText: 'Orte' }).click();
  await page.locator('.map-loc-item', { hasText: 'Ravenna' }).click();
  await page.locator('.map-btn', { hasText: 'Anheften' }).click();

  await expect(page.locator('.app-header-button', { hasText: 'Pinnwand (1)' })).toBeVisible();
  const karte = page.locator('.pinnwand-karte');
  await expect(karte).toContainText('Freie Hafenstadt');
  await page.locator('.tabbar-tab', { hasText: 'Dashboard' }).click();
  await karte.locator('.pinnwand-name').click();
  await expect(page.locator('.map-loc-editor input.map-input').first()).toHaveValue('Ravenna');
});

test('Befehlspalette: Tab wechseln und Formel würfeln', async ({ page }) => {
  await starte(page);
  await page.keyboard.press('Control+p');
  const eingabe = page.locator('.palette .search-modal-input');
  await eingabe.fill('gehe karte');
  await page.keyboard.press('Enter');
  await expect(page.locator('.tabbar-tab', { hasText: 'Karte' })).toHaveClass(/is-active/);

  await page.keyboard.press('Control+p');
  await eingabe.fill('3W6+2');
  await expect(page.locator('.palette .search-modal-result').first()).toHaveText('Würfeln: 3W6+2');
  await page.keyboard.press('Enter');
  await expect(page.locator('.toast-container')).toContainText(/3W6\+2 = \d+/);
});
