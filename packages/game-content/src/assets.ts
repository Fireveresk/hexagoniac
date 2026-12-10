import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join, relative, resolve } from 'node:path';

import type { ThemePack } from './theme.js';

export const ASSET_LIMITS = {
  maxFileBytes: 2 * 1024 * 1024,
  maxTotalBytes: 20 * 1024 * 1024,
  allowedExtensions: ['.png', '.webp', '.jpg', '.jpeg', '.json', '.woff2', '.mp3', '.ogg'],
} as const;

const ALLOWED = new Set<string>(ASSET_LIMITS.allowedExtensions);

function sha256(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

async function ensureInside(root: string, path: string): Promise<string> {
  const realRoot = await realpath(root);
  const target = await realpath(path);
  const rel = relative(realRoot, target);
  if (rel.startsWith('..') || rel === '' || rel.startsWith('/') || rel.startsWith('\\')) {
    throw new Error(`Ассет вне каталога пака: ${path}`);
  }
  return target;
}

/**
 * Проверяет объявленные ассеты темы и ссылки на спрайты/шрифты/локали.
 * Только относительные пути, sha256, лимиты размера, без исполняемых файлов.
 */
export async function validateThemeAssets(directory: string, pack: ThemePack): Promise<void> {
  const root = resolve(directory);
  let total = 0;

  for (const asset of pack.assets) {
    const extension = extname(asset.path).toLowerCase();
    if (!ALLOWED.has(extension)) {
      throw new Error(`Недопустимый тип ассета: ${asset.path}`);
    }
    if (asset.bytes > ASSET_LIMITS.maxFileBytes) {
      throw new Error(`Ассет больше лимита ${ASSET_LIMITS.maxFileBytes} Б: ${asset.path}`);
    }

    const filePath = await ensureInside(root, join(root, asset.path));
    const info = await stat(filePath);
    if (info.size !== asset.bytes) {
      throw new Error(`Размер ассета не совпадает: ${asset.path}`);
    }
    const buffer = await readFile(filePath);
    if (sha256(buffer) !== asset.sha256) {
      throw new Error(`sha256 не совпадает: ${asset.path}`);
    }
    total += info.size;
    if (total > ASSET_LIMITS.maxTotalBytes) {
      throw new Error(`Суммарный размер ассетов больше ${ASSET_LIMITS.maxTotalBytes} Б`);
    }
  }

  const referenced = [
    pack.sprites.manifest,
    ...pack.fonts.map((font) => font.path),
    ...pack.locales.map((locale) => `locales/${locale}.json`),
  ];
  for (const path of referenced) {
    await ensureInside(root, join(root, path));
  }
}
