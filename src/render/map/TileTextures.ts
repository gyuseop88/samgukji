import Phaser from 'phaser';

const SIZE = 48;

function makeDeterministicHash(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates original, copyright-safe, hand-painted Han-dynasty style 48x48
 * terrain textures directly on Phaser CanvasTextures so tiles fit seamlessly.
 */
export function ensureTerrainTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('tile_plain')) return;

  // 1. Plain (Lush meadow with fine grass strokes and tiny wildflower hints)
  createCanvasTile(scene, 'tile_plain', (ctx) => {
    const rand = makeDeterministicHash(101);
    const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    grad.addColorStop(0, '#729452');
    grad.addColorStop(1, '#618244');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, SIZE, SIZE);

    for (let i = 0; i < 42; i++) {
      const x = Math.floor(rand() * SIZE);
      const y = Math.floor(rand() * SIZE);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(136,168,94,0.45)' : 'rgba(65,94,43,0.45)';
      ctx.fillRect(x, y, 2, 3);
    }
    // Subtle grass blades
    ctx.strokeStyle = 'rgba(54,84,36,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 6; i++) {
      const gx = 6 + Math.floor(rand() * 36);
      const gy = 10 + Math.floor(rand() * 32);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx - 2, gy - 4);
      ctx.moveTo(gx, gy);
      ctx.lineTo(gx + 2, gy - 3);
      ctx.stroke();
    }
  });

  // 2. Forest (Layered dark pine & broadleaf canopy with warm moss floor)
  createCanvasTile(scene, 'tile_forest', (ctx) => {
    ctx.fillStyle = '#3d6336';
    ctx.fillRect(0, 0, SIZE, SIZE);

    const trees = [
      { x: 13, y: 15, r: 10 },
      { x: 34, y: 14, r: 10 },
      { x: 24, y: 26, r: 12 },
      { x: 12, y: 34, r: 9 },
      { x: 36, y: 34, r: 9 },
    ];
    for (const t of trees) {
      // Trunk shadow
      ctx.fillStyle = '#243a1f';
      ctx.beginPath();
      ctx.arc(t.x + 1, t.y + 3, t.r, 0, Math.PI * 2);
      ctx.fill();
      // Outer canopy
      ctx.fillStyle = '#2d572a';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      // Sunlit crown
      ctx.fillStyle = '#4e8042';
      ctx.beginPath();
      ctx.arc(t.x - 2, t.y - 2, t.r * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
  });

  // 3. Wasteland (Dusty ochre Han battlefield earth with pebbles & dry scrub)
  createCanvasTile(scene, 'tile_wasteland', (ctx) => {
    const rand = makeDeterministicHash(303);
    const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    grad.addColorStop(0, '#b2976b');
    grad.addColorStop(1, '#93784f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, SIZE, SIZE);

    for (let i = 0; i < 45; i++) {
      const x = Math.floor(rand() * SIZE);
      const y = Math.floor(rand() * SIZE);
      ctx.fillStyle = rand() > 0.5 ? 'rgba(210,185,140,0.4)' : 'rgba(92,70,42,0.45)';
      ctx.fillRect(x, y, 3, 2);
    }
    // Small rocks
    ctx.fillStyle = '#756450';
    ctx.fillRect(10, 14, 5, 4);
    ctx.fillRect(31, 30, 6, 4);
    ctx.fillStyle = '#c9b79c';
    ctx.fillRect(11, 14, 3, 2);
    ctx.fillRect(32, 30, 3, 2);
  });

  // 4. Shallow Water (Turquoise flowing river with pale ripples & pebbles)
  createCanvasTile(scene, 'tile_shallow_water', (ctx) => {
    const grad = ctx.createLinearGradient(0, 0, SIZE, SIZE);
    grad.addColorStop(0, '#368a98');
    grad.addColorStop(1, '#266d7d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, SIZE, SIZE);

    ctx.strokeStyle = 'rgba(182, 238, 245, 0.55)';
    ctx.lineWidth = 1.5;
    for (const [rx, ry, rw] of [
      [6, 12, 14],
      [24, 22, 16],
      [10, 34, 15],
      [28, 40, 12],
    ]) {
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.quadraticCurveTo(rx + rw / 2, ry - 3, rx + rw, ry);
      ctx.stroke();
    }
  });

  // 5. Village / Barracks (Warm earthen yard + Han canvas camp tent)
  createCanvasTile(scene, 'tile_village', (ctx) => {
    ctx.fillStyle = '#9e855c';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Tent shadow
    ctx.fillStyle = 'rgba(30,20,12,0.45)';
    ctx.fillRect(10, 29, 30, 10);

    // Han military tent body
    ctx.fillStyle = '#ded0b4';
    ctx.fillRect(10, 22, 28, 15);
    ctx.fillStyle = '#bfa984';
    ctx.fillRect(24, 22, 14, 15);

    // Sloped roof
    ctx.fillStyle = '#b44835';
    ctx.beginPath();
    ctx.moveTo(6, 23);
    ctx.lineTo(24, 8);
    ctx.lineTo(42, 23);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5c2419';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Doorway & banner pole
    ctx.fillStyle = '#3a281c';
    ctx.fillRect(20, 27, 8, 10);
    ctx.fillStyle = '#eab308';
    ctx.fillRect(23, 3, 2, 7);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(25, 3, 8, 4);
  });

  // 6. Fortress Gate (Han carved flagstone courtyard + timber gate frame)
  createCanvasTile(scene, 'tile_fortress', (ctx) => {
    ctx.fillStyle = '#8b7e6d';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Flagstone blocks
    ctx.strokeStyle = 'rgba(54,46,38,0.65)';
    ctx.lineWidth = 1;
    for (let y = 0; y < SIZE; y += 12) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(SIZE, y);
      ctx.stroke();
      const offset = (y / 12) % 2 === 0 ? 0 : 12;
      for (let x = offset; x < SIZE; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 12);
        ctx.stroke();
      }
    }

    // Golden-timber gate corners & palisade trim
    ctx.strokeStyle = '#d4b47c';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, SIZE - 8, SIZE - 8);
    ctx.fillStyle = '#6b4728';
    ctx.fillRect(2, 2, 7, 7);
    ctx.fillRect(SIZE - 9, 2, 7, 7);
    ctx.fillRect(2, SIZE - 9, 7, 7);
    ctx.fillRect(SIZE - 9, SIZE - 9, 7, 7);
  });

  // 7. Wall (Dark Han masonry rampart with battlements)
  createCanvasTile(scene, 'tile_wall', (ctx) => {
    ctx.fillStyle = '#3e424b';
    ctx.fillRect(0, 0, SIZE, SIZE);

    // Top parapet light bevel
    ctx.fillStyle = '#5a606d';
    ctx.fillRect(2, 2, SIZE - 4, 14);
    // Battlement crenels
    ctx.fillStyle = '#262930';
    ctx.fillRect(10, 2, 8, 6);
    ctx.fillRect(30, 2, 8, 6);

    // Brick seams
    ctx.strokeStyle = '#23262e';
    ctx.lineWidth = 1.5;
    for (let y = 16; y < SIZE; y += 10) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(SIZE, y);
      ctx.stroke();
      const off = ((y - 16) / 10) % 2 === 0 ? 0 : 12;
      for (let x = off; x < SIZE; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 10);
        ctx.stroke();
      }
    }
    ctx.strokeStyle = '#1b1e24';
    ctx.strokeRect(1, 1, SIZE - 2, SIZE - 2);
  });
}

function createCanvasTile(
  scene: Phaser.Scene,
  key: string,
  drawFn: (ctx: CanvasRenderingContext2D) => void,
): void {
  const tex = scene.textures.createCanvas(key, SIZE, SIZE);
  if (!tex) return;
  const ctx = tex.getContext();
  drawFn(ctx);
  tex.refresh();
}
