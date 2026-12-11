import { describe, expect, it } from 'vitest';
import {
  createBattleState,
  createRng,
  executePhysicalAttack,
  previewPhysicalAttack,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeTreasureStage(units: StageDef['units']): StageDef {
  const tiles = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => 'plain'));
  return {
    id: 'test_treasures',
    name: '보물 훅 테스트',
    width: 6,
    height: 6,
    turn_limit: 10,
    weather_init: 'clear',
    tiles,
    units,
  };
}

describe('Rule-Breaking Treasure Hooks', () => {
  const data = loadDefaultGameData();

  it('Green Dragon Blade (청룡언월도) prevents enemy counterattack', () => {
    const state = createBattleState(
      makeTreasureStage([
        {
          id: 'atk',
          name: '보병장',
          faction: 'ally',
          class_id: 'infantry',
          level: 5,
          x: 2,
          y: 2,
          is_leader: true,
          base_stats: { str: 85, int: 50, ldr: 85, agi: 80, lck: 70 },
          treasures: ['green_dragon_blade'],
        },
        {
          id: 'def',
          name: '적 보병',
          faction: 'enemy',
          class_id: 'infantry',
          level: 5,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 85, agi: 75, lck: 70 },
        },
      ]),
      data,
    );

    const preview = previewPhysicalAttack(state, 'atk', 'def')!;
    expect(preview.canCounter).toBe(false);
    const events = executePhysicalAttack(state, 'atk', 'def', createRng(10));
    expect(events.some((e) => e.type === 'attack_strike' && e.isCounter)).toBe(false);
  });

  it('Twin Swords (자웅일대검) + Imperial Seal (옥새) triggers 100% crit and 75% recounter', () => {
    const state = createBattleState(
      makeTreasureStage([
        {
          id: 'lord',
          name: '주인공',
          faction: 'ally',
          class_id: 'warlord',
          level: 5,
          x: 2,
          y: 2,
          is_leader: true,
          base_stats: { str: 86, int: 80, ldr: 88, agi: 95, lck: 80 },
          treasures: ['twin_swords', 'imperial_seal'],
        },
        {
          id: 'tank',
          name: '적 수장',
          faction: 'enemy',
          class_id: 'infantry',
          level: 8,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 60, ldr: 92, agi: 70, lck: 70 },
        },
      ]),
      data,
    );

    const preview = previewPhysicalAttack(state, 'lord', 'tank')!;
    expect(preview.critRate).toBe(100);
    expect(preview.canCounter).toBe(true);
    expect(preview.canRecounter).toBe(true);
    expect(preview.recounterExpectedDamage).toBe(Math.floor(preview.expectedDamage * 0.75));

    const events = executePhysicalAttack(state, 'lord', 'tank', createRng(5));
    const strikes = events.filter((e) => e.type === 'attack_strike');
    expect(strikes[0].crit).toBe(true);
    expect(strikes.some((s) => s.isCounter)).toBe(true);
    expect(strikes.some((s) => s.isRecounter && s.crit)).toBe(true);
  });

  it('Serpent Spear (장팔사모) pierces a second enemy directly behind the primary target', () => {
    const state = createBattleState(
      makeTreasureStage([
        {
          id: 'cav',
          name: '장팔사모 기병',
          faction: 'ally',
          class_id: 'cavalry',
          level: 5,
          x: 1,
          y: 2,
          is_leader: true,
          base_stats: { str: 90, int: 50, ldr: 75, agi: 95, lck: 70 },
          treasures: ['serpent_spear'],
        },
        {
          id: 'e1',
          name: '적1',
          faction: 'enemy',
          class_id: 'infantry',
          level: 5,
          x: 2,
          y: 2,
          is_leader: true,
          base_stats: { str: 70, int: 50, ldr: 80, agi: 60, lck: 60 },
        },
        {
          id: 'e2',
          name: '적2',
          faction: 'enemy',
          class_id: 'archer',
          level: 5,
          x: 3,
          y: 2, // Directly behind e1 along (+1, 0)
          is_leader: false,
          base_stats: { str: 70, int: 50, ldr: 60, agi: 60, lck: 60 },
        },
      ]),
      data,
    );

    const preview = previewPhysicalAttack(state, 'cav', 'e1')!;
    expect(preview.pierceTargetId).toBe('e2');

    const e2HpBefore = state.units[2].hp;
    const events = executePhysicalAttack(state, 'cav', 'e1', createRng(3));
    expect(events.some((e) => e.type === 'attack_strike' && e.isPierce && e.defenderId === 'e2')).toBe(true);
    expect(state.units[2].hp).toBeLessThan(e2HpBefore);
  });

  it('Sky Piercer (방천화극) chains an extra attack to another in-range enemy on kill', () => {
    const state = createBattleState(
      makeTreasureStage([
        {
          id: 'cav',
          name: '방천화극 기병',
          faction: 'ally',
          class_id: 'cavalry',
          level: 5,
          x: 2,
          y: 2,
          is_leader: true,
          base_stats: { str: 95, int: 50, ldr: 80, agi: 95, lck: 75 },
          treasures: ['sky_piercer'],
        },
        {
          id: 'e_low',
          name: '빈사 적',
          faction: 'enemy',
          class_id: 'infantry',
          level: 5,
          x: 3,
          y: 2,
          is_leader: false,
          base_stats: { str: 70, int: 50, ldr: 70, agi: 50, lck: 50 },
        },
        {
          id: 'e_next',
          name: '인접 적',
          faction: 'enemy',
          class_id: 'infantry',
          level: 5,
          x: 2,
          y: 3, // Also orthogonally adjacent to cav
          is_leader: true,
          base_stats: { str: 70, int: 50, ldr: 70, agi: 50, lck: 50 },
        },
      ]),
      data,
    );

    state.units[1].hp = 1; // Guarantee kill
    const nextHpBefore = state.units[2].hp;
    const events = executePhysicalAttack(state, 'cav', 'e_low', createRng(1));
    expect(state.units[1].hp).toBe(0);
    expect(events.some((e) => e.type === 'attack_strike' && e.isChain && e.defenderId === 'e_next')).toBe(true);
    expect(state.units[2].hp).toBeLessThan(nextHpBefore);
  });
});
