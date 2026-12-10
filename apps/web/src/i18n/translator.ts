import { en, type MessageKey, ru } from './messages';

export type Locale = 'ru' | 'en';

export const SUPPORTED_LOCALES: readonly Locale[] = ['ru', 'en'];

export function detectLocale(language: string | undefined): Locale {
  return language?.toLowerCase().startsWith('ru') ? 'ru' : 'en';
}

export function translate(
  locale: Locale,
  key: MessageKey,
  params?: Record<string, string | number>,
): string {
  const template = (locale === 'ru' ? ru : en)[key];
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) => {
    const value = params[name];
    return value === undefined ? `{${name}}` : String(value);
  });
}

export function createTranslator(locale: Locale) {
  return (key: MessageKey, params?: Record<string, string | number>): string =>
    translate(locale, key, params);
}

const browserLanguage = typeof navigator === 'undefined' ? undefined : navigator.language;

/** Перевод по языку браузера; fallback — английский, русский при ru-локали. */
export const t = createTranslator(detectLocale(browserLanguage));
