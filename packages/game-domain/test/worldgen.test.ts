import { describe, expect, it } from 'vitest';

import { distance } from '../src/hex/index.js';
import { generateWorld, TERRAIN, type TerrainKind } from '../src/server/worldgen.js';

describe('world generation', () => {
  it('is deterministic for the same seed and version', () => {
    const a = generateWorld({ seed: 'seed-1', radius: 12 });
    const b = generateWorld({ seed: 'seed-1', radius: 12 });
    expect(b.hash).toBe(a.hash);
    expect(b.cells).toEqual(a.cells);
  });

  it('produces a different world for a different seed', () => {
    const a = generateWorld({ seed: 'seed-1', radius: 12 });
    const b = generateWorld({ seed: 'seed-2', radius: 12 });
    expect(b.hash).not.toBe(a.hash);
  });

  it('changes the hash when the generator version changes', () => {
    const a = generateWorld({ seed: 'seed-1', radius: 12, worldgenVersion: '1' });
    const b = generateWorld({ seed: 'seed-1', radius: 12, worldgenVersion: '2' });
    expect(b.hash).not.toBe(a.hash);
  });

  it('fills exactly the hex disk', () => {
    const world = generateWorld({ seed: 'seed-1', radius: 12 });
    expect(world.cells).toHaveLength(469);
    for (const cell of world.cells) {
      expect(distance({ q: cell.q, r: cell.r }, { q: 0, r: 0 })).toBeLessThanOrEqual(12);
    }
  });

  it('keeps the starting cell passable', () => {
    const world = generateWorld({ seed: 'seed-1', radius: 12 });
    const start = world.cells.find((cell) => cell.q === 0 && cell.r === 0);
    expect(start?.terrain).toBe('plains');
    expect(start?.passable).toBe(true);
  });

  it('matches passability with the terrain table', () => {
    const world = generateWorld({ seed: 'seed-1', radius: 12 });
    const known: TerrainKind[] = ['plains', 'forest', 'hills', 'water', 'mountain'];
    for (const cell of world.cells) {
      expect(known).toContain(cell.terrain);
      expect(cell.passable).toBe(TERRAIN[cell.terrain].passable);
    }
  });

  it('matches the golden world hash', () => {
    const world = generateWorld({ seed: 'seed-1', radius: 12 });
    expect(world.hash).toBe('579072800354547de3ba25eb9ed4f05d1c989456b8316bc5cc1aeb6338a5ffda');
  });

  it('always offers at least one legal move from the start', () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const world = generateWorld({ seed: `start-${seed}`, radius: 12 });
      const neighbours = world.cells.filter(
        (cell) => distance({ q: cell.q, r: cell.r }, { q: 0, r: 0 }) === 1,
      );
      expect(neighbours.some((cell) => cell.passable)).toBe(true);
    }
  });

  it('generates the medium world without timing out', () => {
    const started = Date.now();
    const world = generateWorld({ seed: 'seed-medium', radius: 30 });
    expect(world.cells).toHaveLength(2_791);
    expect(Date.now() - started).toBeLessThan(1_000);
  });
});
