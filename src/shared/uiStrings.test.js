import { describe, it, expect, beforeEach } from 'vitest';
import { t, getLocale, setLocale, SUPPORTED_LOCALES } from './uiStrings.js';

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
