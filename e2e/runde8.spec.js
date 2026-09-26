// @ts-check
// Schnellnotiz, Szenen-Stimmung, Abenteuer-Import, Konsistenzprüfung,
// persönliche Ziele und "Sitzung vorbereiten".
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

async function starte(page, antworten = {}, pfad = '/') {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((a) => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, arg) => {
      window.__aufrufe.push([kanal, arg]);
      return kanal in a ? Promise.resolve(a[kanal]) : echt(kanal, arg);
    };
  }, antworten);
  await page.goto(pfad);
}
const aufrufe = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, a]) => a), kanal);
const letzterPrompt = async (page) => {
  const liste = await aufrufe(page, 'chat:sendMessage');
  return { thread: liste.at(-1)?.thread, text: liste.at(-1)?.messages?.at(-1)?.content ?? '' };
};

test('Strg+N legt eine Schnellnotiz mit Uhrzeit an', async ({ page }) => {
  await starte(page);
  await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
  await page.keyboard.press('Control+n');
  await page.locator('.confirm-dialog input').fill('Bela hat den Ring eingesteckt');
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await aufrufe(page, 'notes:create')).at(-1)).toMatchObject({
    folder: 'Schnellnotizen', title: 'Bela hat den Ring eingesteckt',
  });
  const [notiz] = await aufrufe(page, 'notes:create');
  expect(notiz.content).toMatch(/^\d{1,2}:\d{2}( [AP]M)? — Bela hat den Ring eingesteckt$/);
});

test('Stimmung der Szene färbt das Spielerfenster', async ({ page }) => {
  await starte(page, { 'story:getAll': [{ id: 5, title: 'Gruft', status: 'Aktiv', mood: 'gruft', linked_npc_ids: [] }] }, '/#spieler');
  await expect(page.locator('.player-root')).toHaveClass(/player-mood--gruft/);
});

test('Stimmung lässt sich im Szenen-Editor wählen', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Story' }).click();
  await page.locator('.story-scene-item', { hasText: 'Der Hafen bei Nacht' }).click();
  await page.getByLabel('Stimmung im Spielerfenster').selectOption('nebel');
  await page.locator('.story-subtab', { hasText: 'Quests' }).click();
  await expect.poll(async () => (await aufrufe(page, 'story:update')).map((a) => a.data.mood)).toContain('nebel');
});

test('Abenteuer-Import schickt Teile in den Vorbereitungs-Verlauf', async ({ page }) => {
  await starte(page, { 'adventure:open': { name: 'Die Krypta.pdf', text: 'Szene 1: Die Gruft.\n\nNSC: Der Totengräber.' } });
  await page.locator('.app-header-actions').getByRole('button', { name: 'Ravenna' }).click();
  await page.getByRole('button', { name: 'Datei wählen…' }).click();
  await expect(page.getByLabel('Name des Abenteuers')).toHaveValue('Die Krypta');
  await page.getByRole('button', { name: 'Teil 1 von 1 an die KI' }).click();
  await expect.poll(() => letzterPrompt(page)).toMatchObject({ thread: 'vorbereitung' });
  const { text } = await letzterPrompt(page);
  expect(text).toContain('Die Krypta');
  expect(text).toContain('create_clue');
  expect(text).toContain('Der Totengräber');
});

test('Abenteuer aus dem HTBAH-Wiki auswählen und mit Quelle an die KI schicken', async ({ page }) => {
  await starte(page, {
    'wiki:adventures': [{ titel: 'Das Konzert', art: 'offiziell' }, { titel: 'Nordlichter', art: 'bestaetigt' }],
    'wiki:adventure': { titel: 'Nordlichter', text: 'Knecht Ruprecht ruft die Elfen.', quelle: 'https://howtobeahero.de/index.php?title=Nordlichter', lizenz: 'CC BY-NC-SA 4.0' },
  });
  await page.locator('.app-header-actions').getByRole('button', { name: 'Ravenna' }).click();
  await page.getByRole('button', { name: 'Aus dem HTBAH-Wiki…' }).click();
  await page.getByLabel('Fertiges Abenteuer aus dem HTBAH-Wiki wählen').selectOption('Nordlichter');
  await expect(page.getByLabel('Name des Abenteuers')).toHaveValue('Nordlichter');
  await expect(page.getByRole('link', { name: 'https://howtobeahero.de/index.php?title=Nordlichter' })).toBeVisible();
  expect(await aufrufe(page, 'wiki:adventure')).toEqual(['Nordlichter']);

  await page.getByRole('button', { name: 'Teil 1 von 1 an die KI' }).click();
  await expect.poll(() => letzterPrompt(page)).toMatchObject({ thread: 'vorbereitung' });
  const { text } = await letzterPrompt(page);
  expect(text).toContain('Knecht Ruprecht');
  expect(text).toContain('CC BY-NC-SA 4.0');
});

test('Bilder eines Wiki-Abenteuers als Porträt und Karte übernehmen', async ({ page }) => {
  const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
  await starte(page, {
    'wiki:adventures': [{ titel: 'Wo ist Waldemar?', art: 'offiziell' }],
    'wiki:adventure': {
      titel: 'Wo ist Waldemar?', text: 'Oink.', quelle: 'https://howtobeahero.de/index.php?title=Wo_ist_Waldemar%3F', lizenz: 'CC BY-NC-SA 4.0',
      bilder: [
        { name: 'Bela Krämer.png', breite: 600, hoehe: 600, seite: 'https://howtobeahero.de/index.php?title=Datei%3ABela' },
        { name: 'Lobberich Karte.png', breite: 1754, hoehe: 1240, seite: 'https://howtobeahero.de/index.php?title=Datei%3AKarte' },
      ],
    },
    'wiki:imagePreview': PNG,
    'wiki:imageImport': { ok: true },
  });
  await page.locator('.app-header-actions').getByRole('button', { name: 'Ravenna' }).click();
  await page.getByRole('button', { name: 'Aus dem HTBAH-Wiki…' }).click();
  await page.getByLabel('Fertiges Abenteuer aus dem HTBAH-Wiki wählen').selectOption('Wo ist Waldemar?');

  await expect(page.locator('.wiki-bild img')).toHaveCount(2);
  // Quadratisch und nach einem NSC benannt: als Porträt vorgeschlagen.
  await expect(page.getByLabel('Ziel für Bela Krämer.png')).toHaveValue('npc:2');
  await page.locator('.wiki-bild', { hasText: 'Bela Krämer.png' }).getByRole('button', { name: 'Übernehmen' }).click();
  await page.getByLabel('Ziel für Lobberich Karte.png').selectOption('karte');
  await page.locator('.wiki-bild', { hasText: 'Lobberich Karte.png' }).getByRole('button', { name: 'Übernehmen' }).click();

  await expect.poll(() => aufrufe(page, 'wiki:imageImport')).toEqual([
    { name: 'Bela Krämer.png', ziel: 'portrait', npcId: 2 },
    { name: 'Lobberich Karte.png', ziel: 'karte', abenteuer: 'Wo ist Waldemar?' },
  ]);
  await expect(page.locator('.wiki-bild', { hasText: 'Bela Krämer.png' }).getByRole('button', { name: 'Übernommen' })).toBeDisabled();
});

test('Vorbereitung zeigt Widersprüche und bereitet mit der KI vor', async ({ page }) => {
  await starte(page, {
    'story:getAll': [{ id: 5, title: 'Der Hafen bei Nacht', status: 'Geplant', linked_npc_ids: [2] }],
    'npcs:getAll': [{ id: 2, name: 'Bela Krämer', category: 'Story-NPC', hp_current: 0, hp_max: 5 }],
  });
  await page.locator('.tabbar-tab', { hasText: 'Log' }).click();
  await page.locator('.log-subtab', { hasText: 'Vorbereitung' }).click();
  await expect(page.locator('.prep-befunde')).toContainText('Bela Krämer ist tot (0 LP), steht aber in der offenen Szene „Der Hafen bei Nacht“');
  await page.getByRole('button', { name: 'Sitzung vorbereiten (KI)' }).click();
  await expect.poll(() => letzterPrompt(page)).toMatchObject({ thread: 'vorbereitung' });
  expect((await letzterPrompt(page)).text).toContain('Gefundene Widersprüche');
});

test('Persönliche Ziele am Charakterbogen', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await page.locator('.char-card', { hasText: 'Alrik' }).click();
  await page.getByLabel('Neues Ziel').fill('Den Mörder des Vaters finden');
  await page.getByLabel('Neues Ziel').press('Enter');
  await page.getByRole('button', { name: 'Einen Schritt weiter: Den Mörder des Vaters finden' }).click();
  await expect(page.getByLabel('1 von 3 Schritten')).toBeVisible();
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  await expect.poll(async () => (await aufrufe(page, 'characters:update')).at(-1)?.data?.ziele?.[0])
    .toMatchObject({ text: 'Den Mörder des Vaters finden', erreicht: 1, schritte: 3 });
});
