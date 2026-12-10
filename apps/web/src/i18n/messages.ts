import defaultEn from '../../../../content/themes/default/locales/en.json';
import defaultRu from '../../../../content/themes/default/locales/ru.json';
import { activeThemeId } from '../theme';

type Messages = Record<string, string>;

const locales = import.meta.glob('../../../../content/themes/*/locales/*.json', {
  eager: true,
}) as Record<string, { default: Messages }>;

function messagesFor(locale: string): Messages {
  const path = `../../../../content/themes/${activeThemeId}/locales/${locale}.json`;
  return locales[path]?.default ?? (locale === 'ru' ? defaultRu : defaultEn);
}

/** Локали — данные темы, а не код приложения (ADR-0009). */
export const ru = { ...defaultRu, ...messagesFor('ru') };

export type MessageKey = keyof typeof defaultRu;

/** Проверка на этапе компиляции: en содержит ровно те же ключи, что ru. */
export const en: Record<MessageKey, string> = { ...defaultEn, ...messagesFor('en') };
