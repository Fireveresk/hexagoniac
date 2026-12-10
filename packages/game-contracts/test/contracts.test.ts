import { describe, expect, it } from 'vitest';

import {
  ErrorEnvelopeSchema,
  fromHexKey,
  HexCoordSchema,
  MapWindowQuerySchema,
  MoveCommandSchema,
  PackManifestSchema,
  PROTOCOL_VERSION,
  ThemePackManifestSchema,
  toHexKey,
  WorldSnapshotSchema,
} from '../src/index.js';

const WORLD_ID = '6f1c2a9e-0b1d-4c3e-8f2a-7d5b9e1c4a60';
const COMMAND_ID = '2b7d4c1e-9a3f-4e8b-b6c2-1d0e5f7a9b3c';

const validSnapshot = {
  worldId: WORLD_ID,
  worldgenVersion: '1',
  revision: 3,
  position: { q: 0, r: 0 },
  extent: { radius: 12 },
  character: { id: 'c-1', name: 'Stalker', level: 1, hp: 10, maxHp: 10, gold: 0 },
  cells: [
    { coord: { q: 0, r: 0 }, terrain: 'plains', state: 'visible' },
    { coord: { q: 1, r: 0 }, terrain: 'forest', state: 'explored' },
  ],
  legalMoves: [
    { q: 1, r: 0 },
    { q: 0, r: 1 },
  ],
};

describe('protocol constants', () => {
  it('exposes a semver protocol version', () => {
    expect(PROTOCOL_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('hex coordinates', () => {
  it('round-trips through the canonical key', () => {
    const coord = { q: -3, r: 7 };
    expect(toHexKey(coord)).toBe('-3,7');
    expect(fromHexKey(toHexKey(coord))).toEqual(coord);
  });

  it('rejects malformed keys', () => {
    expect(() => fromHexKey('3;7')).toThrow();
    expect(() => fromHexKey('a,b')).toThrow();
  });

  it('accepts integer coordinates only', () => {
    expect(HexCoordSchema.safeParse({ q: 1.5, r: 0 }).success).toBe(false);
    expect(HexCoordSchema.safeParse({ q: 1, r: 0, extra: true }).success).toBe(false);
  });
});

describe('world snapshot', () => {
  it('parses a valid snapshot', () => {
    expect(WorldSnapshotSchema.parse(validSnapshot)).toEqual(validSnapshot);
  });

  it('rejects unknown fields instead of silently dropping them', () => {
    const withHiddenData = { ...validSnapshot, cellsTotal: 469 };
    expect(WorldSnapshotSchema.safeParse(withHiddenData).success).toBe(false);
  });

  it('rejects an invalid cell state', () => {
    const broken = {
      ...validSnapshot,
      cells: [{ coord: { q: 0, r: 0 }, terrain: 'plains', state: 'unknown' }],
    };
    expect(WorldSnapshotSchema.safeParse(broken).success).toBe(false);
  });
});

describe('commands', () => {
  it('requires idempotency and revision fields', () => {
    expect(MoveCommandSchema.safeParse({ to: { q: 1, r: 0 } }).success).toBe(false);
    expect(
      MoveCommandSchema.safeParse({
        commandId: COMMAND_ID,
        expectedRevision: 0,
        to: { q: 1, r: 0 },
      }).success,
    ).toBe(true);
  });

  it('bounds the map window radius', () => {
    expect(MapWindowQuerySchema.safeParse({ center: { q: 0, r: 0 }, radius: 0 }).success).toBe(
      false,
    );
    expect(MapWindowQuerySchema.safeParse({ center: { q: 0, r: 0 }, radius: 9 }).success).toBe(
      false,
    );
  });
});

describe('errors', () => {
  it('parses an error envelope and rejects unknown codes', () => {
    const envelope = {
      ok: false,
      error: { code: 'REVISION_CONFLICT', message: 'stale revision' },
      requestId: 'req-1',
      serverTime: '2026-12-10T21:00:00Z',
      protocolVersion: PROTOCOL_VERSION,
    };
    expect(ErrorEnvelopeSchema.safeParse(envelope).success).toBe(true);
    expect(
      ErrorEnvelopeSchema.safeParse({
        ...envelope,
        error: { code: 'TEAPOT', message: 'nope' },
      }).success,
    ).toBe(false);
  });
});

describe('pack manifest', () => {
  it('accepts a relative asset and rejects traversal or URLs', () => {
    expect(
      PackManifestSchema.safeParse({
        id: 'default',
        kind: 'scenario',
        schemaVersion: '1.0.0',
        engineRange: '>=0.1.0 <1.0.0',
        assets: [{ path: 'assets/pack.json', sha256: 'a'.repeat(64), bytes: 10 }],
      }).success,
    ).toBe(true);

    for (const path of ['../secret', '/etc/passwd', 'https://example.com/a.png']) {
      expect(
        PackManifestSchema.safeParse({
          id: 'default',
          kind: 'scenario',
          schemaVersion: '1.0.0',
          engineRange: '>=0.1.0 <1.0.0',
          assets: [{ path, sha256: 'a'.repeat(64), bytes: 10 }],
        }).success,
      ).toBe(false);
    }
  });

  it('allows locales only on theme packs', () => {
    const theme = {
      id: 'default',
      kind: 'theme',
      schemaVersion: '1.0.0',
      engineRange: '>=0.1.0 <1.0.0',
      assets: [],
      locales: ['ru', 'en'],
    };
    expect(ThemePackManifestSchema.safeParse(theme).success).toBe(true);
    expect(ThemePackManifestSchema.safeParse({ ...theme, kind: 'scenario' }).success).toBe(false);
  });
});
