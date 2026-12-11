import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createRng,
  executePhysicalAttack,
  previewPhysicalAttack,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeDuelStage(units: StageDef['units'], terrain = 'plain'): StageDef {
  const tiles = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => terrain));
  return {
    id: 'test_duel',
    name: '테스트 교전',
    width: 6,
    height: 6,
    turn_limit: 10,
    tiles,
    units,
  };
}

describe('Combat Formula & Range Asymmetry', () => {
  const data = loadDefaultGameData();

  it('infantry (melee_8) attacking cavalry (melee_4) diagonally triggers NO counterattack', () => {
    const stage = makeDuelStage([
      {
        id: 'inf',
        name: '아군 보병',
        faction: 'ally',
        class_id: 'infantry',
        level: 5,
        x: 2,
        y: 2,
        is_leader: true,
        base_stats: { str: 76, int: 60, ldr: 85, agi: 75, lck: 70 },
      },
      {
        id: 'cav',
        name: '적 기병',
        faction: 'enemy',
        class_id: 'cavalry',
        level: 5,
        x: 3,
        y: 3, // Diagonal from (2, 2)
        is_leader: true,
        base_stats: { str: 90, int: 50, ldr: 75, agi: 75, lck: 70 },
      },
    ]);
    const state = createBattleState(stage, data);

    const preview = previewPhysicalAttack(state, 'inf', 'cav');
    expect(preview).not.toBeNull();
    expect(preview?.canCounter).toBe(false);
    expect(preview?.counterExpectedDamage).toBe(0);

    const infHpBefore = state.units[0].hp;
    const events = executePhysicalAttack(state, 'inf', 'cav', createRng(42));
    const counterEvents = events.filter((e) => e.type === 'attack_strike' && e.isCounter);
    expect(counterEvents.length).toBe(0);
    expect(state.units[0].hp).toBe(infHpBefore);
  });

  it('archer (ranged_bow) attacking cavalry at distance 2 triggers NO counterattack, and cannot attack at distance 1', () => {
    const stage = makeDuelStage([
      {
        id: 'arc',
        name: '아군 궁병',
        faction: 'ally',
        class_id: 'archer',
        level: 5,
        x: 1,
        y: 2,
        is_leader: true,
        base_stats: { str: 82, int: 60, ldr: 65, agi: 90, lck: 70 },
      },
      {
        id: 'cav_far',
        name: '원거리 적 기병',
        faction: 'enemy',
        class_id: 'cavalry',
        level: 5,
        x: 3,
        y: 2, // Distance 2
        is_leader: true,
        base_stats: { str: 88, int: 50, ldr: 75, agi: 75, lck: 65 },
      },
      {
        id: 'cav_adj',
        name: '인접 적 기병',
        faction: 'enemy',
        class_id: 'cavalry',
        level: 5,
        x: 2,
        y: 2, // Distance 1
        is_leader: false,
        base_stats: { str: 88, int: 50, ldr: 75, agi: 75, lck: 65 },
      },
    ]);
    const state = createBattleState(stage, data);

    // Distance 2 -> attackable, no counter
    const farPreview = previewPhysicalAttack(state, 'arc', 'cav_far');
    expect(farPreview).not.toBeNull();
    expect(farPreview?.canCounter).toBe(false);

    // Distance 1 -> archer cannot shoot adjacent enemy
    const adjPreview = previewPhysicalAttack(state, 'arc', 'cav_adj');
    expect(adjPreview).toBeNull();
  });

  it('cavalry attacking infantry orthogonally triggers infantry counterattack when infantry survives', () => {
    const stage = makeDuelStage([
      {
        id: 'cav',
        name: '아군 기병',
        faction: 'ally',
        class_id: 'cavalry',
        level: 5,
        x: 2,
        y: 2,
        is_leader: true,
        base_stats: { str: 88, int: 50, ldr: 75, agi: 75, lck: 70 },
      },
      {
        id: 'inf',
        name: '적 보병',
        faction: 'enemy',
        class_id: 'infantry',
        level: 5,
        x: 3,
        y: 2,
        is_leader: true,
        base_stats: { str: 76, int: 60, ldr: 88, agi: 75, lck: 70 },
      },
    ]);
    const state = createBattleState(stage, data);

    const preview = previewPhysicalAttack(state, 'cav', 'inf');
    expect(preview).not.toBeNull();
    expect(preview?.canCounter).toBe(true);
    expect(preview?.counterExpectedDamage).toBeGreaterThan(0);

    const events = executePhysicalAttack(state, 'cav', 'inf', createRng(7));
    const counterEvents = events.filter((e) => e.type === 'attack_strike' && e.isCounter);
    expect(counterEvents.length).toBe(1);
  });

  it('guarantees minimum damage of 1 even against vastly superior defense', () => {
    const stage = makeDuelStage([
      {
        id: 'weak',
        name: '약졸',
        faction: 'ally',
        class_id: 'infantry',
        level: 1,
        x: 2,
        y: 2,
        is_leader: true,
        base_stats: { str: 10, int: 10, ldr: 10, agi: 99, lck: 10 },
      },
      {
        id: 'tank',
        name: '철벽보스',
        faction: 'enemy',
        class_id: 'infantry',
        level: 40,
        x: 3,
        y: 2,
        is_leader: true,
        base_stats: { str: 99, int: 99, ldr: 99, agi: 10, lck: 99 },
      },
    ]);
    const state = createBattleState(stage, data);

    const preview = previewPhysicalAttack(state, 'weak', 'tank');
    expect(preview).not.toBeNull();
    expect(preview?.expectedDamage).toBe(1);
  });
});
