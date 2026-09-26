// @ts-check
// Moral, Patzerfolgen, NSC-Beziehungen, Ruhmeshalle, Rückblick,
// Kampagnen-Vorlagen, Gegenstands-Bibliothek und Beamer-Darstellung.
import { test, expect } from '@playwright/test';
import { installElectronStub } from './electronStub.js';

async function starte(page, antworten = {}, vorher = null, pfad = '/') {
  await page.addInitScript(installElectronStub);
  await page.addInitScript((a) => {
    window.__aufrufe = [];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (kanal, ...args) => {
      window.__aufrufe.push([kanal, ...args]);
      if (kanal === 'meta:get' && `meta:${args[0]}` in a) return Promise.resolve(a[`meta:${args[0]}`]);
      return kanal in a ? Promise.resolve(a[kanal]) : echt(kanal, ...args);
    };
  }, antworten);
  if (vorher) await page.addInitScript(vorher);
  await page.goto(pfad);
  if (pfad === '/') await expect(page.locator('.app-header-title')).toBeVisible({ timeout: 10_000 });
}
const aufrufe = (page, kanal) => page.evaluate((k) => window.__aufrufe.filter(([x]) => x === k).map(([, ...a]) => (a.length > 1 ? a : a[0])), kanal);

test('Moral-Probe, wenn die Hälfte der Gegner fällt', async ({ page }) => {
  await starte(page, {
    'combat:load': { phase: 'combat', round: 1, currentTurnIndex: 0, combatLog: [], participants: [
      { id: 1, isPlayer: true, name: 'Ada', hp_current: 100, hp_max: 100, statusEffects: [] },
      { id: 7, isPlayer: false, name: 'Ork 1', hp_current: 10, hp_max: 10, statusEffects: [] },
      { id: 8, isPlayer: false, name: 'Ork 2', hp_current: 10, hp_max: 10, statusEffects: [] },
    ] },
  }, () => { Math.random = () => 0.9; }); // W100 → 91: Misserfolg
  await page.locator('.app-header-button--combat').click();
  const feld = page.getByLabel('LP-Änderung für Ork 1');
  await feld.fill('-10');
  await feld.press('Enter');
  await expect(page.locator('.combat-moral')).toContainText('Die Hälfte der Gegner ist gefallen');
  await page.getByRole('button', { name: 'Moral würfeln' }).click();
  await expect(page.locator('.combat-log-entries')).toContainText('Die Gegner fliehen oder ergeben sich');
  await expect(page.locator('.combat-moral')).toHaveCount(0);
});

test('kritischer Misserfolg in der Gruppenprobe bringt eine Patzerfolge', async ({ page }) => {
  await starte(page, {
    'characters:getAll': [{ id: 1, name: 'Ada', is_player_character: 1, skills: { Handeln: { Klettern: 20 } } }],
    'randomTables:getAll': [{ id: 3, name: 'Patzer: Handeln', entries: ['Das Seil reisst.'] }],
  }, () => { Math.random = () => 0.955; }); // W100 → 96: ab 92 (90 + 10 % von 20) kritisch
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  await page.locator('.dice-gruppe-card input').fill('Klettern');
  await page.locator('.dice-gruppe-card').getByRole('button', { name: 'Würfeln' }).click();
  await expect(page.locator('.dice-gruppe-card .dice-patzer')).toHaveText('Folge: Das Seil reisst.');
});

test('NSCs bekommen Beziehungen', async ({ page }) => {
  await starte(page);
  await page.locator('.tabbar-tab', { hasText: 'Gegner' }).click();
  await page.getByText('Bela Krämer').first().click();
  await page.getByLabel('Zu wem').selectOption({ label: 'Alrik Sonnenschild' });
  await page.getByLabel('Art der Beziehung').fill('schuldet ihm Geld');
  await page.getByLabel('Art der Beziehung').press('Enter');
  await page.getByRole('button', { name: 'Speichern' }).last().click();
  await expect.poll(async () => (await aufrufe(page, 'npcs:update')).at(-1)?.data?.relationships)
    .toEqual([{ typ: 'character', id: 1, text: 'schuldet ihm Geld' }]);
});

test('Charakter verabschieden und Ruhmeshalle zeigen', async ({ page }) => {
  await starte(page, {
    'hall:getAll': [{ id: 4, name: 'Gorm', art: 'tot', datum: 'Tag 12', letzte_worte: 'Lauft!', taten: 'Hielt die Brücke', charakter: { profession: 'Söldner' } }],
  });
  await page.locator('.tabbar-tab', { hasText: 'Charaktere' }).click();
  await expect(page.locator('.halle')).toContainText('„Lauft!“');
  await expect(page.locator('.halle')).toContainText('Gefallen · Söldner · Tag 12');
  await page.locator('.char-card', { hasText: 'Alrik' }).click();
  await page.getByRole('button', { name: 'Verabschieden' }).click();
  const dialog = page.getByRole('dialog', { name: 'Abschied von Alrik Sonnenschild' });
  await dialog.getByLabel('Letzte Worte').fill('Grüßt den Hafenmeister.');
  await dialog.getByRole('button', { name: 'Verabschieden' }).click();
  await expect.poll(async () => (await aufrufe(page, 'hall:farewell')).at(-1))
    .toMatchObject({ id: 1, data: { art: 'tot', letzte_worte: 'Grüßt den Hafenmeister.' } });
});

test('Kampagne mit Vorlage anlegen', async ({ page }) => {
  await starte(page);
  await page.locator('.app-header-actions').getByRole('button', { name: 'Ravenna' }).click();
  await page.getByLabel('Vorlage').selectOption('fantasy');
  await page.locator('.settings-row input').first().fill('Drachenfels');
  await page.getByRole('button', { name: 'Erstellen' }).click();
  await expect.poll(async () => (await aufrufe(page, 'campaign:create')).at(-1)).toEqual(['Drachenfels', 'fantasy']);
});

test('Bibliothek blendet aus, was es im Setting nicht gibt', async ({ page }) => {
  await starte(page, { 'meta:itemFilter': JSON.stringify({ ausgeschlossen: ['schusswaffe'] }) }, () => {
    const vorlagen = [
      { id: 1, name: 'Langschwert', category: 'Waffe', rarity: 'Gewöhnlich', tags: ',fantasy,nahkampf,' },
      { id: 2, name: 'Pistole', category: 'Waffe', rarity: 'Gewöhnlich', tags: ',modern,schusswaffe,' },
    ];
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, a, ...rest) => (k === 'itemLibrary:list'
      ? Promise.resolve(a?.gefiltert ? vorlagen.filter((v) => !v.tags.includes(',schusswaffe,')) : vorlagen)
      : echt(k, a, ...rest));
  });
  await page.locator('.tabbar-tab', { hasText: 'Gegenstände' }).click();
  await page.getByRole('tab', { name: 'Bibliothek' }).click();
  await expect(page.getByLabel('Gibt es in dieser Kampagne nicht')).toHaveValue('schusswaffe');
  await expect(page.locator('.items-list-item')).toHaveCount(1);
  await page.getByLabel('Auch Ausgeschlossenes zeigen').check();
  await page.locator('.items-list-item', { hasText: 'Pistole' }).click();
  await expect(page.locator('.items-warnung')).toContainText('schusswaffe');
  await expect(page.getByRole('button', { name: 'In diese Kampagne übernehmen' })).toBeDisabled();
  await page.locator('.items-list-item', { hasText: 'Langschwert' }).click();
  await page.getByRole('button', { name: 'In diese Kampagne übernehmen' }).click();
  await expect.poll(async () => (await aufrufe(page, 'items:create')).at(-1)).toMatchObject({ name: 'Langschwert', tags: ',fantasy,nahkampf,' });
});

test('Rückblick für die Gruppe als Markdown', async ({ page }) => {
  await starte(page, {
    'clues:getAll': [{ id: 1, title: 'Siegelring', text: 'Wappen der Gilde', revealed: 1, revealed_at: '2099-01-01' }, { id: 2, title: 'Geheimgang', revealed: 0 }],
  }, () => {
    window.__datei = null;
    URL.createObjectURL = (blob) => { blob.text().then((t) => { window.__datei = t; }); return 'blob:x'; };
  });
  await page.keyboard.press('Control+p');
  await page.keyboard.type('Abend abschließen');
  await page.keyboard.press('Enter');
  await page.getByLabel('Was geschah').fill('Die Gruppe floh über die Dächer.');
  await page.getByRole('button', { name: 'Als Markdown speichern' }).click();
  await expect.poll(() => page.evaluate(() => window.__datei)).toContain('Die Gruppe floh über die Dächer.');
  const md = await page.evaluate(() => window.__datei);
  expect(md).toContain('### Siegelring');
  expect(md).not.toContain('Geheimgang');
});

test('Spielerfenster: Grösse und Kontrast aus den Einstellungen', async ({ page }) => {
  await starte(page, {}, () => {
    const echt = window.electron.ipc.invoke;
    window.electron.ipc.invoke = (k, ...a) => (k === 'settings:get'
      ? echt(k, ...a).then((r) => ({ ...r, ui: { ...(r?.ui || {}), playerScale: 150, playerContrast: true } }))
      : echt(k, ...a));
  }, '/#spieler');
  const wurzel = page.locator('.player-root');
  await expect(wurzel).toHaveClass(/player-kontrast/);
  await expect(wurzel).toHaveAttribute('style', /--player-skala: 1\.5/);
});

test('Gruppenprobe auf eine Begabung: ohne passende Fähigkeit, ohne kritischen Erfolg', async ({ page }) => {
  // Regelwerk S. 20: ohne Fähigkeit wird auf die Begabung gewürfelt, und die
  // hat keinen kritischen Erfolgsbereich.
  await starte(page, {
    'characters:getAll': [{ id: 1, name: 'Ada', is_player_character: 1, skills: { Handeln: { Klettern: 20 } }, begabungen: { Wissen: 17 } }],
  }, () => { Math.random = () => 0; }); // W100 → 1
  await page.locator('.tabbar-tab', { hasText: 'Würfel' }).click();
  await page.locator('.dice-gruppe-card input').fill('Wissen');
  await page.locator('.dice-gruppe-card').getByRole('button', { name: 'Würfeln' }).click();
  await expect(page.locator('.dice-gruppe-tabelle')).toContainText('17');
  await expect(page.locator('.dice-gruppe-tabelle')).not.toContainText('Kritischer Erfolg');
});
