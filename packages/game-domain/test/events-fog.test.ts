import { describe, expect, it } from 'vitest';

import { distance } from '../src/hex/index.js';
import { placeEvents } from '../src/server/events.js';
import { createExploredBitmap, exploreAround, projectFog } from '../src/server/fog.js';
import { generateWorld } from '../src/server/worldgen.js';

const world = generateWorld({ seed: 'events-fog', radius: 12 });
const events = placeEvents(world, 'events-fog');

describe('events and fog', () => {
  it('reveals only events on known cells', () => {
    const projection = projectFog(world, {
      position: { q: 0, r: 0 },
      explored: createExploredBitmap(12),
      events,
    });

    for (const cell of projection.cells) {
      if (cell.eventId) {
        expect(distance(cell.coord, { q: 0, r: 0 })).toBeLessThanOrEqual(2);
        expect(events.get(`${cell.coord.q},${cell.coord.r}`)?.id).toBe(cell.eventId);
      }
    }
  });

  it('does not reveal an event on an unknown far cell', () => {
    const hidden = [...events.entries()].find(([key]) => {
      const [q, r] = key.split(',').map(Number);
      return distance({ q: q ?? 0, r: r ?? 0 }, { q: 0, r: 0 }) > 5;
    });
    expect(hidden).toBeDefined();

    const projection = projectFog(world, {
      position: { q: 0, r: 0 },
      explored: createExploredBitmap(12),
      events,
    });

    const [key, placement] = hidden ?? ['', undefined];
    const visibleIds = new Set(projection.cells.map((cell) => cell.eventId));
    expect(visibleIds.has(placement?.id)).toBe(false);
    expect(key).not.toBe('');
  });

  it('keeps explored events after moving away', () => {
    const explored = createExploredBitmap(12);
    exploreAround(explored, { q: 0, r: 0 }, 12);

    const projection = projectFog(world, {
      position: { q: 6, r: 0 },
      explored,
      events,
    });

    const knownEvent = [...events.values()].find((placement) => {
      const [q, r] = placement.id.replace('event:', '').split(',').map(Number);
      return distance({ q: q ?? 0, r: r ?? 0 }, { q: 0, r: 0 }) <= 2;
    });

    if (knownEvent) {
      expect(projection.cells.some((cell) => cell.eventId === knownEvent.id)).toBe(true);
    }
  });
});
