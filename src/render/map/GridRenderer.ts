import Phaser from 'phaser';
import type { BattleState, Coord, ReachableNode } from '../../core';
import { ensureTerrainTextures } from './TileTextures';

export const TILE_SIZE = 48;
export const GRID_OFFSET_X = 0;
export const GRID_OFFSET_Y = 0;

export function tileToWorldCenter(c: Coord): { x: number; y: number } {
  return {
    x: GRID_OFFSET_X + c.x * TILE_SIZE + TILE_SIZE / 2,
    y: GRID_OFFSET_Y + c.y * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function worldToTile(
  wx: number,
  wy: number,
  width: number,
  height: number,
): Coord | null {
  const tx = Math.floor((wx - GRID_OFFSET_X) / TILE_SIZE);
  const ty = Math.floor((wy - GRID_OFFSET_Y) / TILE_SIZE);
  if (tx < 0 || ty < 0 || tx >= width || ty >= height) {
    return null;
  }
  return { x: tx, y: ty };
}

export class GridRenderer {
  private readonly tileImages: Phaser.GameObjects.Image[] = [];
  private readonly gridLinesGfx: Phaser.GameObjects.Graphics;
  private readonly overlayGfx: Phaser.GameObjects.Graphics;
  private readonly pathGfx: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.gridLinesGfx = scene.add.graphics().setDepth(3);
    this.overlayGfx = scene.add.graphics().setDepth(10);
    this.pathGfx = scene.add.graphics().setDepth(15);
  }

  public drawTerrain(state: BattleState): void {
    ensureTerrainTextures(this.scene);

    for (const img of this.tileImages) {
      img.destroy();
    }
    this.tileImages.length = 0;
    this.gridLinesGfx.clear();

    for (let y = 0; y < state.height; y++) {
      for (let x = 0; x < state.width; x++) {
        const terrainId = state.tiles[y][x];
        const texKey = this.scene.textures.exists(`tile_${terrainId}`)
          ? `tile_${terrainId}`
          : 'tile_plain';
        const px = GRID_OFFSET_X + x * TILE_SIZE;
        const py = GRID_OFFSET_Y + y * TILE_SIZE;

        const img = this.scene.add
          .image(px, py, texKey)
          .setOrigin(0, 0)
          .setDepth(0);
        this.tileImages.push(img);

        // Subtle tactile grid border
        this.gridLinesGfx.lineStyle(1, 0x1a140e, 0.28);
        this.gridLinesGfx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);
      }
    }

    // Ornate battlefield frame
    this.gridLinesGfx.lineStyle(2, 0x8b6c42, 0.95);
    this.gridLinesGfx.strokeRect(
      GRID_OFFSET_X - 1,
      GRID_OFFSET_Y - 1,
      state.width * TILE_SIZE + 2,
      state.height * TILE_SIZE + 2,
    );
  }

  public drawOverlays(options: {
    reachable: Map<string, ReachableNode>;
    attackableCoords: readonly Coord[];
    skillCastCoords: readonly Coord[];
    skillAoeCoords: readonly Coord[];
    threatCoords: ReadonlySet<string>;
    showThreat: boolean;
    selectedTile: Coord | null;
    hoverTile: Coord | null;
  }): void {
    this.overlayGfx.clear();

    // 1. Enemy threat range (translucent amber)
    if (options.showThreat) {
      this.overlayGfx.fillStyle(0xf97316, 0.26);
      for (const key of options.threatCoords) {
        const [xs, ys] = key.split(',');
        const x = Number(xs);
        const y = Number(ys);
        this.overlayGfx.fillRect(
          GRID_OFFSET_X + x * TILE_SIZE + 2,
          GRID_OFFSET_Y + y * TILE_SIZE + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4,
        );
      }
    }

    // 2. Reachable movement tiles (classic Cao Cao-jeon translucent indigo-blue)
    for (const node of options.reachable.values()) {
      if (!node.canStop) continue;
      const px = GRID_OFFSET_X + node.coord.x * TILE_SIZE;
      const py = GRID_OFFSET_Y + node.coord.y * TILE_SIZE;
      this.overlayGfx.fillStyle(0x2e4fc4, 0.42);
      this.overlayGfx.fillRect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      this.overlayGfx.lineStyle(1, 0x93c5fd, 0.72);
      this.overlayGfx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);

      if (node.stoppedByZoc) {
        this.overlayGfx.fillStyle(0xfacc15, 0.95);
        this.overlayGfx.fillCircle(px + TILE_SIZE - 8, py + 8, 4);
      }
    }

    // 3. Skill castable tiles (teal/cyan)
    for (const c of options.skillCastCoords) {
      const px = GRID_OFFSET_X + c.x * TILE_SIZE;
      const py = GRID_OFFSET_Y + c.y * TILE_SIZE;
      this.overlayGfx.fillStyle(0x0ea5e9, 0.3);
      this.overlayGfx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      this.overlayGfx.lineStyle(1, 0x7dd3fc, 0.8);
      this.overlayGfx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    }

    // 4. Skill AoE preview (glowing crimson-amber)
    for (const c of options.skillAoeCoords) {
      const px = GRID_OFFSET_X + c.x * TILE_SIZE;
      const py = GRID_OFFSET_Y + c.y * TILE_SIZE;
      this.overlayGfx.fillStyle(0xf97316, 0.52);
      this.overlayGfx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      this.overlayGfx.lineStyle(2, 0xfef08a, 0.95);
      this.overlayGfx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    }

    // 5. Attackable range tiles (red frame)
    for (const c of options.attackableCoords) {
      const px = GRID_OFFSET_X + c.x * TILE_SIZE;
      const py = GRID_OFFSET_Y + c.y * TILE_SIZE;
      this.overlayGfx.fillStyle(0xdc2626, 0.34);
      this.overlayGfx.fillRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
      this.overlayGfx.lineStyle(2, 0xfca5a5, 0.92);
      this.overlayGfx.strokeRect(px + 2, py + 2, TILE_SIZE - 4, TILE_SIZE - 4);
    }

    // 6. Selected tile (Cao Cao-jeon white corner brackets!)
    if (options.selectedTile) {
      this.drawCornerBrackets(options.selectedTile, 0xfef08a, 3);
    }

    // 7. Hover cursor (crisp white corner brackets)
    if (options.hoverTile) {
      this.drawCornerBrackets(options.hoverTile, 0xffffff, 2);
    }
  }

  private drawCornerBrackets(tile: Coord, color: number, thickness: number): void {
    const px = GRID_OFFSET_X + tile.x * TILE_SIZE;
    const py = GRID_OFFSET_Y + tile.y * TILE_SIZE;
    const len = 10;
    const m = 2;
    this.overlayGfx.lineStyle(thickness, color, 1);

    // Top-left
    this.overlayGfx.beginPath();
    this.overlayGfx.moveTo(px + m, py + m + len);
    this.overlayGfx.lineTo(px + m, py + m);
    this.overlayGfx.lineTo(px + m + len, py + m);
    // Top-right
    this.overlayGfx.moveTo(px + TILE_SIZE - m - len, py + m);
    this.overlayGfx.lineTo(px + TILE_SIZE - m, py + m);
    this.overlayGfx.lineTo(px + TILE_SIZE - m, py + m + len);
    // Bottom-right
    this.overlayGfx.moveTo(px + TILE_SIZE - m, py + TILE_SIZE - m - len);
    this.overlayGfx.lineTo(px + TILE_SIZE - m, py + TILE_SIZE - m);
    this.overlayGfx.lineTo(px + TILE_SIZE - m - len, py + TILE_SIZE - m);
    // Bottom-left
    this.overlayGfx.moveTo(px + m + len, py + TILE_SIZE - m);
    this.overlayGfx.lineTo(px + m, py + TILE_SIZE - m);
    this.overlayGfx.lineTo(px + m, py + TILE_SIZE - m - len);
    this.overlayGfx.strokePath();
  }

  public drawPathPreview(path: readonly Coord[]): void {
    this.pathGfx.clear();
    if (path.length < 2) return;

    this.pathGfx.lineStyle(4, 0xfef08a, 0.95);
    this.pathGfx.beginPath();
    const start = tileToWorldCenter(path[0]);
    this.pathGfx.moveTo(start.x, start.y);
    for (let i = 1; i < path.length; i++) {
      const pt = tileToWorldCenter(path[i]);
      this.pathGfx.lineTo(pt.x, pt.y);
    }
    this.pathGfx.strokePath();

    const end = tileToWorldCenter(path[path.length - 1]);
    this.pathGfx.fillStyle(0xfef08a, 1);
    this.pathGfx.fillCircle(end.x, end.y, 6);
  }
}
