import { describe, it, expect } from 'vitest';
import { escapeHtml, exportCharacter } from './export.js';

describe('Druck-Export', () => {
  it('escaped auch Zahlen, statt sie zu verschlucken', () => {
    expect(escapeHtml(25)).toBe('25');
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml('<b>"x"</b>')).toBe('&lt;b&gt;&quot;x&quot;&lt;/b&gt;');
  });

  it('zeigt das Alter und maskiert LP-Texte', () => {
    const html = exportCharacter({ name: 'Alrik', age: 25, hp_current: '<img src=x onerror=alert(1)>', hp_max: 100 });
    expect(html).toContain('Alter: 25');
    expect(html).not.toContain('<img src=x');
  });
});
