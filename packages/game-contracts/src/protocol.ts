/** Версии протокола и движка. Меняются по правилам ADR-0008. */
export const PROTOCOL_VERSION = '0.8.0';
export const ENGINE_VERSION = '0.1.0';

/** Версия алгоритма генерации мира, к которой привязан конкретный мир. */
export const WORLDGEN_VERSION = '1';

/** UUID v4 в нижнем или верхнем регистре; схема не зависит от версии Zod. */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Semver без префиксов и диапазонов: только X.Y.Z. */
export const SEMVER_PATTERN = /^\d+\.\d+\.\d+$/;

/** ISO-8601 UTC, достаточный для serverTime. */
export const ISO_TIMESTAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;
