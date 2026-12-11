import type { GeneralBaseStats } from '../types';

export interface CampaignGeneral {
  readonly id: string;
  readonly name: string;
  readonly classId: string;
  readonly portraitId: string;
  readonly isLeader: boolean;
  baseStats: GeneralBaseStats;
  readonly bio: string;
  level: number;
  treasures: string[];
}

export interface CampaignState {
  version: number;
  chapterIndex: number;
  /** -100 (왕도·청) .. 0 (중립) .. +100 (패도·적) */
  ambition: number;
  gold: number;
  roster: CampaignGeneral[];
  inventoryTreasures: string[];
  treasureLevels: Record<string, number>;
  flags: Record<string, boolean>;
  completedChapters: string[];
  finished: boolean;
}

export interface CodexProfile {
  discoveredTreasures: string[];
  clearedRoutes: ('paedo' | 'wangdo')[];
}

export interface RSceneActor {
  readonly id: string;
  readonly name: string;
  readonly spriteKey: string;
  readonly xPct: number;
  readonly yPct: number;
  readonly flipX?: boolean;
}

export interface RSceneChoiceOption {
  readonly label: string;
  readonly ambitionDelta: number;
  readonly setFlag?: string;
  readonly rewardTreasure?: string;
  readonly replySpeakerId: string;
  readonly replySpeakerName: string;
  readonly replyPortraitId: string;
  readonly replyText: string;
}

export type RSceneStep =
  | {
      readonly type: 'dialogue';
      readonly speakerId: string;
      readonly speakerName: string;
      readonly portraitId: string;
      readonly text: string;
    }
  | {
      readonly type: 'choice';
      readonly prompt: string;
      readonly options: readonly RSceneChoiceOption[];
    };

export interface RSceneScript {
  readonly id: string;
  readonly chapterIndex: number;
  readonly locationName: string;
  readonly backgroundKey: 'border_street' | 'camp_courtyard';
  readonly actors: readonly RSceneActor[];
  readonly steps: readonly RSceneStep[];
}

export interface DuelTriggerDef {
  readonly id: string;
  readonly unitA: string;
  readonly unitB: string;
  readonly title: string;
  readonly preLineA: string;
  readonly preLineB: string;
  readonly rewardTreasureId?: string;
}

export interface DuelExchange {
  readonly round: number;
  readonly attackerId: string;
  readonly defenderId: string;
  readonly damage: number;
  readonly note: string;
}

export interface DuelResult {
  readonly triggerId: string;
  readonly unitAId: string;
  readonly unitBId: string;
  readonly winnerId: string;
  readonly loserId: string;
  readonly exchanges: readonly DuelExchange[];
  readonly rewardTreasureId?: string;
}
