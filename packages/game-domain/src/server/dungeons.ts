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
  readonly completed: boolean;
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
    else room.monsters = 1;
  }

  return { rooms };
}

export function createDungeonState(definition: DungeonDefinition): DungeonState {
  return { rooms: definition.rooms, currentRoomId: 0, completed: false };
}

export type DungeonErrorReason =
  | 'room_not_found'
  | 'not_connected'
  | 'not_current_room'
  | 'not_chest'
  | 'no_monsters'
  | 'already_looted'
  | 'already_cleared';

export class DungeonError extends Error {
  readonly reason: DungeonErrorReason;

  constructor(reason: DungeonErrorReason, message: string) {
    super(message);
    this.name = 'DungeonError';
    this.reason = reason;
  }
}

function roomOrThrow(state: DungeonState, roomId: number): DungeonRoom {
  const room = state.rooms.find((item) => item.id === roomId);
  if (!room) throw new DungeonError('room_not_found', 'Комната не найдена');
  return room;
}

/** Перемещение только по соединению текущей комнаты. */
export function moveDungeon(state: DungeonState, roomId: number): DungeonState {
  const current = roomOrThrow(state, state.currentRoomId);
  const target = roomOrThrow(state, roomId);
  if (!current.connections.includes(target.id)) {
    throw new DungeonError('not_connected', 'Комната не соединена с текущей');
  }
  return { ...state, currentRoomId: target.id };
}

/** Сундук можно открыть только в текущей комнате и только один раз. */
export function lootDungeonChest(state: DungeonState, roomId: number): DungeonState {
  const room = roomOrThrow(state, roomId);
  if (room.id !== state.currentRoomId) {
    throw new DungeonError('not_current_room', 'Сундук не в текущей комнате');
  }
  if (room.kind !== 'chest' || room.chestLooted) {
    throw new DungeonError(
      room.chestLooted ? 'already_looted' : 'not_chest',
      room.chestLooted ? 'Сундук уже открыт' : 'В комнате нет сундука',
    );
  }
  return {
    ...state,
    rooms: state.rooms.map((item) => (item.id === room.id ? { ...item, chestLooted: true } : item)),
  };
}

/** Бой в комнате: после победы комната считается зачищенной. */
export function clearDungeonRoom(state: DungeonState, roomId: number): DungeonState {
  const room = roomOrThrow(state, roomId);
  if (room.monsters === 0 || room.cleared) {
    throw new DungeonError(
      room.cleared ? 'already_cleared' : 'no_monsters',
      room.cleared ? 'Комната уже зачищена' : 'В комнате нет монстров',
    );
  }
  return {
    ...state,
    rooms: state.rooms.map((item) =>
      item.id === room.id ? { ...item, cleared: true, monsters: 0 } : item,
    ),
    completed: state.completed || room.kind === 'boss',
  };
}

export function resetDungeonToEntrance(state: DungeonState): DungeonState {
  return { ...state, currentRoomId: 0 };
}
