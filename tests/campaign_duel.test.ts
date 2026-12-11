import { describe, expect, it } from 'vitest';
import {
  applyAmbitionChoice,
  applyBattleVictoryRewards,
  buildStageWithCampaignRoster,
  createBattleState,
  createEmptyCodex,
  createInitialCampaign,
  createRng,
  deserializeCampaign,
  equipTreasure,
  findPendingAdjacentDuel,
  getAllOwnedTreasureIds,
  getRouteAlignment,
  mergeCodex,
  resolveDuel,
  serializeCampaign,
  unequipTreasure,
} from '../src/core';
import { loadCampaignStage, loadDefaultGameData } from '../src/core/data/loader';

describe('Phase 3 Campaign, Ambition, Equipment, Save/Load & Duel', () => {
  const data = loadDefaultGameData();

  it('tracks Paedo/Wangdo ambition gauge and swaps treasures by slot cleanly', () => {
    const campaign = createInitialCampaign();
    expect(campaign.ambition).toBe(0);
    expect(getRouteAlignment(campaign.ambition)).toBe('paedo');

    applyAmbitionChoice(campaign, -40, 'ch01_wangdo');
    expect(campaign.ambition).toBe(-40);
    expect(campaign.flags['ch01_wangdo']).toBe(true);
    expect(getRouteAlignment(campaign.ambition)).toBe('wangdo');

    // Equip Serpent Spear (weapon) onto ally_lord who already has Twin Swords (weapon)
    expect(campaign.inventoryTreasures).toContain('serpent_spear');
    const equipped = equipTreasure(campaign, 'ally_lord', 'serpent_spear', data);
    expect(equipped).toBe(true);

    const lord = campaign.roster.find((g) => g.id === 'ally_lord')!;
    expect(lord.treasures).toContain('serpent_spear');
    expect(lord.treasures).not.toContain('twin_swords');
    expect(campaign.inventoryTreasures).toContain('twin_swords');

    // Unequip returns it to inventory
    expect(unequipTreasure(campaign, 'ally_lord', 'serpent_spear')).toBe(true);
    expect(campaign.inventoryTreasures).toContain('serpent_spear');
  });

  it('triggers and resolves adjacent Duel (일기토) deterministically', () => {
    const stage = loadCampaignStage(0);
    const state = createBattleState(stage, data);
    const triggers = stage.duels ?? [];
    expect(triggers.length).toBeGreaterThan(0);

    // Initially far apart -> no duel
    expect(findPendingAdjacentDuel(state, triggers, new Set())).toBeNull();

    // Move ally_lord adjacent to enemy_boss (5, 2) -> (5, 3)
    const lord = state.units.find((u) => u.id === 'ally_lord')!;
    lord.x = 5;
    lord.y = 3;

    const pending = findPendingAdjacentDuel(state, triggers, new Set());
    expect(pending).not.toBeNull();
    expect(pending?.id).toBe('duel_ch01_lord_boss');

    const result = resolveDuel(state, pending!, createRng(42));
    expect(result).not.toBeNull();
    expect(result?.exchanges.length).toBe(3);

    // Triggered once -> ignored when in triggeredIds
    expect(findPendingAdjacentDuel(state, triggers, new Set([pending!.id]))).toBeNull();
  });

  it('persists campaign progression across chapters, serializes cleanly, and merges global Codex', () => {
    const campaign = createInitialCampaign();
    const stage1 = buildStageWithCampaignRoster(loadCampaignStage(0), campaign);
    const state1 = createBattleState(stage1, data);

    const reward = applyBattleVictoryRewards(campaign, stage1.id, state1, 'silver_armor');
    expect(reward.goldEarned).toBeGreaterThan(0);
    expect(reward.leveledUpIds.length).toBe(5);
    expect(campaign.chapterIndex).toBe(1);
    expect(campaign.roster[0].level).toBe(6);

    // Save & Load round-trip
    const saved = serializeCampaign(campaign);
    const restored = deserializeCampaign(saved);
    expect(restored).not.toBeNull();
    expect(restored?.chapterIndex).toBe(1);
    expect(restored?.roster[0].level).toBe(6);

    // Global Treasure Codex
    const codex = mergeCodex(createEmptyCodex(), getAllOwnedTreasureIds(campaign), 'wangdo');
    expect(codex.discoveredTreasures).toContain('twin_swords');
    expect(codex.discoveredTreasures).toContain('red_hare');
    expect(codex.clearedRoutes).toContain('wangdo');
  });
});
