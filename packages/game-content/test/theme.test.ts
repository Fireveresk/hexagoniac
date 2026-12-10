import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadThemePack, validateThemePack } from '../src/index.js';

const CONTENT_DIR = join(process.cwd(), 'content', 'themes', 'default');

function asset(path: string) {
  return { path, sha256: 'a'.repeat(64), bytes: 10 };
}

describe('theme pack loading', () => {
  it('loads the default theme and both locales', async () => {
    const pack = await loadThemePack(CONTENT_DIR);

    expect(pack.manifest).toMatchObject({
      id: 'default',
      kind: 'theme',
      schemaVersion: '1.0.0',
    });
    expect(Object.keys(pack.locales).sort()).toEqual(['en', 'ru']);
    expect(pack.manifest.tokens.fog).toEqual({
      unknown: '#05070f',
      explored: '#1b2238',
      visible: '#2d3a5f',
    });
  });

  it('keeps locale key sets identical', async () => {
    const pack = await loadThemePack(CONTENT_DIR);
    const ruKeys = Object.keys(pack.locales.ru ?? {}).sort();
    const enKeys = Object.keys(pack.locales.en ?? {}).sort();
    expect(enKeys).toEqual(ruKeys);
    expect(ruKeys).toContain('login.submit');
  });
});

describe('theme pack validation', () => {
  it('rejects unknown fields', async () => {
    const pack = await loadThemePack(CONTENT_DIR);
    expect(() => validateThemePack({ ...pack.manifest, extra: true })).toThrow(/Некорректная тема/);
  });

  it('rejects mechanics inside the theme', async () => {
    const pack = await loadThemePack(CONTENT_DIR);
    const poisoned = {
      ...pack.manifest,
      tokens: {
        ...pack.manifest.tokens,
        colors: { ...pack.manifest.tokens.colors, damage: '#ffffff' },
      },
    };
    expect(() => validateThemePack(poisoned)).toThrow(/damage/);
  });

  it('rejects invalid colors and traversal asset paths', async () => {
    const pack = await loadThemePack(CONTENT_DIR);
    expect(() =>
      validateThemePack({
        ...pack.manifest,
        tokens: {
          ...pack.manifest.tokens,
          fog: { unknown: 'black', explored: '#000000', visible: '#111111' },
        },
      }),
    ).toThrow(/Некорректная тема/);

    expect(() => validateThemePack({ ...pack.manifest, assets: [asset('../secret')] })).toThrow(
      /Некорректная тема/,
    );
  });
});
