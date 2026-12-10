import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createStream } from '../src/random/streams.js';
import { generateWorld } from '../src/server/worldgen.js';

interface GoldenHashes {
  readonly [seed: string]: string;
}

const golden = JSON.parse(
  readFileSync(join(process.cwd(), 'packages/game-domain/test/golden/world-hashes.json'), 'utf8'),
) as GoldenHashes;

describe('determinism suite', () => {
  for (const [seed, hash] of Object.entries(golden)) {
    it(`matches the golden world hash for ${seed}`, () => {
      expect(generateWorld({ seed, radius: 12 }).hash).toBe(hash);
    });
  }

  it('does not let combat RNG affect world generation', () => {
    const before = generateWorld({ seed: 'seed-1', radius: 12 }).hash;
    const combat = createStream('seed-1', '1', 'combat');
    for (let i = 0; i < 100; i += 1) combat.nextUint32();
    const after = generateWorld({ seed: 'seed-1', radius: 12 }).hash;
    expect(after).toBe(before);
  });

  it('does not let event RNG affect loot', () => {
    const lootOnce = createStream('world-7', '1', 'loot');
    const events = createStream('world-7', '1', 'events');
    for (let i = 0; i < 50; i += 1) events.nextUint32();
    const lootTwice = createStream('world-7', '1', 'loot');
    expect(Array.from({ length: 10 }, () => lootOnce.nextUint32())).toEqual(
      Array.from({ length: 10 }, () => lootTwice.nextUint32()),
    );
  });
});
