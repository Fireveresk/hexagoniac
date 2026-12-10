import type { DungeonSnapshot } from '@hexrealms/game-contracts';
import { createDungeonRenderer, type DungeonRendererHandle } from '@hexrealms/game-renderer';
import { useEffect, useRef } from 'react';

import { rendererPalette } from '../theme';

export function DungeonView({ dungeon }: { dungeon: DungeonSnapshot }) {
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

  return <div ref={containerRef} className="absolute inset-0" aria-label="Dungeon map" />;
}
