import { randomUUID } from 'node:crypto';

import { loadPackRegistry, loadScenarioPack, loadThemePack } from '@hexrealms/game-content';
import {
  AcceptQuestCommandSchema,
  BuyItemCommandSchema,
  ClaimQuestCommandSchema,
  CombatCommandSchema,
  CombatStartCommandSchema,
  CreateWorldCommandSchema,
  DungeonCombatStartCommandSchema,
  DungeonEnterCommandSchema,
  DungeonExitCommandSchema,
  DungeonLootCommandSchema,
  DungeonMoveCommandSchema,
  ENGINE_VERSION,
  EquipItemCommandSchema,
  EventResolveCommandSchema,
  LoginCommandSchema,
  MoveCommandSchema,
  PROTOCOL_VERSION,
  RecoverCommandSchema,
  RefreshCommandSchema,
  RegisterCommandSchema,
  RoamingCombatStartCommandSchema,
  UpdatePasswordCommandSchema,
  UseItemCommandSchema,
  UUID_PATTERN,
  WORLDGEN_VERSION,
} from '@hexrealms/game-contracts';
import Fastify, { type FastifyInstance, type FastifyRequest } from 'fastify';
import { z } from 'zod';

import { createLocalAuth, LOCAL_AUTH_TOKEN_TTL_SECONDS } from './auth/local.js';
import { readBearerToken, requireAuth } from './auth/middleware.js';
import { createSupabaseAuth } from './auth/supabase.js';
import { AuthFailure, type AuthPort, type AuthSessionResult } from './auth/types.js';
import {
  combatAction,
  getActiveCombat,
  getCombat,
  startCombat,
  startDungeonCombat,
  startRoamingCombat,
} from './combat.js';
import { type AppConfig, loadConfig } from './config.js';
import { createDatabase, type DatabaseHandle } from './db.js';
import { ApiError, sendError, sendOk } from './errors.js';
import { createRateLimiter } from './rate-limit.js';
import {
  acceptQuest,
  buyItem,
  claimQuest,
  configureWorldContent,
  createWorld,
  ensureUser,
  enterDungeon,
  equipItem,
  exitDungeon,
  getActiveDungeon,
  getInventory,
  getQuests,
  getShop,
  getWorldSnapshot,
  listWorlds,
  lootDungeon,
  moveInDungeon,
  moveInWorld,
  resolveEvent,
  useItem,
} from './worlds.js';

declare module 'fastify' {
  interface FastifyInstance {
    /** Точный реестр маршрутов для guard-тестов тумана. */
    routeRegistry: string[];
  }
}

export interface BuildAppOptions {
  readonly config: AppConfig;
  readonly auth?: AuthPort;
  /** false отключает pino (тесты). */
  readonly logger?: boolean;
  /** Дополнительные опции pino: поток для перехвата логов в тестах. */
  readonly loggerOptions?: { readonly stream?: NodeJS.WritableStream };
  readonly rateLimit?: { windowMs: number; max: number };
  /** Подмена БД в тестах; по умолчанию создаётся из конфигурации. */
  readonly database?: DatabaseHandle;
}

const devLoginSchema = z.object({ sub: z.string().min(1).max(128) }).strict();
const worldParamsSchema = z.object({ worldId: z.string().regex(UUID_PATTERN) }).strict();
const questParamsSchema = z
  .object({
    worldId: z.string().regex(UUID_PATTERN),
    questId: z.string().regex(/^[a-z0-9_]+$/),
  })
  .strict();
const combatParamsSchema = z.object({ combatId: z.string().regex(UUID_PATTERN) }).strict();
const eventParamsSchema = z
  .object({
    worldId: z.string().regex(UUID_PATTERN),
    eventId: z.string().regex(/^event:-?\d+,-?\d+$/),
  })
  .strict();

const PUBLIC_PATHS = new Set(['/health', '/ready']);

function authSubject(request: FastifyRequest): string {
  if (!request.auth) throw new ApiError('AUTH_REQUIRED', 401, 'Требуется авторизация');
  return request.auth.sub;
}

function validationError(error: z.ZodError): ApiError {
  return new ApiError('VALIDATION_FAILED', 422, 'Некорректные данные', {
    issues: error.issues.map((issue) => issue.message),
  });
}

function authError(error: unknown): ApiError {
  if (error instanceof AuthFailure) {
    if (error.reason === 'email_taken') return new ApiError('EMAIL_TAKEN', 409, error.message);
    if (error.reason === 'invalid_credentials') {
      return new ApiError('INVALID_CREDENTIALS', 401, error.message);
    }
    if (error.reason === 'invalid_request') {
      return new ApiError('VALIDATION_FAILED', 422, error.message);
    }
    return new ApiError('AUTH_REQUIRED', 401, error.message);
  }
  if (error instanceof ApiError) return error;
  return new ApiError('INTERNAL', 500, 'Внутренняя ошибка IdP');
}

function toSessionBody(session: AuthSessionResult) {
  return {
    accessToken: session.accessToken,
    tokenType: 'Bearer' as const,
    expiresInSeconds: session.expiresInSeconds,
    ...(session.refreshToken ? { refreshToken: session.refreshToken } : {}),
  };
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = options;
  const scenario = await loadScenarioPack(config.scenarioDir);
  await loadThemePack(config.themeDir);
  await loadPackRegistry(config.packRegistry);
  configureWorldContent({
    events: {
      chancePerMille: scenario.manifest.parameters.events.chancePerMille,
      weights: {
        ...scenario.manifest.parameters.events.weights,
        shrine: scenario.manifest.parameters.events.weights.shrine ?? 0,
        ambush: scenario.manifest.parameters.events.weights.ambush ?? 0,
      },
    },
    rewards: scenario.manifest.parameters.rewards,
    dungeon: scenario.manifest.parameters.dungeon,
    worldRadius: scenario.manifest.parameters.world.radius,
  });

  const auth =
    options.auth ??
    (config.authMode === 'local'
      ? await createLocalAuth()
      : createSupabaseAuth({
          baseUrl: requireSupabaseUrl(config),
          anonKey: requireSupabaseAnonKey(config),
        }));

  const app = Fastify({
    bodyLimit: config.bodyLimitBytes,
    trustProxy: config.nodeEnv === 'production',
    logger:
      options.logger === false
        ? false
        : { level: config.logLevel, ...(options.loggerOptions ?? {}) },
    genReqId: () => randomUUID(),
  });

  app.decorateRequest('auth', null);

  const routeRegistry: string[] = [];
  app.addHook('onRoute', (route) => {
    if (route.method !== 'HEAD') routeRegistry.push(`${route.method} ${route.url}`);
  });

  const database =
    options.database ??
    (await createDatabase({
      ...(config.databaseUrl ? { databaseUrl: config.databaseUrl } : {}),
      ...(config.nodeEnv === 'test' ? { memory: true } : { directory: config.databaseDir }),
    }));
  app.addHook('onClose', async () => {
    await database.close();
  });

  const limiter = createRateLimiter(
    options.rateLimit ?? { windowMs: 60_000, max: config.rateLimitMax },
  );
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });

  app.addHook('onRequest', async (request, reply) => {
    const path = request.url.split('?')[0] ?? request.url;
    if (PUBLIC_PATHS.has(path)) return;
    if (!limiter.consume(request.ip)) {
      reply.header('retry-after', '60');
      throw new ApiError('RATE_LIMITED', 429, 'Слишком много запросов');
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof ApiError) {
      return sendError(reply, request.id, error);
    }
    const fastifyError = error as { statusCode?: number; code?: string };
    if (fastifyError.statusCode === 413 || fastifyError.code === 'FST_ERR_CTP_BODY_TOO_LARGE') {
      return sendError(
        reply,
        request.id,
        new ApiError('VALIDATION_FAILED', 413, 'Слишком большое тело запроса'),
      );
    }
    if (fastifyError.statusCode === 400 || fastifyError.code === 'FST_ERR_CTP_INVALID_JSON_BODY') {
      return sendError(
        reply,
        request.id,
        new ApiError('VALIDATION_FAILED', 400, 'Некорректный JSON'),
      );
    }
    request.log.error({ err: error }, 'unhandled error');
    return sendError(reply, request.id, new ApiError('INTERNAL', 500, 'Внутренняя ошибка'));
  });

  app.setNotFoundHandler((request, reply) =>
    sendError(reply, request.id, new ApiError('NOT_FOUND', 404, 'Маршрут не найден')),
  );

  app.get('/health', async (request, reply) =>
    sendOk(reply, request.id, {
      status: 'ok',
      uptimeSeconds: Math.floor(process.uptime()),
    }),
  );

  app.get('/ready', async (request, reply) =>
    sendOk(reply, request.id, {
      status: 'ready',
      authMode: auth.mode,
      protocolVersion: PROTOCOL_VERSION,
    }),
  );

  app.get('/meta', async (request, reply) =>
    sendOk(reply, request.id, {
      protocolVersion: PROTOCOL_VERSION,
      engineVersion: ENGINE_VERSION,
      worldgenVersion: WORLDGEN_VERSION,
      authMode: auth.mode,
      packs: [],
    }),
  );

  if (auth.mode === 'local' && auth.issueDevToken) {
    const issueDevToken = auth.issueDevToken.bind(auth);
    app.post('/auth/dev-login', async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток входа');
      }
      const parsed = devLoginSchema.safeParse(request.body);
      if (!parsed.success) {
        throw new ApiError('VALIDATION_FAILED', 422, 'Некорректное тело запроса', {
          issues: parsed.error.issues.map((issue) => issue.message),
        });
      }
      const token = await issueDevToken(parsed.data.sub);
      return sendOk(reply, request.id, {
        token,
        tokenType: 'Bearer',
        expiresInSeconds: LOCAL_AUTH_TOKEN_TTL_SECONDS,
      });
    });

    // JWKS остаётся «сырым» документом: этого ожидают стандартные потребители ключей.
    app.get('/auth/jwks', async () => auth.jwks());
  }

  const authed = { preHandler: requireAuth(auth) };

  if (auth.signUp && auth.signIn && auth.refresh) {
    const signUp = auth.signUp.bind(auth);
    const signIn = auth.signIn.bind(auth);
    const refresh = auth.refresh.bind(auth);

    app.post('/auth/register', async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток регистрации');
      }
      const parsed = RegisterCommandSchema.safeParse(request.body);
      if (!parsed.success) throw validationError(parsed.error);
      try {
        return sendOk(reply, request.id, toSessionBody(await signUp(parsed.data)));
      } catch (error) {
        throw authError(error);
      }
    });

    app.post('/auth/login', async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток входа');
      }
      const parsed = LoginCommandSchema.safeParse(request.body);
      if (!parsed.success) throw validationError(parsed.error);
      try {
        return sendOk(reply, request.id, toSessionBody(await signIn(parsed.data)));
      } catch (error) {
        throw authError(error);
      }
    });

    app.post('/auth/refresh', async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток обновления сессии');
      }
      const parsed = RefreshCommandSchema.safeParse(request.body);
      if (!parsed.success) throw validationError(parsed.error);
      try {
        return sendOk(reply, request.id, toSessionBody(await refresh(parsed.data.refreshToken)));
      } catch (error) {
        throw authError(error);
      }
    });
  }

  if (auth.recover) {
    const recover = auth.recover.bind(auth);
    app.post('/auth/recover', async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток восстановления');
      }
      const parsed = RecoverCommandSchema.safeParse(request.body);
      if (!parsed.success) throw validationError(parsed.error);
      try {
        await recover(
          parsed.data.email,
          config.publicAppUrl
            ? `${config.publicAppUrl.replace(/\/+$/, '')}/reset-password`
            : undefined,
        );
      } catch (error) {
        // Не раскрываем, зарегистрирована ли почта.
        request.log.warn({ err: error }, 'recover request failed');
      }
      return sendOk(reply, request.id, { sent: true as const });
    });
  }

  if (auth.updatePassword) {
    const updatePassword = auth.updatePassword.bind(auth);
    app.post('/auth/password', authed, async (request, reply) => {
      if (!authLimiter.consume(request.ip)) {
        reply.header('retry-after', '60');
        throw new ApiError('RATE_LIMITED', 429, 'Слишком много попыток смены пароля');
      }
      const parsed = UpdatePasswordCommandSchema.safeParse(request.body);
      if (!parsed.success) throw validationError(parsed.error);
      const token = readBearerToken(request.headers.authorization);
      try {
        await updatePassword(token, parsed.data.password);
      } catch (error) {
        throw authError(error);
      }
      return sendOk(reply, request.id, { updated: true as const });
    });
  }

  app.post('/auth/logout', authed, async (request, reply) => {
    const token = readBearerToken(request.headers.authorization);
    try {
      await auth.signOut?.(token);
    } catch (error) {
      throw authError(error);
    }
    return sendOk(reply, request.id, { accepted: true as const });
  });

  app.get('/me', authed, async (request, reply) => {
    if (!request.auth) {
      throw new ApiError('AUTH_REQUIRED', 401, 'Требуется авторизация');
    }
    return sendOk(reply, request.id, { sub: request.auth.sub, mode: request.auth.mode });
  });

  app.post('/worlds', authed, async (request, reply) => {
    const parsed = CreateWorldCommandSchema.safeParse(request.body);
    if (!parsed.success) throw validationError(parsed.error);
    const user = await ensureUser(database.db, authSubject(request));
    const snapshot = await createWorld(database.db, user, parsed.data.commandId);
    return sendOk(reply, request.id, snapshot);
  });

  app.get('/worlds', authed, async (request, reply) => {
    const user = await ensureUser(database.db, authSubject(request));
    const list = await listWorlds(database.db, user.id);
    return sendOk(reply, request.id, { worlds: list });
  });

  app.get('/worlds/:worldId', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const snapshot = await getWorldSnapshot(database.db, user.id, params.data.worldId);
    return sendOk(reply, request.id, snapshot);
  });

  app.post('/worlds/:worldId/move', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = MoveCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const snapshot = await moveInWorld(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, snapshot);
  });

  app.post('/worlds/:worldId/equipment/equip', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = EquipItemCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const snapshot = await equipItem(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, snapshot);
  });

  app.post('/worlds/:worldId/events/:eventId/resolve', authed, async (request, reply) => {
    const params = eventParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = EventResolveCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await resolveEvent(
      database.db,
      user,
      params.data.worldId,
      params.data.eventId,
      body.data,
    );
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/dungeons/enter', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = DungeonEnterCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await enterDungeon(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/dungeons/exit', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = DungeonExitCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await exitDungeon(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/dungeons/move', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = DungeonMoveCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await moveInDungeon(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/dungeons/loot', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = DungeonLootCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await lootDungeon(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.get('/worlds/:worldId/dungeons/active', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getActiveDungeon(database.db, user.id, params.data.worldId);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/dungeons/combat/start', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = DungeonCombatStartCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await startDungeonCombat(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.get('/worlds/:worldId/inventory', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getInventory(database.db, user.id, params.data.worldId);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/inventory/use', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = UseItemCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await useItem(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.get('/worlds/:worldId/shop', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getShop(database.db, user.id, params.data.worldId);
    return sendOk(reply, request.id, result);
  });

  app.get('/worlds/:worldId/quests', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getQuests(database.db, user.id, params.data.worldId);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/quests/:questId/claim', authed, async (request, reply) => {
    const params = questParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = ClaimQuestCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await claimQuest(
      database.db,
      user,
      params.data.worldId,
      params.data.questId,
      body.data,
    );
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/quests/:questId/accept', authed, async (request, reply) => {
    const params = questParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = AcceptQuestCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await acceptQuest(
      database.db,
      user,
      params.data.worldId,
      params.data.questId,
      body.data,
    );
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/shop/buy', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = BuyItemCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await buyItem(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/combat/start', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = CombatStartCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await startCombat(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/worlds/:worldId/roaming/combat/start', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = RoamingCombatStartCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await startRoamingCombat(database.db, user, params.data.worldId, body.data);
    return sendOk(reply, request.id, result);
  });

  app.post('/combat/:combatId/action', authed, async (request, reply) => {
    const params = combatParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const body = CombatCommandSchema.safeParse(request.body);
    if (!body.success) throw validationError(body.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await combatAction(
      database.db,
      user,
      params.data.combatId,
      body.data,
      config.combatTtlMinutes,
    );
    return sendOk(reply, request.id, result);
  });

  app.get('/combat/:combatId', authed, async (request, reply) => {
    const params = combatParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getCombat(
      database.db,
      user,
      params.data.combatId,
      config.combatTtlMinutes,
    );
    return sendOk(reply, request.id, result);
  });

  app.get('/worlds/:worldId/combat/active', authed, async (request, reply) => {
    const params = worldParamsSchema.safeParse(request.params);
    if (!params.success) throw validationError(params.error);
    const user = await ensureUser(database.db, authSubject(request));
    const result = await getActiveCombat(
      database.db,
      user,
      params.data.worldId,
      config.combatTtlMinutes,
    );
    return sendOk(reply, request.id, result);
  });

  app.decorate('routeRegistry', routeRegistry);

  return app;
}

function requireSupabaseUrl(config: AppConfig): string {
  if (!config.supabaseUrl) {
    throw new Error('SUPABASE_URL обязателен при AUTH_MODE=supabase');
  }
  return config.supabaseUrl;
}

function requireSupabaseAnonKey(config: AppConfig): string {
  if (!config.supabaseAnonKey) {
    throw new Error('SUPABASE_ANON_KEY обязателен при AUTH_MODE=supabase');
  }
  return config.supabaseAnonKey;
}

/** Удобная точка входа для тестов и скриптов. */
export async function buildAppFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): Promise<FastifyInstance> {
  return buildApp({ config: loadConfig(env) });
}
