import { createStream } from '../random/streams.js';

export type DungeonRoomKind = 'entrance' | 'normal' | 'chest' | 'boss';

export interface DungeonRoom {
  readonly id: number;
  readonly kind: DungeonRoomKind;
  readonly connections: readonly number[];
  readonly monsters: number;
  readonly cleared: boolean;
  readonly chestLooted: boolean;
}

export interface DungeonDefinition {
  readonly rooms: readonly DungeonRoom[];
}

export interface DungeonState extends DungeonDefinition {
  readonly currentRoomId: number;
}

export interface DungeonRules {
  readonly minRooms: number;
  readonly maxRooms: number;
  readonly chestCount: number;
}

export const DEFAULT_DUNGEON_RULES: DungeonRules = {
  minRooms: 6,
  maxRooms: 9,
  chestCount: 2,
};

/**
 * Детерминированная планировка подземелья от (seed, worldgenVersion, dungeonKey).
 * Граф — дерево: все комнаты достижимы от входа.
 */
export function generateDungeon(
  seed: string,
  worldgenVersion: string,
  dungeonKey: string,
  rules: DungeonRules = DEFAULT_DUNGEON_RULES,
): DungeonDefinition {
  const rng = createStream(seed, worldgenVersion, 'dungeon', dungeonKey);
  const roomCount = rng.nextInt(rules.minRooms, rules.maxRooms);

  type MutableRoom = {
    id: number;
    kind: DungeonRoomKind;
    connections: number[];
    monsters: number;
    cleared: boolean;
    chestLooted: boolean;
  };

  const rooms: MutableRoom[] = Array.from({ length: roomCount }, (_, id) => ({
    id,
    kind: 'normal',
    connections: [],
    monsters: 0,
    cleared: false,
    chestLooted: false,
  }));

  const entrance = rooms[0];
  const boss = rooms[roomCount - 1];
  if (!entrance || !boss) throw new Error('Пустое подземелье');
  entrance.kind = 'entrance';
  boss.kind = 'boss';

  for (let id = 1; id < roomCount; id += 1) {
    const parent = rng.nextInt(0, id - 1);
    rooms[parent]?.connections.push(id);
    rooms[id]?.connections.push(parent);
  }

  const leaves = rooms.filter(
    (room) => room.kind === 'normal' && room.connections.length === 1 && room.id !== roomCount - 1,
  );
  const chestCount = Math.min(rules.chestCount, leaves.length);
  for (let index = 0; index < chestCount; index += 1) {
    const pick = rng.pick(leaves);
    pick.kind = 'chest';
    const remaining = leaves.filter((room) => room !== pick);
    leaves.length = 0;
    leaves.push(...remaining);
  }

  for (const room of rooms) {
    if (room.kind === 'entrance') room.monsters = 0;
    else if (room.kind === 'boss') room.monsters = 3;
    else if (room.kind === 'chest') room.monsters = 1;
    else room.monsters = rng.nextInt(1, 3);
  }

  return { rooms };
}

export function createDungeonState(definition: DungeonDefinition): DungeonState {
  return { rooms: definition.rooms, currentRoomId: 0 };
}
