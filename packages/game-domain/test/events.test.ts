import { describe, expect, it } from 'vitest';

import { distance } from '../src/hex/index.js';
import { EVENT_TABLE, eventAt, placeEvents } from '../src/server/events.js';
import { generateWorld } from '../src/server/worldgen.js';

const world = generateWorld({ seed: 'events-seed', radius: 12 });

describe('event placement', () => {
  it('is deterministic for the same seed', () => {
    const a = placeEvents(world, 'events-seed');
    const b = placeEvents(world, 'events-seed');
    expect([...a.entries()]).toEqual([...b.entries()]);
  });

  it('changes with the seed', () => {
    const a = placeEvents(world, 'events-seed');
    const b = placeEvents(world, 'events-seed-2');
    expect([...a.keys()]).not.toEqual([...b.keys()]);
  });

  it('places a plausible number of events for a small world', () => {
    const events = placeEvents(world, 'events-seed');
    expect(events.size).toBeGreaterThan(15);
    expect(events.size).toBeLessThan(90);
  });

  it('never places events on impassable cells or the starting cell', () => {
    for (const cell of world.cells) {
      const placement = eventAt('events-seed', world.worldgenVersion, cell, cell.passable);
      if (!cell.passable || (cell.q === 0 && cell.r === 0)) {
        expect(placement).toBeNull();
      }
    }
  });

  it('uses only known event kinds and stable ids', () => {
    const kinds = new Set(EVENT_TABLE.map((entry) => entry.kind));
    for (const [key, placement] of placeEvents(world, 'events-seed')) {
      expect(kinds.has(placement.kind)).toBe(true);
      expect(placement.id).toBe(`event:${key}`);
    }
  });

  it('keeps events inside the disk', () => {
    for (const key of placeEvents(world, 'events-seed').keys()) {
      const [q, r] = key.split(',').map(Number);
      expect(distance({ q: q ?? 0, r: r ?? 0 }, { q: 0, r: 0 })).toBeLessThanOrEqual(12);
    }
  });
});
