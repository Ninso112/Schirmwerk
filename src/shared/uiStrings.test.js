import { describe, it, expect, beforeEach } from 'vitest';
import { t, getLocale, setLocale, SUPPORTED_LOCALES, enumKey } from './uiStrings.js';

describe('uiStrings', () => {
  beforeEach(() => {
    setLocale('de');
  });

  it('liefert deutsche Strings per Default', () => {
    expect(t('save')).toBe('Speichern');
    expect(t('cancel')).toBe('Abbrechen');
  });

  it('liefert englische Strings bei Locale=en', () => {
    setLocale('en');
    expect(t('save')).toBe('Save');
    expect(t('cancel')).toBe('Cancel');
  });

  it('faellt auf Default-Locale zurueck bei unbekanntem Key', () => {
    expect(t('nonExistentKey', null, 'de')).toBe('nonExistentKey');
  });

  it('ersetzt Platzhalter im Format {key}', () => {
    expect(t('activeCampaign', { name: 'Default' }, 'de')).toBe('Aktive Kampagne: Default');
    expect(t('questTitle', null, 'de')).toBe('Titel *');
  });

  it('verwendet uebergebenes Locale', () => {
    expect(t('save', null, 'en')).toBe('Save');
    expect(t('save', null, 'de')).toBe('Speichern');
  });

  it('unterstuetzt Locale-Switching', () => {
    setLocale('en');
    expect(getLocale()).toBe('en');
    setLocale('de');
    expect(getLocale()).toBe('de');
  });

  it('ignoriert unbekannte Locales', () => {
    setLocale('en');
    setLocale('fr'); // nicht unterstuetzt
    expect(getLocale()).toBe('en');
  });

  it('exportiert die unterstuetzten Locales', () => {
    expect(SUPPORTED_LOCALES).toContain('de');
    expect(SUPPORTED_LOCALES).toContain('en');
  });
});

describe('enumKey – Datenbankwerte bleiben unangetastet', () => {
  it('bildet gespeicherte Werte auf Anzeige-Keys ab', () => {
    expect(enumKey('Aktiv')).toBe('statusAktiv');
    expect(enumKey('Story-NPC')).toBe('catStoryNpc');
    expect(enumKey('Böse')).toBe('alignBoese');
  });

  it('übersetzt sie in beiden Sprachen', () => {
    expect(t(enumKey('Feindlich'), undefined, 'de')).toBe('Feindlich');
    expect(t(enumKey('Feindlich'), undefined, 'en')).toBe('Hostile');
  });

  it('gibt unbekannte Werte lesbar zurück statt als Key-Namen', () => {
    expect(t(enumKey('Eigener Status'), undefined, 'en')).toBe('Eigener Status');
  });

  it('mappt keinen Wert auf einen fremden Objekt-Prototyp-Eintrag', () => {
    expect(enumKey('constructor')).toBe('constructor');
    expect(enumKey('toString')).toBe('toString');
  });

  it('deckt alle Enum-Werte aus constants.js ab', async () => {
    const c = await import('./constants.js');
    const werte = [
      ...c.SCENE_STATUSES, ...c.QUEST_STATUSES,
      ...c.NPC_DISPOSITIONS, ...c.NPC_CATEGORIES, ...c.SKILL_CATEGORIES,
    ];
    for (const w of werte) {
      expect(enumKey(w), `kein Anzeige-Key für "${w}"`).not.toBe(w);
    }
  });
});

describe('Vollständigkeit der Übersetzungen', () => {
  it('kennt jeden im Code verwendeten t()-Key', async () => {
    const { readFileSync, globSync } = await import('node:fs');
    const keys = new Set();
    for (const f of globSync('src/renderer/**/*.{js,jsx}')) {
      if (f.endsWith('.test.js')) continue;
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\bt\(\s*'([a-zA-Z][a-zA-Z0-9_]*)'/g)) keys.add(m[1]);
      // Keys, die als Feld hinterlegt und erst spaeter durch t() geschickt
      // werden — die direkte Suche nach t('…') findet sie nicht.
      for (const m of src.matchAll(/i18nKey:\s*'([a-zA-Z][a-zA-Z0-9_]*)'/g)) keys.add(m[1]);
    }
    expect(keys.size).toBeGreaterThan(50);
    const fehlend = [...keys].filter((k) => t(k, undefined, 'de') === k);
    expect(fehlend, `ohne deutsche Übersetzung: ${fehlend.join(', ')}`).toEqual([]);
  });

  it('lässt keinen deutschen Text unübersetzt', async () => {
    // Identische Werte sind erlaubt, solange sie sprachneutral sind
    // ("Dashboard", "API", "Status"). Verräterisch ist deutscher Text,
    // der unverändert in der englischen Fassung steht.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/shared/uiStrings.js', 'utf8');
    const deBlock = src.slice(src.indexOf('  de: {'), src.indexOf('  en: {'));
    const deKeys = [...deBlock.matchAll(/^\s{4}([a-zA-Z][a-zA-Z0-9_]*):/gm)].map((m) => m[1]);
    expect(deKeys.length).toBeGreaterThan(100);

    const deutsch = /[äöüßÄÖÜ]|\b(der|die|das|und|nicht|kein|keine|noch|zum|für|wähle|neue[rs]?|wirklich|löschen|speichern)\b/i;
    const unuebersetzt = deKeys.filter((k) => {
      const de = t(k, undefined, 'de');
      return de === t(k, undefined, 'en') && deutsch.test(de);
    });
    expect(unuebersetzt, `deutscher Text ohne englische Fassung: ${unuebersetzt.join(', ')}`).toEqual([]);
  });

  it('setzt keinen Key-Namen als englische Übersetzung ein', async () => {
    // Ein halbes Dutzend Keys hatte als englischen Wert den eigenen Namen
    // in einem Wort ("diceRollButton" -> "Dicerollbutton"). Der ganze
    // Würfel-Tab zeigte auf Englisch solche Wortklumpen. Der Test oben
    // greift dort nicht: der Wert ist ja nicht deutsch.
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/shared/uiStrings.js', 'utf8');
    const enBlock = src.slice(src.indexOf('  en: {'));
    const enKeys = [...enBlock.matchAll(/^\s{4}([a-zA-Z][a-zA-Z0-9_]*):/gm)].map((m) => m[1]);
    expect(enKeys.length).toBeGreaterThan(100);

    // Nur mehrteilige camelCase-Keys prüfen: bei "save" ist "Save" korrekt.
    const klumpen = enKeys.filter((k) => /[a-z][A-Z]/.test(k)
      && t(k, undefined, 'en') === k.charAt(0).toUpperCase() + k.slice(1).toLowerCase());
    expect(klumpen, `Key-Name statt Übersetzung: ${klumpen.join(', ')}`).toEqual([]);
  });
});
