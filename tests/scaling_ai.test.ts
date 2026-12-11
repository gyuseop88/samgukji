import { describe, expect, it } from 'vitest';
import {
  chooseUtilityAction,
  computeScaledEnemyLevel,
  computeTrimmedMeanLevel,
  createBattleState,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

describe('50% Trimmed-Mean Scaling & Utility AI', () => {
  const data = loadDefaultGameData();

  it('computes 50% trimmed mean accurately across deployment brackets', () => {
    // 1..3 allies: no trim
    expect(computeTrimmedMeanLevel([10, 12, 14])).toBe(12);
    // 4..7 allies: trim 1 lowest & 1 highest (ignore level 1 filler & level 50 ace)
    expect(computeTrimmedMeanLevel([1, 10, 10, 10, 50])).toBe(10);
    // 8..11 allies: trim 2 lowest & 2 highest
    expect(computeTrimmedMeanLevel([1, 2, 12, 12, 12, 12, 40, 50])).toBe(12);
    // Offsets (-2 / +2 / +4)
    expect(computeScaledEnemyLevel([1, 10, 10, 10, 50], -2)).toBe(8);
    expect(computeScaledEnemyLevel([1, 10, 10, 10, 50], 4)).toBe(14);
  });

  it('support_healer AI prioritizes healing a critically wounded leader over attacking', () => {
    const tiles = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => 'plain'));
    const stage: StageDef = {
      id: 'test_ai_heal',
      name: 'AI 회복 테스트',
      width: 6,
      height: 6,
      turn_limit: 10,
      weather_init: 'clear',
      tiles,
      units: [
        {
          id: 'ally_1',
          name: '아군',
          faction: 'ally',
          class_id: 'infantry',
          level: 5,
          x: 2,
          y: 4,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 80, agi: 70, lck: 70 },
        },
        {
          id: 'enemy_boss',
          name: '적 수장',
          faction: 'enemy',
          class_id: 'infantry',
          level: 6,
          x: 2,
          y: 2,
          is_leader: true,
          ai_profile: 'defend_point',
          base_stats: { str: 85, int: 60, ldr: 90, agi: 75, lck: 70 },
        },
        {
          id: 'enemy_strat',
          name: '적 모사',
          faction: 'enemy',
          class_id: 'strategist',
          level: 5,
          x: 2,
          y: 1,
          is_leader: false,
          ai_profile: 'support_healer',
          base_stats: { str: 40, int: 90, ldr: 60, agi: 70, lck: 75 },
        },
      ],
    };

    const state = createBattleState(stage, data);
    state.activeFaction = 'enemy';
    // Severely wound enemy_boss
    state.units[1].hp = 20;

    const action = chooseUtilityAction(state, state.units[2]);
    expect(action.kind).toBe('skill');
    if (action.kind === 'skill') {
      expect(action.skillId).toBe('heal_minor');
      expect(action.targetCoord).toEqual({ x: 2, y: 2 });
    }
  });
});
