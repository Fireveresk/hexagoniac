/**
 * Forward-only SQL-миграции. Общие для PGlite (dev/CI) и Supabase Postgres (staging/production).
 * Добавление схемы — новая запись в конце массива, существующие не редактируются.
 */
export interface Migration {
  readonly id: string;
  readonly sql: string;
}

const INIT_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_sub text NOT NULL,
  display_name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_auth_sub_unique UNIQUE (auth_sub)
);

CREATE TABLE IF NOT EXISTS worlds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seed text NOT NULL,
  worldgen_version text NOT NULL,
  radius integer NOT NULL,
  revision bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS worlds_owner_idx ON worlds (owner_id);

CREATE TABLE IF NOT EXISTS world_players (
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position_q integer NOT NULL DEFAULT 0,
  position_r integer NOT NULL DEFAULT 0,
  explored bytea NOT NULL DEFAULT '\\x'::bytea,
  last_played_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (world_id, user_id)
);

CREATE TABLE IF NOT EXISTS characters (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL,
  level integer NOT NULL DEFAULT 1,
  xp integer NOT NULL DEFAULT 0,
  hp integer NOT NULL DEFAULT 10,
  max_hp integer NOT NULL DEFAULT 10,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS characters_world_user_idx ON characters (world_id, user_id);

CREATE TABLE IF NOT EXISTS world_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  event_key text NOT NULL,
  resolved_at timestamptz NOT NULL DEFAULT now(),
  payload jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE UNIQUE INDEX IF NOT EXISTS world_events_world_key_idx ON world_events (world_id, event_key);

CREATE TABLE IF NOT EXISTS dungeon_instances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dungeon_key text NOT NULL,
  entrance_q integer NOT NULL,
  entrance_r integer NOT NULL,
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS combat_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'created',
  state jsonb NOT NULL DEFAULT '{}'::jsonb,
  revision bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reward_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  combat_id uuid NOT NULL REFERENCES combat_sessions(id) ON DELETE CASCADE,
  xp integer NOT NULL DEFAULT 0,
  gold integer NOT NULL DEFAULT 0,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reward_grants_combat_unique UNIQUE (combat_id)
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  character_id uuid NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  item_key text NOT NULL,
  quantity integer NOT NULL DEFAULT 1,
  rarity text NOT NULL DEFAULT 'common',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_character_item_idx ON inventory_items (character_id, item_key);

CREATE TABLE IF NOT EXISTS command_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  command_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  command_type text NOT NULL,
  result jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS command_log_world_command_idx ON command_log (world_id, command_id);
`;

const WORLD_CREATIONS_SQL = `
CREATE TABLE IF NOT EXISTS world_creations (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  command_id uuid NOT NULL,
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, command_id)
);
`;

const CHARACTER_GOLD_SQL = `
ALTER TABLE characters ADD COLUMN IF NOT EXISTS gold integer NOT NULL DEFAULT 0;
`;

const DUNGEON_ACTIVE_SQL = `
CREATE UNIQUE INDEX IF NOT EXISTS dungeon_active_user_idx
  ON dungeon_instances (world_id, user_id)
  WHERE active;
`;

const CHARACTER_EQUIPMENT_SQL = `
ALTER TABLE characters ADD COLUMN IF NOT EXISTS equipment jsonb NOT NULL DEFAULT '[]'::jsonb;
`;

const DUNGEON_COMBAT_SQL = `
ALTER TABLE combat_sessions ADD COLUMN IF NOT EXISTS dungeon_id uuid
  REFERENCES dungeon_instances(id) ON DELETE CASCADE;
ALTER TABLE combat_sessions ADD COLUMN IF NOT EXISTS room_id integer;
CREATE INDEX IF NOT EXISTS combat_sessions_dungeon_idx
  ON combat_sessions (dungeon_id, room_id);
`;

const CHARACTER_QUESTS_SQL = `
ALTER TABLE characters ADD COLUMN IF NOT EXISTS quests jsonb NOT NULL DEFAULT '{}'::jsonb;
`;

const ROAMING_ENEMIES_SQL = `
CREATE TABLE IF NOT EXISTS roaming_enemies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  world_id uuid NOT NULL REFERENCES worlds(id) ON DELETE CASCADE,
  kind text NOT NULL,
  q integer NOT NULL,
  r integer NOT NULL,
  defeated boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS roaming_enemies_world_idx ON roaming_enemies (world_id, defeated);
ALTER TABLE combat_sessions ADD COLUMN IF NOT EXISTS roam_enemy_id uuid
  REFERENCES roaming_enemies(id) ON DELETE SET NULL;
`;

export const MIGRATIONS: readonly Migration[] = [
  { id: '0001_init', sql: INIT_SQL },
  { id: '0002_world_creations', sql: WORLD_CREATIONS_SQL },
  { id: '0003_character_gold', sql: CHARACTER_GOLD_SQL },
  { id: '0004_dungeon_active', sql: DUNGEON_ACTIVE_SQL },
  { id: '0005_character_equipment', sql: CHARACTER_EQUIPMENT_SQL },
  { id: '0006_dungeon_combat', sql: DUNGEON_COMBAT_SQL },
  { id: '0007_character_quests', sql: CHARACTER_QUESTS_SQL },
  { id: '0008_roaming_enemies', sql: ROAMING_ENEMIES_SQL },
];
