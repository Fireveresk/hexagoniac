import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { loadPackRegistry } from '../src/index.js';

const REGISTRY = 'content/registry.json';
const tempFiles: string[] = [];

afterEach(async () => {
  await Promise.all(tempFiles.splice(0).map((file) => rm(file, { force: true })));
});

async function tempRegistry(mutate: (registry: Record<string, unknown>) => void): Promise<string> {
  const raw = JSON.parse(
    await import('node:fs/promises').then((fs) => fs.readFile(REGISTRY, 'utf8')),
  );
  mutate(raw);
  const file = join('content', `.registry-test-${Date.now()}-${Math.random()}.json`);
  tempFiles.push(file);
  await writeFile(file, JSON.stringify(raw), 'utf8');
  return file;
}

describe('pack registry', () => {
  it('loads all themes and scenarios', async () => {
    const registry = await loadPackRegistry(REGISTRY);
    expect(registry.entries.map((entry) => entry.id)).toEqual([
      'default-theme',
      'ember-theme',
      'frost-theme',
      'default-scenario',
      'ember-scenario',
      'frost-scenario',
    ]);
  });

  it('rejects a pack incompatible with the engine', async () => {
    await expect(loadPackRegistry(REGISTRY, '2.0.0')).rejects.toThrow(/несовместим/);
  });

  it('rejects a hash mismatch, duplicate id and unknown fields', async () => {
    const badHash = await tempRegistry((registry) => {
      const entries = registry.entries as Array<Record<string, unknown>>;
      if (entries[0]) entries[0].sha256 = '0'.repeat(64);
    });
    await expect(loadPackRegistry(badHash)).rejects.toThrow(/sha256/);

    const duplicate = await tempRegistry((registry) => {
      const entries = registry.entries as Array<Record<string, unknown>>;
      if (entries[0] && entries[1]) entries[1].id = entries[0].id;
    });
    await expect(loadPackRegistry(duplicate)).rejects.toThrow(/Дублирующийся id/);

    const unknown = await tempRegistry((registry) => {
      registry.script = 'alert(1)';
    });
    await expect(loadPackRegistry(unknown)).rejects.toThrow(/Некорректный реестр/);
  });
});
