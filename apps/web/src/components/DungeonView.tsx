import type { DungeonSnapshot } from '@hexrealms/game-contracts';
import { createDungeonRenderer, type DungeonRendererHandle } from '@hexrealms/game-renderer';
import { useEffect, useRef } from 'react';

import { rendererPalette } from '../theme';

export function DungeonView({
  dungeon,
  insetTop = 0,
  insetBottom = 0,
}: {
  dungeon: DungeonSnapshot;
  insetTop?: number;
  insetBottom?: number;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<DungeonRendererHandle | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const handle = createDungeonRenderer(container, rendererPalette);
    rendererRef.current = handle;
    return () => {
      handle.destroy();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.render({
      dungeonId: dungeon.dungeonId,
      currentRoomId: dungeon.currentRoomId,
      rooms: dungeon.rooms,
      active: dungeon.active,
    });
  }, [dungeon]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-x-0"
      style={{ top: insetTop, bottom: insetBottom }}
      aria-label="Dungeon map"
    />
  );
}
