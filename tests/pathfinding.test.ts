import { describe, expect, it } from 'vitest';
import {
  computeReachableTiles,
  coordKey,
  createBattleState,
  reconstructPath,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeOpenStage(
  units: StageDef['units'],
  tileOverrides?: { x: number; y: number; terrain: string }[],
): StageDef {
  const tiles = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => 'plain'));
  for (const ov of tileOverrides ?? []) {
    tiles[ov.y][ov.x] = ov.terrain;
  }
  return {
    id: 'test_open',
    name: '테스트 평지',
    width: 8,
    height: 8,
    turn_limit: 10,
    tiles,
    units,
  };
}

describe('Pathfinding & ZOC', () => {
  const data = loadDefaultGameData();

  it('blocks wall tiles and applies forest move costs for cavalry vs infantry', () => {
    const stage = makeOpenStage(
      [
        {
          id: 'cav',
          name: '기병',
          faction: 'ally',
          class_id: 'cavalry',
          level: 1,
          x: 1,
          y: 3,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 70, agi: 75, lck: 60 },
        },
      ],
      [
        { x: 2, y: 3, terrain: 'wall' },
        { x: 1, y: 2, terrain: 'forest' },
      ],
    );
    const state = createBattleState(stage, data);
    const reachable = computeReachableTiles(state, 'cav');

    // Wall cannot be entered
    expect(reachable.has(coordKey({ x: 2, y: 3 }))).toBe(false);
    // Cavalry pays cost 3 for forest (move 6 -> remaining 3)
    const forestNode = reachable.get(coordKey({ x: 1, y: 2 }));
    expect(forestNode).toBeDefined();
    expect(forestNode?.cost).toBe(3);
    expect(forestNode?.remainingMove).toBe(3);
  });

  it('drains remaining movement to 0 upon entering a tile adjacent to an enemy (ZOC)', () => {
    // Cavalry (move 6) at (1, 3) trying to move right past an enemy at (3, 2).
    // Tile (3, 3) is orthogonally adjacent to enemy (3, 2) -> ZOC must stop cavalry at (3, 3),
    // preventing it from continuing straight to (4, 3) via (3, 3).
    // Also place walls on row 4 so cavalry cannot skirt around below.
    const stage = makeOpenStage(
      [
        {
          id: 'cav',
          name: '선봉기병',
          faction: 'ally',
          class_id: 'cavalry',
          level: 1,
          x: 1,
          y: 3,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 70, agi: 75, lck: 60 },
        },
        {
          id: 'enemy_block',
          name: '적 보병',
          faction: 'enemy',
          class_id: 'infantry',
          level: 1,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 70, int: 50, ldr: 80, agi: 65, lck: 60 },
        },
      ],
      [
        { x: 0, y: 4, terrain: 'wall' },
        { x: 1, y: 4, terrain: 'wall' },
        { x: 2, y: 4, terrain: 'wall' },
        { x: 3, y: 4, terrain: 'wall' },
        { x: 4, y: 4, terrain: 'wall' },
        { x: 3, y: 1, terrain: 'wall' },
        { x: 3, y: 0, terrain: 'wall' },
      ],
    );
    const state = createBattleState(stage, data);
    const reachable = computeReachableTiles(state, 'cav');

    // Enemy tile itself is impassable
    expect(reachable.has(coordKey({ x: 3, y: 2 }))).toBe(false);

    // Adjacent tile (3, 3) IS reachable, but ZOC zeroes remainingMove
    const zocTile = reachable.get(coordKey({ x: 3, y: 3 }));
    expect(zocTile).toBeDefined();
    expect(zocTile?.stoppedByZoc).toBe(true);
    expect(zocTile?.remainingMove).toBe(0);

    // Tile behind the chokepoint (4, 3) cannot be reached because ZOC blocked (3, 3)
    expect(reachable.has(coordKey({ x: 4, y: 3 }))).toBe(false);

    // Reconstructed path ends cleanly at (3, 3)
    const path = reconstructPath(reachable, { x: 3, y: 3 });
    expect(path[0]).toEqual({ x: 1, y: 3 });
    expect(path[path.length - 1]).toEqual({ x: 3, y: 3 });
  });

  it('allows bypassing ZOC when unit has on_move_ignore_zoc hook (Red Hare)', () => {
    const stage = makeOpenStage(
      [
        {
          id: 'cav_redhare',
          name: '돌격기병',
          faction: 'ally',
          class_id: 'cavalry',
          level: 1,
          x: 1,
          y: 3,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 70, agi: 75, lck: 60 },
          hooks: ['on_move_ignore_zoc'],
        },
        {
          id: 'enemy_block',
          name: '적 보병',
          faction: 'enemy',
          class_id: 'infantry',
          level: 1,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 70, int: 50, ldr: 80, agi: 65, lck: 60 },
        },
      ],
      [
        { x: 1, y: 4, terrain: 'wall' },
        { x: 2, y: 4, terrain: 'wall' },
        { x: 3, y: 4, terrain: 'wall' },
        { x: 4, y: 4, terrain: 'wall' },
        { x: 3, y: 1, terrain: 'wall' },
        { x: 3, y: 0, terrain: 'wall' },
      ],
    );
    const state = createBattleState(stage, data);
    const reachable = computeReachableTiles(state, 'cav_redhare');

    // Still cannot stand on enemy tile, but CAN pass adjacent (3, 3) and reach (4, 3)
    expect(reachable.has(coordKey({ x: 3, y: 2 }))).toBe(false);
    expect(reachable.has(coordKey({ x: 4, y: 3 }))).toBe(true);
  });

  it('allows passing through an ally tile but forbids stopping on it', () => {
    const stage = makeOpenStage([
      {
        id: 'a1',
        name: '아군1',
        faction: 'ally',
        class_id: 'cavalry',
        level: 1,
        x: 1,
        y: 3,
        is_leader: true,
        base_stats: { str: 80, int: 50, ldr: 70, agi: 75, lck: 60 },
      },
      {
        id: 'a2',
        name: '아군2',
        faction: 'ally',
        class_id: 'infantry',
        level: 1,
        x: 2,
        y: 3,
        is_leader: false,
        base_stats: { str: 75, int: 50, ldr: 80, agi: 70, lck: 60 },
      },
    ]);
    const state = createBattleState(stage, data);
    const reachable = computeReachableTiles(state, 'a1');

    const allyTile = reachable.get(coordKey({ x: 2, y: 3 }));
    expect(allyTile).toBeDefined();
    expect(allyTile?.canStop).toBe(false);

    const beyondTile = reachable.get(coordKey({ x: 3, y: 3 }));
    expect(beyondTile).toBeDefined();
    expect(beyondTile?.canStop).toBe(true);
  });
});
