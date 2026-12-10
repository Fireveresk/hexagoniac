import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { z } from 'zod';

import { validateThemeAssets } from './assets.js';
import { type ThemePack, validateThemePack } from './theme.js';

const LocaleMessagesSchema = z.record(z.string(), z.string().min(1));

export interface LoadedThemePack {
  readonly manifest: ThemePack;
  readonly locales: Record<string, Record<string, string>>;
}

/**
 * Загружает тему из каталога: theme.json + locales/<locale>.json.
 * Требует одинаковый набор ключей во всех локалях.
 */
export async function loadThemePack(directory: string): Promise<LoadedThemePack> {
  const manifestRaw = JSON.parse(await readFile(join(directory, 'theme.json'), 'utf8')) as unknown;
  const manifest = validateThemePack(manifestRaw);
  await validateThemeAssets(directory, manifest);

  const locales: Record<string, Record<string, string>> = {};
  for (const locale of manifest.locales) {
    const raw = JSON.parse(
      await readFile(join(directory, 'locales', `${locale}.json`), 'utf8'),
    ) as unknown;
    const parsed = LocaleMessagesSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error(`Локаль ${locale} некорректна: ${parsed.error.message}`);
    }
    locales[locale] = parsed.data;
  }

  const keySets = Object.values(locales).map((messages) => Object.keys(messages).sort().join('\n'));
  if (new Set(keySets).size > 1) {
    throw new Error('Наборы ключей локалей должны совпадать');
  }

  return { manifest, locales };
}
