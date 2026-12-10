import { describe, expect, it } from 'vitest';

import { createDungeonState, generateDungeon } from '../src/server/dungeons.js';

const definition = generateDungeon('dungeon-seed', '1', 'event:3,4');

describe('dungeon generation', () => {
  it('is deterministic for the same key', () => {
    const again = generateDungeon('dungeon-seed', '1', 'event:3,4');
    expect(again).toEqual(definition);
  });

  it('changes for a different dungeon key', () => {
    const other = generateDungeon('dungeon-seed', '1', 'event:-2,5');
    expect(other).not.toEqual(definition);
  });

  it('has an entrance, a boss and 6-9 rooms', () => {
    expect(definition.rooms.length).toBeGreaterThanOrEqual(6);
    expect(definition.rooms.length).toBeLessThanOrEqual(9);
    expect(definition.rooms[0]?.kind).toBe('entrance');
    expect(definition.rooms.at(-1)?.kind).toBe('boss');
    expect(definition.rooms[0]?.monsters).toBe(0);
    expect(definition.rooms.at(-1)?.monsters).toBe(3);
  });

  it('keeps every room reachable from the entrance', () => {
    const visited = new Set<number>([0]);
    const queue = [0];
    while (queue.length > 0) {
      const id = queue.shift();
      if (id === undefined) break;
      for (const next of definition.rooms[id]?.connections ?? []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    expect(visited.size).toBe(definition.rooms.length);
  });

  it('places one or two chests off the main path', () => {
    const chests = definition.rooms.filter((room) => room.kind === 'chest');
    expect(chests.length).toBeGreaterThanOrEqual(1);
    expect(chests.length).toBeLessThanOrEqual(2);
    for (const chest of chests) expect(chest.chestLooted).toBe(false);
  });

  it('starts the player in the entrance room', () => {
    const state = createDungeonState(definition);
    expect(state.currentRoomId).toBe(0);
    expect(state.rooms).toBe(definition.rooms);
  });
});
