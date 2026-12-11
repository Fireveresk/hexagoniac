import { describe, expect, it } from 'vitest';

import {
  clearDungeonRoom,
  createDungeonState,
  DungeonError,
  generateDungeon,
  lootDungeonChest,
  moveDungeon,
  resetDungeonToEntrance,
} from '../src/server/dungeons.js';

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
    expect(definition.rooms.at(-1)?.monsters).toBe(1);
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

  it('moves only to connected rooms', () => {
    const state = createDungeonState(definition);
    const next = state.rooms[0]?.connections[0];
    if (next === undefined) throw new Error('нет соединений');
    expect(moveDungeon(state, next).currentRoomId).toBe(next);
    const disconnected = state.rooms.find((room) => !state.rooms[0]?.connections.includes(room.id));
    if (disconnected) {
      expect(() => moveDungeon(state, disconnected.id)).toThrow(DungeonError);
    }
  });

  it('loots a chest once in the current room', () => {
    const base = createDungeonState(definition);
    const chest = base.rooms.find((room) => room.kind === 'chest');
    if (!chest) throw new Error('нет сундука');
    const inChest = { ...base, currentRoomId: chest.id };
    const looted = lootDungeonChest(inChest, chest.id);
    expect(looted.rooms.find((room) => room.id === chest.id)?.chestLooted).toBe(true);
    expect(() => lootDungeonChest(looted, chest.id)).toThrow(DungeonError);
  });

  it('clears a monster room and can reset to entrance', () => {
    const state = createDungeonState(definition);
    const room = state.rooms.find((item) => item.monsters > 0 && !item.cleared);
    if (!room) throw new Error('нет комнаты с монстрами');
    const cleared = clearDungeonRoom({ ...state, currentRoomId: room.id }, room.id);
    expect(cleared.rooms.find((item) => item.id === room.id)?.cleared).toBe(true);
    expect(resetDungeonToEntrance(cleared).currentRoomId).toBe(0);
  });

  it('marks the dungeon completed after the boss is cleared', () => {
    const state = createDungeonState(definition);
    const boss = state.rooms.at(-1);
    if (!boss) throw new Error('нет босса');
    const cleared = clearDungeonRoom({ ...state, currentRoomId: boss.id }, boss.id);
    expect(cleared.completed).toBe(true);
    expect(cleared.rooms.at(-1)?.monsters).toBe(0);
  });
});
