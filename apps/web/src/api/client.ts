import {
  type AcceptQuestCommand,
  ActiveCombatResultSchema,
  ActiveDungeonResultSchema,
  type AuthSession,
  AuthSessionSchema,
  type BuyItemCommand,
  type ClaimQuestCommand,
  type CombatCommand,
  type CombatResult,
  CombatResultSchema,
  type CombatSnapshot,
  type CombatStartCommand,
  DevLoginResultSchema,
  type DungeonCombatStartCommand,
  type DungeonEnterCommand,
  type DungeonExitCommand,
  type DungeonLootCommand,
  type DungeonLootResult,
  DungeonLootResultSchema,
  type DungeonMoveCommand,
  type DungeonSnapshot,
  type DungeonTransitionResult,
  DungeonTransitionResultSchema,
  type EquipItemCommand,
  type ErrorCode,
  ErrorEnvelopeSchema,
  type EventResolveCommand,
  type EventResolveResult,
  EventResolveResultSchema,
  HealthSchema,
  type InventoryResult,
  InventoryResultSchema,
  MeSchema,
  MetaSchema,
  type MoveCommand,
  type QuestAcceptResult,
  QuestAcceptResultSchema,
  type QuestClaimResult,
  QuestClaimResultSchema,
  type QuestListResult,
  QuestListResultSchema,
  type RoamingCombatStartCommand,
  type ShopBuyResult,
  ShopBuyResultSchema,
  type ShopCatalog,
  ShopCatalogSchema,
  successEnvelopeSchema,
  type UseItemCommand,
  type WorldListResult,
  WorldListResultSchema,
  type WorldSnapshot,
  WorldSnapshotSchema,
} from '@hexrealms/game-contracts';
import type { ZodType } from 'zod';
import { z } from 'zod';

import { env } from '../env';

export type ClientErrorCode = ErrorCode | 'NETWORK' | 'INVALID_RESPONSE';

export class ApiClientError extends Error {
  readonly code: ClientErrorCode;
  readonly status: number;

  constructor(code: ClientErrorCode, status: number, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.code = code;
    this.status = status;
  }
}

export interface ApiClientOptions {
  readonly baseUrl: string;
  readonly getToken?: () => string | null;
  /** Подмена fetch в тестах. */
  readonly fetchImpl?: typeof fetch;
}

export interface ApiClient {
  health(): Promise<{ status: 'ok'; uptimeSeconds: number }>;
  meta(): Promise<{
    protocolVersion: string;
    engineVersion: string;
    worldgenVersion: string;
    authMode: 'local' | 'supabase';
    packs: string[];
  }>;
  me(): Promise<{ sub: string; mode: 'local' | 'supabase' }>;
  devLogin(sub: string): Promise<{ token: string; tokenType: 'Bearer'; expiresInSeconds: number }>;
  register(email: string, password: string): Promise<AuthSession>;
  login(email: string, password: string): Promise<AuthSession>;
  refresh(refreshToken: string): Promise<AuthSession>;
  recover(email: string): Promise<{ sent: true }>;
  updatePassword(password: string, accessToken?: string): Promise<{ updated: true }>;
  logout(): Promise<void>;
  createWorld(commandId: string): Promise<WorldSnapshot>;
  listWorlds(): Promise<WorldListResult>;
  getWorld(worldId: string): Promise<WorldSnapshot>;
  move(worldId: string, command: MoveCommand): Promise<WorldSnapshot>;
  resolveEvent(
    worldId: string,
    eventId: string,
    command: EventResolveCommand,
  ): Promise<EventResolveResult>;
  getActiveDungeon(worldId: string): Promise<{ dungeon: DungeonSnapshot | null }>;
  getInventory(worldId: string): Promise<InventoryResult>;
  useItem(worldId: string, command: UseItemCommand): Promise<WorldSnapshot>;
  getShop(worldId: string): Promise<ShopCatalog>;
  buyItem(worldId: string, command: BuyItemCommand): Promise<ShopBuyResult>;
  getQuests(worldId: string): Promise<QuestListResult>;
  acceptQuest(
    worldId: string,
    questId: string,
    command: AcceptQuestCommand,
  ): Promise<QuestAcceptResult>;
  claimQuest(
    worldId: string,
    questId: string,
    command: ClaimQuestCommand,
  ): Promise<QuestClaimResult>;
  getActiveCombat(worldId: string): Promise<{ combat: CombatSnapshot | null }>;
  startCombat(worldId: string, command: CombatStartCommand): Promise<CombatResult>;
  startDungeonCombat(worldId: string, command: DungeonCombatStartCommand): Promise<CombatResult>;
  startRoamingCombat(worldId: string, command: RoamingCombatStartCommand): Promise<CombatResult>;
  combatAction(combatId: string, command: CombatCommand): Promise<CombatResult>;
  equipItem(worldId: string, command: EquipItemCommand): Promise<WorldSnapshot>;
  enterDungeon(worldId: string, command: DungeonEnterCommand): Promise<DungeonTransitionResult>;
  moveInDungeon(worldId: string, command: DungeonMoveCommand): Promise<DungeonTransitionResult>;
  lootDungeon(worldId: string, command: DungeonLootCommand): Promise<DungeonLootResult>;
  exitDungeon(worldId: string, command: DungeonExitCommand): Promise<DungeonTransitionResult>;
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const sentSchema = z.object({ sent: z.literal(true) }).strict();
  const updatedSchema = z.object({ updated: z.literal(true) }).strict();
  const acceptedSchema = z.object({ accepted: z.literal(true) }).strict();

  async function request<T>(
    path: string,
    schema: ZodType<T>,
    init?: RequestInit,
    tokenOverride?: string | null,
  ): Promise<T> {
    const headers = new Headers(init?.headers);
    headers.set('accept', 'application/json');
    if (init?.body !== undefined) headers.set('content-type', 'application/json');

    const token = tokenOverride !== undefined ? tokenOverride : (options.getToken?.() ?? null);
    if (token) headers.set('authorization', `Bearer ${token}`);

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, { ...init, headers });
    } catch {
      throw new ApiClientError('NETWORK', 0, 'Сеть недоступна');
    }

    const payload: unknown = await response.json().catch(() => null);

    if (!response.ok) {
      const parsed = ErrorEnvelopeSchema.safeParse(payload);
      if (parsed.success) {
        throw new ApiClientError(
          parsed.data.error.code,
          response.status,
          parsed.data.error.message,
        );
      }
      throw new ApiClientError('INVALID_RESPONSE', response.status, 'Некорректный ответ сервера');
    }

    const parsed = successEnvelopeSchema(schema).safeParse(payload);
    if (!parsed.success) {
      throw new ApiClientError('INVALID_RESPONSE', response.status, 'Некорректный конверт ответа');
    }
    return parsed.data.data;
  }

  return {
    health: () => request('/health', HealthSchema),
    meta: () => request('/meta', MetaSchema),
    me: () => request('/me', MeSchema),
    devLogin: (sub: string) =>
      request('/auth/dev-login', DevLoginResultSchema, {
        method: 'POST',
        body: JSON.stringify({ sub }),
      }),
    register: (email, password) =>
      request('/auth/register', AuthSessionSchema, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    login: (email, password) =>
      request('/auth/login', AuthSessionSchema, {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    refresh: (refreshToken) =>
      request(
        '/auth/refresh',
        AuthSessionSchema,
        {
          method: 'POST',
          body: JSON.stringify({ refreshToken }),
        },
        null,
      ),
    recover: (email) =>
      request('/auth/recover', sentSchema, {
        method: 'POST',
        body: JSON.stringify({ email }),
      }),
    updatePassword: (password, accessToken) =>
      request(
        '/auth/password',
        updatedSchema,
        { method: 'POST', body: JSON.stringify({ password }) },
        accessToken,
      ),
    logout: async () => {
      await request('/auth/logout', acceptedSchema, { method: 'POST' });
    },
    createWorld: (commandId: string) =>
      request('/worlds', WorldSnapshotSchema, {
        method: 'POST',
        body: JSON.stringify({ commandId }),
      }),
    listWorlds: () => request('/worlds', WorldListResultSchema),
    getWorld: (worldId: string) =>
      request(`/worlds/${encodeURIComponent(worldId)}`, WorldSnapshotSchema),
    move: (worldId: string, command: MoveCommand) =>
      request(`/worlds/${encodeURIComponent(worldId)}/move`, WorldSnapshotSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    resolveEvent: (worldId, eventId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/events/${encodeURIComponent(eventId)}/resolve`,
        EventResolveResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
    getActiveDungeon: (worldId) =>
      request(`/worlds/${encodeURIComponent(worldId)}/dungeons/active`, ActiveDungeonResultSchema),
    getInventory: (worldId) =>
      request(`/worlds/${encodeURIComponent(worldId)}/inventory`, InventoryResultSchema),
    useItem: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/inventory/use`, WorldSnapshotSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    getShop: (worldId) => request(`/worlds/${encodeURIComponent(worldId)}/shop`, ShopCatalogSchema),
    buyItem: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/shop/buy`, ShopBuyResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    getQuests: (worldId) =>
      request(`/worlds/${encodeURIComponent(worldId)}/quests`, QuestListResultSchema),
    acceptQuest: (worldId, questId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/quests/${encodeURIComponent(questId)}/accept`,
        QuestAcceptResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
    claimQuest: (worldId, questId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/quests/${encodeURIComponent(questId)}/claim`,
        QuestClaimResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
    getActiveCombat: (worldId) =>
      request(`/worlds/${encodeURIComponent(worldId)}/combat/active`, ActiveCombatResultSchema),
    startCombat: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/combat/start`, CombatResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    startDungeonCombat: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/dungeons/combat/start`, CombatResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    startRoamingCombat: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/roaming/combat/start`, CombatResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    combatAction: (combatId, command) =>
      request(`/combat/${encodeURIComponent(combatId)}/action`, CombatResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    equipItem: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/equipment/equip`, WorldSnapshotSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    enterDungeon: (worldId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/dungeons/enter`,
        DungeonTransitionResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
    moveInDungeon: (worldId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/dungeons/move`,
        DungeonTransitionResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
    lootDungeon: (worldId, command) =>
      request(`/worlds/${encodeURIComponent(worldId)}/dungeons/loot`, DungeonLootResultSchema, {
        method: 'POST',
        body: JSON.stringify(command),
      }),
    exitDungeon: (worldId, command) =>
      request(
        `/worlds/${encodeURIComponent(worldId)}/dungeons/exit`,
        DungeonTransitionResultSchema,
        { method: 'POST', body: JSON.stringify(command) },
      ),
  };
}

/** Клиент по умолчанию использует адрес API из окружения. */
export function createDefaultApiClient(getToken: () => string | null): ApiClient {
  return createApiClient({ baseUrl: env.apiUrl, getToken });
}
