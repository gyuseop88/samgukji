import { describe, expect, it } from 'vitest';
import {
  castSkillWithUnit,
  createBattleState,
  createRng,
  getEffectiveSkillMpCost,
  getSkillCastableTiles,
  previewSkill,
  waitUnit,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeMagicStage(
  weather: StageDef['weather_init'],
  terrain = 'plain',
  enemyTreasures: string[] = [],
  casterTreasures: string[] = [],
): StageDef {
  const tiles = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => terrain));
  return {
    id: 'test_magic',
    name: '책략 테스트',
    width: 8,
    height: 8,
    turn_limit: 10,
    weather_init: weather,
    tiles,
    units: [
      {
        id: 'caster',
        name: '군사',
        faction: 'ally',
        class_id: 'strategist',
        level: 6,
        x: 2,
        y: 4,
        is_leader: true,
        base_stats: { str: 40, int: 96, ldr: 65, agi: 75, lck: 85 },
        treasures: casterTreasures,
      },
      {
        id: 'ally_partner',
        name: '선봉장',
        faction: 'ally',
        class_id: 'cavalry',
        level: 6,
        x: 2,
        y: 5,
        is_leader: false,
        base_stats: { str: 90, int: 50, ldr: 80, agi: 80, lck: 70 },
      },
      {
        id: 'enemy_1',
        name: '적 보병',
        faction: 'enemy',
        class_id: 'infantry',
        level: 6,
        x: 4,
        y: 4,
        is_leader: true,
        base_stats: { str: 75, int: 50, ldr: 85, agi: 70, lck: 65 },
        treasures: enemyTreasures,
      },
      {
        id: 'enemy_2',
        name: '적 기병',
        faction: 'enemy',
        class_id: 'cavalry',
        level: 6,
        x: 5,
        y: 4,
        is_leader: false,
        base_stats: { str: 85, int: 45, ldr: 75, agi: 75, lck: 60 },
      },
    ],
  };
}

describe('Weather & 4-Element Magic Matrix', () => {
  const data = loadDefaultGameData();

  it('blocks fire magic in rain/storm/snow while allowing wind magic', () => {
    const state = createBattleState(makeMagicStage('rain', 'plain'), data);
    const caster = state.units[0];
    const fireSkill = data.skills.get('fire_dragon')!;
    const windSkill = data.skills.get('wind_gust')!;

    expect(getSkillCastableTiles(state, caster, fireSkill).length).toBe(0);
    expect(previewSkill(state, 'caster', 'fire_dragon', { x: 4, y: 4 })).toBeNull();

    // Wind works regardless of weather on plain
    expect(getSkillCastableTiles(state, caster, windSkill).length).toBeGreaterThan(0);
    const windPreview = previewSkill(state, 'caster', 'wind_gust', { x: 4, y: 4 });
    expect(windPreview).not.toBeNull();
    expect(windPreview?.targets.length).toBe(1);
    expect(windPreview?.targets[0].hitRate).toBe(100);
  });

  it('restricts water magic to shallow_water and earth magic to wasteland', () => {
    const plainState = createBattleState(makeMagicStage('clear', 'plain'), data);
    expect(previewSkill(plainState, 'caster', 'water_dragon', { x: 4, y: 4 })).toBeNull();
    expect(previewSkill(plainState, 'caster', 'earth_dragon', { x: 4, y: 4 })).toBeNull();

    const waterState = createBattleState(makeMagicStage('storm', 'shallow_water'), data);
    const waterPrev = previewSkill(waterState, 'caster', 'water_dragon', { x: 4, y: 4 });
    expect(waterPrev).not.toBeNull();
    expect(waterPrev?.targets.length).toBe(2); // cross hits (4,4) and (5,4)

    const wasteState = createBattleState(makeMagicStage('clear', 'wasteland'), data);
    const earthPrev = previewSkill(wasteState, 'caster', 'earth_dragon', { x: 4, y: 4 });
    expect(earthPrev).not.toBeNull();
    expect(earthPrev?.targets.length).toBe(2);
  });

  it('allows Suzaku only in clear weather regardless of terrain, and supports Weather Change + Return Action', () => {
    const rainState = createBattleState(makeMagicStage('rain', 'forest'), data);
    expect(previewSkill(rainState, 'caster', 'suzaku', { x: 4, y: 4 })).toBeNull();

    // Change weather from rain -> clear
    const wEvents = castSkillWithUnit(rainState, 'caster', 'change_weather', { x: 2, y: 4 }, createRng(1), 'clear');
    expect(rainState.weather).toBe('clear');
    expect(wEvents.some((e) => e.type === 'weather_changed' && e.weather === 'clear')).toBe(true);

    // Reset caster acted flag to verify Suzaku now works in forest under clear weather
    rainState.units[0].acted = false;
    const suzakuPrev = previewSkill(rainState, 'caster', 'suzaku', { x: 4, y: 4 });
    expect(suzakuPrev).not.toBeNull();
    expect(suzakuPrev?.targets.length).toBe(2);

    // Verify Return Action (회귀) refreshes an acted ally
    waitUnit(rainState, 'ally_partner');
    expect(rainState.units[1].acted).toBe(true);
    const rEvents = castSkillWithUnit(rainState, 'caster', 'return_action', { x: 2, y: 5 }, createRng(2));
    expect(rEvents.some((e) => e.type === 'unit_refreshed' && e.targetId === 'ally_partner')).toBe(true);
    expect(rainState.units[1].acted).toBe(false);
  });

  it('applies Silver Armor (50% magic reduction) and Feather Fan (50% MP reduction)', () => {
    const baseState = createBattleState(makeMagicStage('clear', 'plain'), data);
    const silverState = createBattleState(
      makeMagicStage('clear', 'plain', ['silver_armor'], []),
      data,
    );
    const fanState = createBattleState(
      makeMagicStage('clear', 'plain', [], ['feather_fan']),
      data,
    );

    const basePrev = previewSkill(baseState, 'caster', 'fire_dragon', { x: 4, y: 4 })!;
    const redPrev = previewSkill(silverState, 'caster', 'fire_dragon', { x: 4, y: 4 })!;

    const baseDmg = basePrev.targets.find((t) => t.targetId === 'enemy_1')!.expectedAmount;
    const redTarget = redPrev.targets.find((t) => t.targetId === 'enemy_1')!;
    expect(redTarget.reducedByTreasure).toBe(true);
    expect(redTarget.expectedAmount).toBe(Math.max(1, Math.floor(baseDmg * 0.5)));

    // Feather Fan halves MP cost (16 -> 8)
    const fireDragon = data.skills.get('fire_dragon')!;
    expect(getEffectiveSkillMpCost(baseState, baseState.units[0], fireDragon)).toBe(16);
    expect(getEffectiveSkillMpCost(fanState, fanState.units[0], fireDragon)).toBe(8);
  });
});
