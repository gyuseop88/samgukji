import type { AttackPattern, Coord } from '../types';

export function coordKey(c: Coord): string {
  return `${c.x},${c.y}`;
}

export function manhattanDistance(a: Coord, b: Coord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function chebyshevDistance(a: Coord, b: Coord): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

export function isInBounds(c: Coord, width: number, height: number): boolean {
  return c.x >= 0 && c.y >= 0 && c.x < width && c.y < height;
}

const OFFSETS_MELEE_4: readonly Coord[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

const OFFSETS_MELEE_8: readonly Coord[] = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
];

/**
 * Cao Cao-jeon classic archer ring:
 * Chebyshev distance 2 (covers 2-tile orthogonal, knight-moves, and 2-tile diagonals?
 * Classic archer: Manhattan 2..2 or Chebyshev 2 without adjacent 1-tile).
 * Here we use the crisp Cao Cao-jeon bow pattern: Chebyshev distance === 2 AND Manhattan <= 3
 * (excludes far 2x2 corners so it forms a classic 8-tile + 4-tile bow ring, never hitting adjacent 1-tile).
 */
const OFFSETS_RANGED_BOW: readonly Coord[] = [
  { x: 0, y: -2 },
  { x: 1, y: -2 },
  { x: 2, y: -1 },
  { x: 2, y: 0 },
  { x: 2, y: 1 },
  { x: 1, y: 2 },
  { x: 0, y: 2 },
  { x: -1, y: 2 },
  { x: -2, y: 1 },
  { x: -2, y: 0 },
  { x: -2, y: -1 },
  { x: -1, y: -2 },
];

export function getPatternOffsets(pattern: AttackPattern): readonly Coord[] {
  switch (pattern) {
    case 'melee_4':
      return OFFSETS_MELEE_4;
    case 'melee_8':
      return OFFSETS_MELEE_8;
    case 'ranged_bow':
      return OFFSETS_RANGED_BOW;
  }
}

export function getAttackableCoords(
  origin: Coord,
  pattern: AttackPattern,
  width: number,
  height: number,
): Coord[] {
  const result: Coord[] = [];
  for (const d of getPatternOffsets(pattern)) {
    const target = { x: origin.x + d.x, y: origin.y + d.y };
    if (isInBounds(target, width, height)) {
      result.push(target);
    }
  }
  return result;
}

export function isInAttackRange(
  attackerPos: Coord,
  targetPos: Coord,
  pattern: AttackPattern,
): boolean {
  const dx = targetPos.x - attackerPos.x;
  const dy = targetPos.y - attackerPos.y;
  for (const d of getPatternOffsets(pattern)) {
    if (d.x === dx && d.y === dy) {
      return true;
    }
  }
  return false;
}
