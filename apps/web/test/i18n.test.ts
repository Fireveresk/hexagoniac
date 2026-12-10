import { describe, expect, it } from 'vitest';

import { en, ru } from '../src/i18n/messages';
import { detectLocale, translate } from '../src/i18n/translator';

describe('i18n', () => {
  it('has the same keys in both locales', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(ru).sort());
  });

  it('translates plain messages', () => {
    expect(translate('ru', 'login.submit')).toBe('Войти');
    expect(translate('en', 'login.submit')).toBe('Sign in');
  });

  it('interpolates parameters and keeps unknown placeholders', () => {
    expect(translate('ru', 'worlds.player', { sub: 'hexer' })).toBe('Игрок: hexer');
    expect(translate('en', 'world.title', { id: 'w-1' })).toBe('World w-1');
    expect(translate('en', 'login.error', {})).toBe('Sign-in failed: {code}');
  });

  it('detects the browser locale with English fallback', () => {
    expect(detectLocale('ru-RU')).toBe('ru');
    expect(detectLocale('en-US')).toBe('en');
    expect(detectLocale(undefined)).toBe('en');
  });
});
