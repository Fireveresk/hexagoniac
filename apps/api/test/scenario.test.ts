import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('scenario startup', () => {
  it('refuses to start when the scenario pack is invalid', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'hexrealms-scenario-'));
    directories.push(dir);
    await writeFile(
      join(dir, 'scenario.json'),
      JSON.stringify({
        id: 'broken',
        kind: 'scenario',
        schemaVersion: '1.0.0',
        engineRange: '>=0.1.0 <1.0.0',
        parameters: {
          world: { radius: 12 },
          events: {
            chancePerMille: 90,
            weights: {
              treasure: 1,
              chest: 3,
              dungeon_entrance: 1,
              battle: 4,
              ambush: 1,
              shrine: 1,
            },
          },
          dungeon: { minRooms: 6, maxRooms: 9, chestCount: 2 },
          rewards: {
            treasureGoldMin: 10,
            treasureGoldMax: 25,
            chestGoldMin: 5,
            chestGoldMax: 15,
          },
          script: 'process.exit(1)',
        },
        assets: [],
      }),
      'utf8',
    );

    const config = { ...loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'local' }), scenarioDir: dir };
    await expect(buildApp({ config, logger: false })).rejects.toThrow(/Некорректный сценарий/);
  });
});
