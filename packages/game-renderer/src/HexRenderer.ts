import Phaser from 'phaser';

import {
  type Axial,
  axialToPixel,
  DEFAULT_HEX_SIZE,
  hexCorners,
  hexKey,
  pixelToAxial,
} from './hex.js';

export interface RendererPalette {
  readonly background: string;
  readonly accent: string;
  readonly fog: { readonly unknown: string; readonly explored: string; readonly visible: string };
  readonly terrain: Readonly<Record<string, string>>;
}

export interface SnapshotCell {
  readonly coord: Axial;
  readonly terrain: string;
  readonly state: 'explored' | 'visible';
  readonly eventId?: string | undefined;
  readonly eventKind?: string | undefined;
}

export interface RendererSnapshot {
  readonly position: Axial;
  readonly cells: readonly SnapshotCell[];
  readonly legalMoves: readonly Axial[];
  readonly extent: { readonly radius: number };
  readonly roamingEnemies?: readonly { readonly kind: string; readonly coord: Axial }[] | undefined;
}

export interface HexRendererHandle {
  render(snapshot: RendererSnapshot): void;
  onCellClick(listener: (coord: Axial) => void): () => void;
  centerOn(coord: Axial): void;
  destroy(): void;
}

interface RendererState {
  snapshot: RendererSnapshot | null;
  listeners: Set<(coord: Axial) => void>;
  scene: HexScene | null;
  centered: boolean;
}

function parseColor(value: string): number {
  return Number.parseInt(value.replace('#', ''), 16);
}

function darken(value: string, factor: number): number {
  const parsed = parseColor(value);
  const r = Math.floor(((parsed >> 16) & 0xff) * factor);
  const g = Math.floor(((parsed >> 8) & 0xff) * factor);
  const b = Math.floor((parsed & 0xff) * factor);
  return (r << 16) | (g << 8) | b;
}

const DRAG_THRESHOLD = 6;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.5;

class HexScene extends Phaser.Scene {
  private graphics!: Phaser.GameObjects.Graphics;
  private enemyRings: Phaser.GameObjects.Arc[] = [];
  private dirty = true;
  private dragging = false;
  private moved = false;
  private pinchDistance = 0;

  constructor(
    private readonly state: RendererState,
    private readonly palette: RendererPalette,
    private readonly size: number,
  ) {
    super({ key: 'hex-scene' });
  }

  create(): void {
    this.graphics = this.add.graphics();
    this.cameras.main.setBackgroundColor(this.palette.background);
    this.cameras.main.setZoom(1);

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.dragging = true;
      this.moved = false;
      this.pinchDistance = 0;
      pointer.prevPosition.set(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.input.pointer1.isDown && this.input.pointer2.isDown) {
        const distance = Phaser.Math.Distance.Between(
          this.input.pointer1.x,
          this.input.pointer1.y,
          this.input.pointer2.x,
          this.input.pointer2.y,
        );
        if (this.pinchDistance > 0 && distance > 0) {
          const cam = this.cameras.main;
          cam.setZoom(
            Phaser.Math.Clamp(cam.zoom * (distance / this.pinchDistance), MIN_ZOOM, MAX_ZOOM),
          );
        }
        this.pinchDistance = distance;
        this.dirty = true;
        return;
      }

      if (!this.dragging || !pointer.isDown) return;

      const dx = pointer.x - pointer.prevPosition.x;
      const dy = pointer.y - pointer.prevPosition.y;
      if (Math.abs(dx) + Math.abs(dy) > DRAG_THRESHOLD) this.moved = true;

      const cam = this.cameras.main;
      cam.scrollX -= dx / cam.zoom;
      cam.scrollY -= dy / cam.zoom;
      this.dirty = true;
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const wasDragging = this.dragging;
      this.dragging = false;
      if (!wasDragging || this.moved || this.pinchDistance > 0) return;

      const cam = this.cameras.main;
      const world = cam.getWorldPoint(pointer.x, pointer.y);
      const coord = pixelToAxial(world, { size: this.size });
      for (const listener of this.state.listeners) listener(coord);
    });

    this.input.on(
      'wheel',
      (_pointer: Phaser.Input.Pointer, _objects: unknown, _dx: number, dy: number) => {
        const cam = this.cameras.main;
        const factor = dy > 0 ? 0.9 : 1.1;
        cam.setZoom(Phaser.Math.Clamp(cam.zoom * factor, MIN_ZOOM, MAX_ZOOM));
        this.dirty = true;
      },
    );

    this.scale.on('resize', () => {
      this.dirty = true;
      this.time.delayedCall(0, () => {
        this.dirty = true;
      });
    });

    this.state.scene = this;
    this.applySnapshot();
    // Первый кадр после пересоздания сцены может использовать ещё не
    // обновлённый camera.worldView; повторный redraw убирает «тёмный» кадр.
    this.time.delayedCall(80, () => {
      this.dirty = true;
    });
  }

  applySnapshot(): void {
    const snapshot = this.state.snapshot;
    if (!snapshot) return;
    this.dirty = true;
    // Центрируем только при первом снапшоте: после drag/zoom камера свободная.
    if (!this.state.centered) {
      this.state.centered = true;
      this.centerOn(snapshot.position);
    }
  }

  centerOn(coord: Axial): void {
    const point = axialToPixel(coord, { size: this.size });
    this.cameras.main.centerOn(point.x, point.y);
    this.dirty = true;
  }

  override update(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.draw();
  }

  private drawEventMarker(center: { x: number; y: number }, kind: string | undefined): void {
    const graphics = this.graphics;
    const radius = this.size * 0.24;
    const outline = 0x07101f;

    const diamond = (x: number, y: number, r: number) => {
      graphics.fillStyle(0xff5c5c, 1);
      graphics.fillPoints(
        [
          new Phaser.Math.Vector2(x, y - r),
          new Phaser.Math.Vector2(x + r, y),
          new Phaser.Math.Vector2(x, y + r),
          new Phaser.Math.Vector2(x - r, y),
        ],
        true,
      );
      graphics.lineStyle(2, outline, 0.8);
      graphics.strokePoints(
        [
          new Phaser.Math.Vector2(x, y - r),
          new Phaser.Math.Vector2(x + r, y),
          new Phaser.Math.Vector2(x, y + r),
          new Phaser.Math.Vector2(x - r, y),
        ],
        true,
      );
    };

    if (kind === 'battle') {
      diamond(center.x, center.y, radius);
      return;
    }
    if (kind === 'ambush') {
      diamond(center.x - radius * 0.55, center.y, radius * 0.8);
      diamond(center.x + radius * 0.55, center.y, radius * 0.8);
      return;
    }
    if (kind === 'chest') {
      graphics.fillStyle(0xe0c97a, 1);
      graphics.fillRect(
        center.x - radius * 0.8,
        center.y - radius * 0.6,
        radius * 1.6,
        radius * 1.2,
      );
      graphics.lineStyle(2, outline, 0.8);
      graphics.strokeRect(
        center.x - radius * 0.8,
        center.y - radius * 0.6,
        radius * 1.6,
        radius * 1.2,
      );
      return;
    }
    if (kind === 'dungeon_entrance') {
      graphics.fillStyle(0x9c7bd8, 1);
      graphics.fillCircle(center.x, center.y, radius);
      graphics.lineStyle(2, outline, 0.8);
      graphics.strokeCircle(center.x, center.y, radius);
      return;
    }
    if (kind === 'shrine') {
      graphics.fillStyle(0x7bd6ff, 1);
      graphics.fillRect(center.x - radius * 0.25, center.y - radius, radius * 0.5, radius * 2);
      graphics.fillRect(center.x - radius, center.y - radius * 0.25, radius * 2, radius * 0.5);
      return;
    }
    graphics.fillStyle(0xd8b45a, 1);
    graphics.fillCircle(center.x, center.y, radius);
    graphics.lineStyle(2, outline, 0.8);
    graphics.strokeCircle(center.x, center.y, radius);
  }

  private draw(): void {
    const snapshot = this.state.snapshot;
    const graphics = this.graphics;
    graphics.clear();
    if (!snapshot) return;
    for (const ring of this.enemyRings) ring.destroy();
    this.enemyRings = [];

    const cam = this.cameras.main;
    const view = cam.worldView;
    const margin = this.size * 3;
    const legal = new Set(snapshot.legalMoves.map(hexKey));
    const border = parseColor(this.palette.fog.visible);

    for (const cell of snapshot.cells) {
      const center = axialToPixel(cell.coord, { size: this.size });
      if (
        center.x < view.x - margin ||
        center.x > view.right + margin ||
        center.y < view.y - margin ||
        center.y > view.bottom + margin
      ) {
        continue;
      }

      const base = this.palette.terrain[cell.terrain] ?? this.palette.terrain.plains ?? '#3f5a3a';
      const color = cell.state === 'visible' ? parseColor(base) : darken(base, 0.45);
      const points = hexCorners(center, this.size * 0.94).map(
        (corner) => new Phaser.Math.Vector2(corner.x, corner.y),
      );

      graphics.fillStyle(color, 1);
      graphics.fillPoints(points, true);
      graphics.lineStyle(1, border, 0.25);
      graphics.strokePoints(points, true);

      if (legal.has(hexKey(cell.coord))) {
        graphics.lineStyle(3, parseColor(this.palette.accent), 0.9);
        graphics.strokePoints(points, true);
      }

      if (cell.eventId) {
        this.drawEventMarker(center, cell.eventKind);
      }
    }

    for (const enemy of snapshot.roamingEnemies ?? []) {
      const center = axialToPixel(enemy.coord, { size: this.size });
      const ring = this.add
        .circle(center.x, center.y, this.size * 0.29)
        .setStrokeStyle(2, 0xff8c42, 0.8);
      this.tweens.add({
        targets: ring,
        alpha: { from: 0.15, to: 0.9 },
        duration: 900,
        yoyo: true,
        repeat: -1,
      });
      this.enemyRings.push(ring);
      graphics.fillStyle(0xff8c42, 0.95);
      graphics.fillCircle(center.x, center.y, this.size * 0.2);
      graphics.lineStyle(3, 0x07101f, 1);
      graphics.strokeCircle(center.x, center.y, this.size * 0.2);
      graphics.lineBetween(
        center.x - this.size * 0.11,
        center.y - this.size * 0.11,
        center.x + this.size * 0.11,
        center.y + this.size * 0.11,
      );
      graphics.lineBetween(
        center.x - this.size * 0.11,
        center.y + this.size * 0.11,
        center.x + this.size * 0.11,
        center.y - this.size * 0.11,
      );
    }

    const position = axialToPixel(snapshot.position, { size: this.size });
    graphics.fillStyle(parseColor(this.palette.accent), 1);
    graphics.fillCircle(position.x, position.y, this.size * 0.28);
  }
}

/**
 * Обёртка Phaser без React. Рисует снапшот, отдаёт клики по клеткам и
 * не знает о правилах игры: только координаты и палитра темы.
 */
export function createHexRenderer(
  parent: HTMLElement,
  palette: RendererPalette,
  size = DEFAULT_HEX_SIZE,
): HexRendererHandle {
  const state: RendererState = {
    snapshot: null,
    listeners: new Set(),
    scene: null,
    centered: false,
  };

  // StrictMode монтирует эффект дважды: убираем canvas предыдущего экземпляра.
  parent.replaceChildren();

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: palette.background,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: parent.clientWidth || 800,
      height: parent.clientHeight || 600,
    },
    render: { antialias: true },
    scene: [new HexScene(state, palette, size)],
  });

  return {
    render(snapshot) {
      state.snapshot = snapshot;
      state.scene?.applySnapshot();
    },
    onCellClick(listener) {
      state.listeners.add(listener);
      return () => state.listeners.delete(listener);
    },
    centerOn(coord) {
      state.scene?.centerOn(coord);
    },
    destroy() {
      state.listeners.clear();
      state.scene = null;
      game.destroy(true);
      parent.replaceChildren();
    },
  };
}
