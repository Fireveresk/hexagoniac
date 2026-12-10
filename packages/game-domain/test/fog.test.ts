import { describe, expect, it } from 'vitest';

import { distance } from '../src/hex/index.js';
import {
  createExploredBitmap,
  exploreAround,
  isExplored,
  markExplored,
  MVP_SIGHT_RADIUS,
  projectFog,
} from '../src/server/fog.js';
import { generateWorld } from '../src/server/worldgen.js';

const world = generateWorld({ seed: 'fog-seed', radius: 12 });

describe('explored bitmap', () => {
  it('round-trips cells through the bitmap', () => {
    const bitmap = createExploredBitmap(12, [
      { q: 0, r: 0 },
      { q: 3, r: -2 },
    ]);
    expect(isExplored(bitmap, { q: 0, r: 0 }, 12)).toBe(true);
    expect(isExplored(bitmap, { q: 3, r: -2 }, 12)).toBe(true);
    expect(isExplored(bitmap, { q: 1, r: 1 }, 12)).toBe(false);
  });

  it('rejects cells outside the disk', () => {
    const bitmap = createExploredBitmap(12);
    expect(() => markExplored(bitmap, { q: 13, r: 0 }, 12)).toThrow();
  });
});

describe('fog projection', () => {
  it('shows only the sight radius on a fresh world', () => {
    const position = { q: 0, r: 0 };
    const projection = projectFog(world, {
      position,
      explored: createExploredBitmap(12),
    });

    expect(projection.extent).toEqual({ radius: 12 });
    expect(projection.cells).toHaveLength(19);
    expect(projection.cells.every((cell) => cell.state === 'visible')).toBe(true);
    expect(projection.cells.some((cell) => distance(cell.coord, position) > MVP_SIGHT_RADIUS)).toBe(
      false,
    );
  });

  it('never serializes unknown cells', () => {
    const projection = projectFog(world, {
      position: { q: 0, r: 0 },
      explored: createExploredBitmap(12),
    });
    const far = world.cells.find((cell) => distance({ q: cell.q, r: cell.r }, { q: 0, r: 0 }) > 5);
    expect(far).toBeDefined();
    const keys = new Set(projection.cells.map((cell) => `${cell.coord.q},${cell.coord.r}`));
    expect(keys.has(`${far?.q},${far?.r}`)).toBe(false);
  });

  it('keeps explored cells after the player moves away', () => {
    const explored = createExploredBitmap(12);
    exploreAround(explored, { q: 0, r: 0 }, 12);

    const projection = projectFog(world, {
      position: { q: 6, r: 0 },
      explored,
    });

    const origin = projection.cells.find((cell) => cell.coord.q === 0 && cell.coord.r === 0);
    expect(origin?.state).toBe('explored');
    const visible = projection.cells.filter((cell) => cell.state === 'visible');
    expect(visible).toHaveLength(19);
  });

  it('returns only passable adjacent legal moves inside the disk', () => {
    const projection = projectFog(world, {
      position: { q: 0, r: 0 },
      explored: createExploredBitmap(12),
    });
    expect(projection.legalMoves.length).toBeGreaterThan(0);
    for (const move of projection.legalMoves) {
      expect(distance(move, { q: 0, r: 0 })).toBe(1);
      const cell = world.cells.find((item) => item.q === move.q && item.r === move.r);
      expect(cell?.passable).toBe(true);
    }
  });

  it('clips visibility at the world edge', () => {
    const projection = projectFog(world, {
      position: { q: 12, r: 0 },
      explored: createExploredBitmap(12),
    });
    expect(projection.cells.length).toBeLessThan(19);
    for (const cell of projection.cells) {
      expect(distance(cell.coord, { q: 0, r: 0 })).toBeLessThanOrEqual(12);
    }
  });
});
