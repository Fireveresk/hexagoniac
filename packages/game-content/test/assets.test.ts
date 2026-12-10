import { createHash } from 'node:crypto';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { loadThemePack, validateThemeAssets } from '../src/index.js';

const SOURCE = 'content/themes/default';
const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function copyTheme(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hexrealms-theme-'));
  directories.push(dir);
  await cp(SOURCE, dir, { recursive: true });
  return dir;
}

describe('theme asset pipeline', () => {
  it('loads the default theme with its referenced files', async () => {
    const pack = await loadThemePack(SOURCE);
    expect(pack.manifest.id).toBe('default');
    expect(pack.locales.ru?.['common.loading']).toBeDefined();
  });

  it('accepts a declared asset with a correct hash', async () => {
    const dir = await copyTheme();
    const body = Buffer.from('fake-png-bytes');
    await writeFile(join(dir, 'asset.png'), body);
    const manifest = JSON.parse(await readFile(join(dir, 'theme.json'), 'utf8')) as {
      assets: Array<{ path: string; sha256: string; bytes: number }>;
    };
    manifest.assets = [
      {
        path: 'asset.png',
        sha256: createHash('sha256').update(body).digest('hex'),
        bytes: body.length,
      },
    ];
    await writeFile(join(dir, 'theme.json'), JSON.stringify(manifest), 'utf8');

    const pack = await loadThemePack(dir);
    expect(pack.manifest.assets).toHaveLength(1);
  });

  it('rejects a tampered hash, executable files and oversized assets', async () => {
    const dir = await copyTheme();
    const body = Buffer.from('asset');
    await writeFile(join(dir, 'asset.png'), body);
    const manifest = JSON.parse(await readFile(join(dir, 'theme.json'), 'utf8')) as {
      assets: Array<{ path: string; sha256: string; bytes: number }>;
    };
    manifest.assets = [{ path: 'asset.png', sha256: '0'.repeat(64), bytes: body.length }];
    await writeFile(join(dir, 'theme.json'), JSON.stringify(manifest), 'utf8');

    await expect(validateThemeAssets(dir, manifest as never)).rejects.toThrow(/sha256/);

    manifest.assets = [{ path: 'asset.js', sha256: '0'.repeat(64), bytes: 10 }];
    await expect(validateThemeAssets(dir, manifest as never)).rejects.toThrow(/Недопустимый тип/);

    manifest.assets = [{ path: 'asset.png', sha256: '0'.repeat(64), bytes: 5 * 1024 * 1024 }];
    await expect(validateThemeAssets(dir, manifest as never)).rejects.toThrow(/больше лимита/);
  });

  it('rejects a missing referenced locale or sprite manifest', async () => {
    const dir = await copyTheme();
    await rm(join(dir, 'locales', 'en.json'));
    await expect(loadThemePack(dir)).rejects.toThrow();
  });
});
