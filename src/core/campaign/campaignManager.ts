import type { BattleState, GameData, GeneralBaseStats, StageDef, StageUnitConfig } from '../types';
import type { CampaignGeneral, CampaignState, CodexProfile } from './types';

export const CHAPTER_STAGE_IDS = [
  'ch01_border_gate',
  'ch02_river_ambush',
  'ch03_wasteland_citadel',
  'ch04_canyon_ambush',
  'ch05_imperial_capital',
] as const;

export const FRUIT_COST = 200;
export const FRUIT_STAT_GAIN = 2;

export const INITIAL_ROSTER: readonly CampaignGeneral[] = [
  {
    id: 'ally_lord',
    name: '주인공',
    classId: 'warlord',
    portraitId: 'ally_lord',
    isLeader: true,
    level: 5,
    baseStats: { str: 88, int: 84, ldr: 90, agi: 85, lck: 86 },
    treasures: ['twin_swords', 'imperial_seal'],
    bio: '난세의 변방에서 뜻을 세운 오리지널 군주. 패도와 왕도 사이에서 자신만의 천하를 연다.',
  },
  {
    id: 'ally_infantry',
    name: '호위대장',
    classId: 'infantry',
    portraitId: 'ally_infantry',
    isLeader: false,
    level: 5,
    baseStats: { str: 78, int: 60, ldr: 90, agi: 72, lck: 70 },
    treasures: ['green_dragon_blade', 'silver_armor'],
    bio: '철벽의 방패로 전열을 틀어막고 대각선 무반격 참격으로 적진을 흔드는 베테랑 보병장.',
  },
  {
    id: 'ally_cavalry',
    name: '선봉장',
    classId: 'cavalry',
    portraitId: 'ally_lord',
    isLeader: false,
    level: 5,
    baseStats: { str: 92, int: 52, ldr: 78, agi: 82, lck: 68 },
    treasures: ['sky_piercer', 'red_hare'],
    bio: '적토마로 적 전열의 ZOC를 뚫고 방천화극 연쇄 격파를 노리는 최정예 기병 돌격대장.',
  },
  {
    id: 'ally_archer',
    name: '궁수대장',
    classId: 'archer',
    portraitId: 'ally_infantry',
    isLeader: false,
    level: 5,
    baseStats: { str: 84, int: 64, ldr: 65, agi: 92, lck: 74 },
    treasures: [],
    bio: '간접 사거리에서 적의 반격 없이 치명적인 화살비를 퍼붓는 신궁.',
  },
  {
    id: 'ally_strategist',
    name: '군사',
    classId: 'strategist',
    portraitId: 'ally_strategist',
    isLeader: false,
    level: 5,
    baseStats: { str: 42, int: 95, ldr: 66, agi: 74, lck: 84 },
    treasures: ['feather_fan'],
    bio: '날씨와 지형을 꿰뚫어 보며 화룡·주작·회귀·기상변화로 전세를 뒤집는 천재 책사.',
  },
];

export function createInitialCampaign(): CampaignState {
  return {
    version: 2,
    chapterIndex: 0,
    ambition: 0,
    gold: 600,
    roster: INITIAL_ROSTER.map((g) => ({
      ...g,
      baseStats: { ...g.baseStats },
      treasures: [...g.treasures],
    })),
    inventoryTreasures: ['serpent_spear'],
    treasureLevels: {},
    flags: {},
    completedChapters: [],
    finished: false,
  };
}

/**
 * Codex Completion Bonus (보물도감 완성 특전): Start a New Game+ with all 12 treasures!
 */
export function createNewGamePlusCampaign(data: GameData): CampaignState {
  const camp = createInitialCampaign();
  const owned = new Set(getAllOwnedTreasureIds(camp));
  for (const tid of data.treasures.keys()) {
    if (!owned.has(tid)) {
      camp.inventoryTreasures.push(tid);
      owned.add(tid);
    }
  }
  camp.gold = 1200;
  camp.flags['ng_plus_all_treasures'] = true;
  return camp;
}

export function getAllOwnedTreasureIds(campaign: CampaignState): string[] {
  const set = new Set<string>(campaign.inventoryTreasures);
  for (const g of campaign.roster) {
    for (const t of g.treasures) set.add(t);
  }
  return [...set];
}

export function getTreasureLevel(campaign: CampaignState, treasureId: string): number {
  return Math.max(1, campaign.treasureLevels[treasureId] ?? 1);
}

export function getTreasureUpgradeCost(currentLevel: number): number {
  return currentLevel * 150;
}

export function upgradeTreasure(
  campaign: CampaignState,
  treasureId: string,
  data: GameData,
): boolean {
  const def = data.treasures.get(treasureId);
  if (!def) return false;
  if (!getAllOwnedTreasureIds(campaign).includes(treasureId)) return false;

  const lv = getTreasureLevel(campaign, treasureId);
  if (lv >= def.max_level) return false;

  const cost = getTreasureUpgradeCost(lv);
  if (campaign.gold < cost) return false;

  campaign.gold -= cost;
  campaign.treasureLevels[treasureId] = lv + 1;
  return true;
}

export type StatKey = keyof GeneralBaseStats;

export function buyStatFruit(
  campaign: CampaignState,
  generalId: string,
  statKey: StatKey,
): boolean {
  if (campaign.gold < FRUIT_COST) return false;
  const general = campaign.roster.find((g) => g.id === generalId);
  if (!general) return false;
  const current = general.baseStats[statKey];
  if (current >= 100) return false;

  campaign.gold -= FRUIT_COST;
  general.baseStats = {
    ...general.baseStats,
    [statKey]: Math.min(100, current + FRUIT_STAT_GAIN),
  };
  return true;
}

export function applyAmbitionChoice(
  campaign: CampaignState,
  delta: number,
  setFlag?: string,
  rewardTreasure?: string,
): void {
  campaign.ambition = Math.max(-100, Math.min(100, campaign.ambition + delta));
  if (setFlag) {
    campaign.flags[setFlag] = true;
  }
  if (rewardTreasure && !getAllOwnedTreasureIds(campaign).includes(rewardTreasure)) {
    campaign.inventoryTreasures.push(rewardTreasure);
  }
}

export function getRouteAlignment(ambition: number): 'paedo' | 'wangdo' {
  return ambition >= 0 ? 'paedo' : 'wangdo';
}

export function equipTreasure(
  campaign: CampaignState,
  generalId: string,
  treasureId: string,
  data: GameData,
): boolean {
  const general = campaign.roster.find((g) => g.id === generalId);
  const treasureDef = data.treasures.get(treasureId);
  if (!general || !treasureDef) return false;

  const invIdx = campaign.inventoryTreasures.indexOf(treasureId);
  if (invIdx === -1) return false;

  const existingSameSlot = general.treasures.find((tid) => {
    const existingDef = data.treasures.get(tid);
    return existingDef?.slot === treasureDef.slot;
  });

  if (existingSameSlot) {
    general.treasures = general.treasures.filter((tid) => tid !== existingSameSlot);
    campaign.inventoryTreasures.push(existingSameSlot);
  }

  const freshIdx = campaign.inventoryTreasures.indexOf(treasureId);
  if (freshIdx !== -1) {
    campaign.inventoryTreasures.splice(freshIdx, 1);
  }
  general.treasures.push(treasureId);
  return true;
}

export function unequipTreasure(
  campaign: CampaignState,
  generalId: string,
  treasureId: string,
): boolean {
  const general = campaign.roster.find((g) => g.id === generalId);
  if (!general) return false;
  const idx = general.treasures.indexOf(treasureId);
  if (idx === -1) return false;

  general.treasures.splice(idx, 1);
  campaign.inventoryTreasures.push(treasureId);
  return true;
}

export function buildStageWithCampaignRoster(
  stage: StageDef,
  campaign: CampaignState,
): StageDef {
  const rosterMap = new Map(campaign.roster.map((g) => [g.id, g]));
  const units: StageUnitConfig[] = stage.units.map((u) => {
    if (u.faction !== 'ally') return u;
    const saved = rosterMap.get(u.id);
    if (!saved) return u;
    return {
      ...u,
      name: saved.name,
      class_id: saved.classId,
      portrait_id: saved.portraitId,
      level: saved.level,
      base_stats: { ...saved.baseStats },
      treasures: [...saved.treasures],
      bio: saved.bio,
    };
  });

  return {
    ...stage,
    units,
    treasure_levels: { ...campaign.treasureLevels },
  };
}

export interface ChapterRewardSummary {
  readonly goldEarned: number;
  readonly leveledUpIds: readonly string[];
  readonly rewardTreasureId?: string;
  readonly campaignCompleted: boolean;
}

export function applyBattleVictoryRewards(
  campaign: CampaignState,
  stageId: string,
  battleState: BattleState,
  rewardTreasureId?: string,
): ChapterRewardSummary {
  const goldEarned = 350 + campaign.chapterIndex * 150;
  campaign.gold += goldEarned;

  const leveledUpIds: string[] = [];
  for (const g of campaign.roster) {
    const battleUnit = battleState.units.find((u) => u.id === g.id);
    if (battleUnit && battleUnit.hp > 0) {
      g.level += 1;
      leveledUpIds.push(g.id);
    }
  }

  if (rewardTreasureId && !getAllOwnedTreasureIds(campaign).includes(rewardTreasureId)) {
    campaign.inventoryTreasures.push(rewardTreasureId);
  }

  if (!campaign.completedChapters.includes(stageId)) {
    campaign.completedChapters.push(stageId);
  }

  let campaignCompleted = false;
  if (campaign.chapterIndex + 1 < CHAPTER_STAGE_IDS.length) {
    campaign.chapterIndex += 1;
  } else {
    campaign.finished = true;
    campaignCompleted = true;
  }

  return {
    goldEarned,
    leveledUpIds,
    rewardTreasureId,
    campaignCompleted,
  };
}

export function serializeCampaign(campaign: CampaignState): string {
  return JSON.stringify(campaign);
}

export function deserializeCampaign(raw: string): CampaignState | null {
  try {
    const parsed = JSON.parse(raw) as Partial<CampaignState>;
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof parsed.chapterIndex !== 'number' ||
      !Array.isArray(parsed.roster)
    ) {
      return null;
    }
    return {
      version: parsed.version ?? 2,
      chapterIndex: Math.max(0, Math.min(CHAPTER_STAGE_IDS.length - 1, parsed.chapterIndex)),
      ambition: typeof parsed.ambition === 'number' ? parsed.ambition : 0,
      gold: typeof parsed.gold === 'number' ? parsed.gold : 600,
      roster: parsed.roster,
      inventoryTreasures: Array.isArray(parsed.inventoryTreasures) ? parsed.inventoryTreasures : [],
      treasureLevels: parsed.treasureLevels ?? {},
      flags: parsed.flags ?? {},
      completedChapters: Array.isArray(parsed.completedChapters) ? parsed.completedChapters : [],
      finished: Boolean(parsed.finished),
    };
  } catch {
    return null;
  }
}

export function createEmptyCodex(): CodexProfile {
  return {
    discoveredTreasures: [],
    clearedRoutes: [],
  };
}

export function mergeCodex(
  codex: CodexProfile,
  discoveredTreasureIds: readonly string[],
  clearedRoute?: 'paedo' | 'wangdo',
): CodexProfile {
  const tSet = new Set(codex.discoveredTreasures);
  for (const tid of discoveredTreasureIds) tSet.add(tid);

  const rSet = new Set(codex.clearedRoutes);
  if (clearedRoute) rSet.add(clearedRoute);

  return {
    discoveredTreasures: [...tSet],
    clearedRoutes: [...rSet],
  };
}
