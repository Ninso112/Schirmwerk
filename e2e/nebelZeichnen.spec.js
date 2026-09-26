// @ts-check
// Nebel beim Malen nur nachzeichnen statt alles neu: muss pixelgleich sein.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';

test('Nachzeichnen ergibt dasselbe Bild wie vollständiges Zeichnen, und schneller', async ({ page }) => {
  await page.goto('/');
  // Das gebaute Bundle erlaubt keinen Modul-Import, deshalb der Quelltext.
  const quelle = fs.readFileSync('src/renderer/utils/fogCanvas.js', 'utf8').replace(/export function/g, 'function');
  const erg = await page.evaluate((code) => {
    const { zeichneNebel, zeichneNebelDazu } = new Function(`${code}; return { zeichneNebel, zeichneNebelDazu };`)();
    const ops = Array.from({ length: 5000 }, (_, i) => [(i * 37 % 1000) / 1000, (i * 91 % 1000) / 1000, 0.04, i % 5 ? 1 : 0]);
    const strich = Array.from({ length: 60 }, (_, i) => [0.2 + i / 200, 0.5, 0.05, i % 7 ? 0 : 1]);
    const a = document.createElement('canvas');
    const b = document.createElement('canvas');
    zeichneNebel(a, [...ops, ...strich], 0.7);
    zeichneNebel(b, ops, 0.7);
    const t = performance.now();
    for (const tupfer of strich) zeichneNebelDazu(b, [tupfer], 0.7);
    const jeTupfer = (performance.now() - t) / strich.length;
    const pa = a.getContext('2d').getImageData(0, 0, a.width, a.height).data;
    const pb = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
    let unterschiede = 0;
    for (let i = 0; i < pa.length; i++) if (pa[i] !== pb[i]) unterschiede++;
    return { unterschiede, jeTupfer };
  }, quelle);
  expect(erg.unterschiede).toBe(0);
  expect(erg.jeTupfer).toBeLessThan(5);
});
