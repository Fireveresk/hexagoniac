import Phaser from 'phaser';

import type { RendererPalette } from './HexRenderer.js';

export interface DungeonRoomView {
  readonly id: number;
  readonly kind: 'entrance' | 'normal' | 'chest' | 'boss';
  readonly connections: readonly number[];
  readonly monsters: number;
  readonly cleared: boolean;
  readonly chestLooted: boolean;
}

export interface DungeonViewSnapshot {
  readonly dungeonId: string;
  readonly currentRoomId: number;
  readonly rooms: readonly DungeonRoomView[];
  readonly active: boolean;
}

export interface DungeonRendererHandle {
  render(snapshot: DungeonViewSnapshot): void;
  destroy(): void;
}

const ROOM_COLORS: Record<DungeonRoomView['kind'], string> = {
  entrance: '#6ea8fe',
  normal: '#5a523f',
  chest: '#d8b45a',
  boss: '#ff6b6b',
};

interface DungeonRendererState {
  snapshot: DungeonViewSnapshot | null;
  scene: DungeonScene | null;
}

class DungeonScene extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private labels: Phaser.GameObjects.Text[] = [];

  constructor(
    private readonly state: DungeonRendererState,
    private readonly palette: RendererPalette,
  ) {
    super({ key: 'dungeon-scene' });
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(this.palette.background);
    this.scale.on('resize', () => this.draw());
    this.state.scene = this;
    this.draw();
  }

  setSnapshot(snapshot: DungeonViewSnapshot): void {
    this.state.snapshot = snapshot;
    this.draw();
  }

  private positions(): Map<number, { x: number; y: number }> {
    const positions = new Map<number, { x: number; y: number }>();
    const snapshot = this.state.snapshot;
    if (!snapshot) return positions;

    const width = this.scale.width;
    const height = this.scale.height;
    const radius = Math.min(width, height) * 0.34;
    const centerX = width / 2;
    const centerY = height / 2;
    const count = snapshot.rooms.length;

    snapshot.rooms.forEach((room, index) => {
      const angle = -Math.PI / 2 + (index / Math.max(count, 1)) * Math.PI * 2;
      positions.set(room.id, {
        x: centerX + Math.cos(angle) * radius,
        y: centerY + Math.sin(angle) * radius,
      });
    });

    return positions;
  }

  private draw(): void {
    const graphics = this.graphics;
    graphics.clear();
    for (const label of this.labels) label.destroy();
    this.labels = [];

    const snapshot = this.state.snapshot;
    if (!snapshot) return;

    const positions = this.positions();
    const roomSize = 22;

    for (const room of snapshot.rooms) {
      const from = positions.get(room.id);
      if (!from) continue;
      for (const connection of room.connections) {
        if (connection <= room.id) continue;
        const to = positions.get(connection);
        if (!to) continue;
        graphics.lineStyle(3, 0x2a3350, 1);
        graphics.lineBetween(from.x, from.y, to.x, to.y);
      }
    }

    for (const room of snapshot.rooms) {
      const point = positions.get(room.id);
      if (!point) continue;
      const color = Number.parseInt(ROOM_COLORS[room.kind].replace('#', ''), 16);
      graphics.fillStyle(color, 1);
      graphics.fillCircle(point.x, point.y, room.kind === 'boss' ? roomSize + 4 : roomSize);

      if (room.id === snapshot.currentRoomId) {
        graphics.lineStyle(4, Number.parseInt(this.palette.accent.replace('#', ''), 16), 1);
        graphics.strokeCircle(point.x, point.y, roomSize + 10);
      }

      const label = this.add
        .text(
          point.x,
          point.y,
          room.kind === 'entrance'
            ? 'E'
            : room.kind === 'boss'
              ? 'B'
              : room.kind === 'chest'
                ? 'C'
                : String(room.id),
          { fontSize: '14px', color: '#0b1020', fontStyle: 'bold' },
        )
        .setOrigin(0.5);
      this.labels.push(label);
    }
  }
}

/** Простая сцена подземелья: граф комнат, текущая комната, маркеры. Без React. */
export function createDungeonRenderer(
  parent: HTMLElement,
  palette: RendererPalette,
): DungeonRendererHandle {
  parent.replaceChildren();
  const state: DungeonRendererState = { snapshot: null, scene: null };

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: palette.background,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: parent.clientWidth || 800,
      height: parent.clientHeight || 600,
    },
    scene: [new DungeonScene(state, palette)],
  });

  return {
    render(snapshot) {
      state.snapshot = snapshot;
      state.scene?.setSnapshot(snapshot);
    },
    destroy() {
      state.scene = null;
      game.destroy(true);
      parent.replaceChildren();
    },
  };
}
