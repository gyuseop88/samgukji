import { describe, expect, it } from 'vitest';
import {
  buyStatFruit,
  createBattleState,
  createInitialCampaign,
  createNewGamePlusCampaign,
  getAllOwnedTreasureIds,
  getTreasureLevel,
  getUnitSkills,
  previewPhysicalAttack,
  upgradeTreasure,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeHookStage(units: StageDef['units'], treasureLevels?: Record<string, number>): StageDef {
  const tiles = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => 'plain'));
  return {
    id: 'test_p4',
    name: 'Phase 4 훅 테스트',
    width: 6,
    height: 6,
    turn_limit: 10,
    weather_init: 'clear',
    tiles,
    units,
    treasure_levels: treasureLevels,
  };
}

describe('Phase 4 New Treasure Hooks & Forge/Fruit Shop', () => {
  const data = loadDefaultGameData();

  it('Qinggang Sword (청공검) deals +50% damage vs cavalry and Molwoo Arrows (몰우전) enables distance-2 ranged attack', () => {
    const baseState = createBattleState(
      makeHookStage([
        {
          id: 'hero',
          name: '보병',
          faction: 'ally',
          class_id: 'infantry',
          level: 5,
          x: 1,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 80, agi: 80, lck: 70 },
          treasures: ['molwoo_arrows'],
        },
        {
          id: 'cav',
          name: '적 기병',
          faction: 'enemy',
          class_id: 'cavalry',
          level: 5,
          x: 3,
          y: 2, // Distance 2!
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 75, agi: 75, lck: 70 },
        },
      ]),
      data,
    );

    const boostedState = createBattleState(
      makeHookStage([
        {
          id: 'hero',
          name: '보병',
          faction: 'ally',
          class_id: 'infantry',
          level: 5,
          x: 1,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 80, agi: 80, lck: 70 },
          treasures: ['qinggang_sword', 'molwoo_arrows'],
        },
        {
          id: 'cav',
          name: '적 기병',
          faction: 'enemy',
          class_id: 'cavalry',
          level: 5,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 75, agi: 75, lck: 70 },
        },
      ]),
      data,
    );

    const pBase = previewPhysicalAttack(baseState, 'hero', 'cav')!;
    expect(pBase).not.toBeNull();
    expect(pBase.canCounter).toBe(false); // Cavalry cannot counter at distance 2

    const pBoost = previewPhysicalAttack(boostedState, 'hero', 'cav')!;
    expect(pBoost.categoryBonusMult).toBe(1.5);
    expect(pBoost.expectedDamage).toBeGreaterThan(Math.floor(pBase.expectedDamage * 1.4));
  });

  it('Mirror Armor (거울갑옷) nullifies ranged bow attacks completely', () => {
    const state = createBattleState(
      makeHookStage([
        {
          id: 'arc',
          name: '아군 궁병',
          faction: 'ally',
          class_id: 'archer',
          level: 5,
          x: 1,
          y: 2,
          is_leader: true,
          base_stats: { str: 88, int: 50, ldr: 65, agi: 92, lck: 75 },
        },
        {
          id: 'tank',
          name: '거울갑옷 기병',
          faction: 'enemy',
          class_id: 'cavalry',
          level: 5,
          x: 3,
          y: 2,
          is_leader: true,
          base_stats: { str: 80, int: 50, ldr: 75, agi: 75, lck: 70 },
          treasures: ['mirror_armor'],
        },
      ]),
      data,
    );

    const preview = previewPhysicalAttack(state, 'arc', 'tank')!;
    expect(preview.rangedImmune).toBe(true);
    expect(preview.expectedDamage).toBe(0);
    expect(preview.hitRate).toBe(0);
  });

  it('Heavenly Tome (둔갑천서) copies adjacent ally skills cleanly', () => {
    const state = createBattleState(
      makeHookStage([
        {
          id: 'lord',
          name: '주인공',
          faction: 'ally',
          class_id: 'warlord',
          level: 5,
          x: 2,
          y: 2,
          is_leader: true,
          base_stats: { str: 85, int: 85, ldr: 85, agi: 85, lck: 85 },
          treasures: ['heavenly_tome'],
        },
        {
          id: 'strat',
          name: '군사',
          faction: 'ally',
          class_id: 'strategist',
          level: 5,
          x: 3,
          y: 2, // Orthogonally adjacent
          is_leader: false,
          base_stats: { str: 40, int: 95, ldr: 65, agi: 75, lck: 85 },
        },
      ]),
      data,
    );

    const skills = getUnitSkills(state, state.units[0]);
    expect(skills.some((s) => s.id === 'suzaku')).toBe(true);
    expect(skills.some((s) => s.id === 'return_action')).toBe(true);
  });

  it('supports Treasure Forging (Lv.1->9), Stat Fruit Shop (+2), and NG+ All-12-Treasures start', () => {
    const camp = createInitialCampaign();
    const goldBefore = camp.gold;

    // Forge Twin Swords Lv.1 -> Lv.2 (cost 150)
    expect(getTreasureLevel(camp, 'twin_swords')).toBe(1);
    expect(upgradeTreasure(camp, 'twin_swords', data)).toBe(true);
    expect(getTreasureLevel(camp, 'twin_swords')).toBe(2);
    expect(camp.gold).toBe(goldBefore - 150);

    // Buy STR Fruit (+2 STR, cost 200)
    const strBefore = camp.roster[0].baseStats.str;
    expect(buyStatFruit(camp, 'ally_lord', 'str')).toBe(true);
    expect(camp.roster[0].baseStats.str).toBe(strBefore + 2);

    // NG+ Codex Unlock grants all 12 treasures
    const ngPlus = createNewGamePlusCampaign(data);
    expect(getAllOwnedTreasureIds(ngPlus).length).toBe(12);
  });
});
