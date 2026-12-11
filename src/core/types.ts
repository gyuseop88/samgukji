import type { DuelTriggerDef } from './campaign/types';

export type Faction = 'ally' | 'enemy';

export type StatGrade = 'S' | 'A' | 'B' | 'C';

export type AttackPattern = 'melee_4' | 'melee_8' | 'ranged_bow';

export type BattleOutcome = 'ongoing' | 'victory' | 'defeat';

export type WeatherType = 'clear' | 'cloudy' | 'rain' | 'storm' | 'snow';

export type MagicElement = 'fire' | 'wind' | 'water' | 'earth' | 'divine' | 'support';

export type AoeShape = 'single' | 'cross' | 'square3x3' | 'line6' | 'global';

export type SkillKind = 'damage' | 'heal' | 'refresh' | 'weather';

export type AiProfile = 'aggressive' | 'tactical' | 'defend_point' | 'support_healer';

export interface Coord {
  readonly x: number;
  readonly y: number;
}

export interface GeneralBaseStats {
  readonly str: number;
  readonly int: number;
  readonly ldr: number;
  readonly agi: number;
  readonly lck: number;
}

export interface CombatStats {
  readonly atk: number;
  readonly spi: number;
  readonly def: number;
  readonly agi: number;
  readonly mor: number;
}

export interface StatGrades {
  readonly atk: StatGrade;
  readonly spi: StatGrade;
  readonly def: StatGrade;
  readonly agi: StatGrade;
  readonly mor: StatGrade;
}

export interface ClassDef {
  readonly id: string;
  readonly name: string;
  readonly short_label: string;
  readonly category: string;
  readonly move: number;
  readonly base_hp: number;
  readonly hp_per_level: number;
  readonly base_mp?: number;
  readonly mp_per_level?: number;
  readonly stat_grades: StatGrades;
  readonly attack_pattern: AttackPattern;
  readonly move_cost_group: string;
  readonly terrain_affinity_group: string;
  readonly magic_damage_taken_mult: number;
  readonly learnable_skills?: readonly string[];
}

export interface TerrainDef {
  readonly id: string;
  readonly name: string;
  readonly passable: boolean;
  readonly base_stat_modifier: number;
  readonly hp_regen_rate: number;
  readonly allowed_magic_elements: readonly MagicElement[];
  readonly move_costs: Readonly<Record<string, number>>;
  readonly affinity_overrides: Readonly<Record<string, number>>;
  readonly color: string;
}

export interface SkillDef {
  readonly id: string;
  readonly name: string;
  readonly element: MagicElement;
  readonly target_team: 'enemy' | 'ally' | 'self';
  readonly kind: SkillKind;
  readonly mp_cost: number;
  readonly min_range: number;
  readonly max_range: number;
  readonly aoe_shape: AoeShape;
  readonly power_ratio: number;
  readonly accuracy: number;
  readonly always_hit: boolean;
  readonly weather_block: readonly WeatherType[];
  readonly weather_only: readonly WeatherType[];
  readonly description: string;
}

export interface TreasureHookDef {
  readonly type: string;
  readonly mult?: number;
  readonly ratio?: number;
  readonly category?: string;
  readonly pattern?: AttackPattern;
}

export interface TreasureStatBonuses {
  readonly atk?: number;
  readonly spi?: number;
  readonly def?: number;
  readonly agi?: number;
  readonly mor?: number;
  readonly move?: number;
}

export interface TreasureDef {
  readonly id: string;
  readonly name: string;
  readonly slot: 'weapon' | 'armor' | 'accessory';
  readonly rarity: 'normal' | 'treasure';
  readonly max_level: number;
  readonly stat_bonuses: TreasureStatBonuses;
  readonly hooks: readonly TreasureHookDef[];
  readonly description: string;
}

export interface StageUnitConfig {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly class_id: string;
  readonly portrait_id?: string;
  readonly level: number;
  readonly level_offset?: number;
  readonly x: number;
  readonly y: number;
  readonly is_leader: boolean;
  readonly ai_profile?: AiProfile;
  readonly base_stats: GeneralBaseStats;
  readonly hooks?: readonly string[];
  readonly treasures?: readonly string[];
  readonly bio?: string;
}

export interface StageDef {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly turn_limit: number;
  readonly weather_init?: WeatherType;
  readonly tiles: readonly (readonly string[])[];
  readonly units: readonly StageUnitConfig[];
  readonly duels?: readonly DuelTriggerDef[];
  readonly reward_treasure?: string;
  readonly treasure_levels?: Readonly<Record<string, number>>;
}

export interface GameData {
  readonly classes: ReadonlyMap<string, ClassDef>;
  readonly terrains: ReadonlyMap<string, TerrainDef>;
  readonly skills: ReadonlyMap<string, SkillDef>;
  readonly treasures: ReadonlyMap<string, TreasureDef>;
}

export interface UnitState {
  readonly id: string;
  readonly name: string;
  readonly faction: Faction;
  readonly classId: string;
  readonly portraitId: string;
  readonly level: number;
  readonly isLeader: boolean;
  readonly aiProfile: AiProfile;
  readonly anchor: Coord;
  readonly baseStats: GeneralBaseStats;
  readonly hooks: readonly string[];
  readonly treasures: readonly string[];
  readonly bio: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  acted: boolean;
  moved: boolean;
}

export interface MoveSnapshot {
  readonly unitId: string;
  readonly from: Coord;
}

export interface ReachableNode {
  readonly coord: Coord;
  readonly cost: number;
  readonly remainingMove: number;
  readonly prev: Coord | null;
  readonly canStop: boolean;
  readonly stoppedByZoc: boolean;
}

export interface AttackPreview {
  readonly attackerId: string;
  readonly defenderId: string;
  readonly expectedDamage: number;
  readonly hitRate: number;
  readonly critRate: number;
  readonly doubleRate: number;
  readonly attackerTerrainMod: number;
  readonly defenderTerrainMod: number;
  readonly canCounter: boolean;
  readonly counterExpectedDamage: number;
  readonly counterHitRate: number;
  readonly counterCritRate: number;
  readonly canRecounter: boolean;
  readonly recounterExpectedDamage: number;
  readonly pierceTargetId: string | null;
  readonly rangedImmune: boolean;
  readonly categoryBonusMult: number;
}

export interface SkillTargetPreview {
  readonly targetId: string;
  readonly expectedAmount: number;
  readonly hitRate: number;
  readonly reducedByTreasure: boolean;
}

export interface SkillPreview {
  readonly casterId: string;
  readonly skillId: string;
  readonly targetCoord: Coord;
  readonly mpCost: number;
  readonly affectedCoords: readonly Coord[];
  readonly targets: readonly SkillTargetPreview[];
}

export type BattleEvent =
  | {
      readonly type: 'unit_moved';
      readonly unitId: string;
      readonly path: readonly Coord[];
    }
  | {
      readonly type: 'move_undone';
      readonly unitId: string;
      readonly to: Coord;
    }
  | {
      readonly type: 'attack_strike';
      readonly attackerId: string;
      readonly defenderId: string;
      readonly isCounter: boolean;
      readonly isDouble: boolean;
      readonly isRecounter?: boolean;
      readonly isChain?: boolean;
      readonly isPierce?: boolean;
      readonly hit: boolean;
      readonly crit: boolean;
      readonly damage: number;
      readonly defenderHpAfter: number;
    }
  | {
      readonly type: 'skill_cast';
      readonly casterId: string;
      readonly skillId: string;
      readonly element: MagicElement;
      readonly targetCoord: Coord;
      readonly affectedCoords: readonly Coord[];
      readonly mpSpent: number;
    }
  | {
      readonly type: 'skill_hit';
      readonly casterId: string;
      readonly targetId: string;
      readonly skillId: string;
      readonly hit: boolean;
      readonly damage: number;
      readonly targetHpAfter: number;
    }
  | {
      readonly type: 'unit_healed';
      readonly casterId: string;
      readonly targetId: string;
      readonly skillId: string;
      readonly amount: number;
      readonly hpAfter: number;
    }
  | {
      readonly type: 'unit_refreshed';
      readonly casterId: string;
      readonly targetId: string;
      readonly skillId: string;
    }
  | {
      readonly type: 'weather_changed';
      readonly weather: WeatherType;
      readonly casterId?: string;
    }
  | {
      readonly type: 'unit_defeated';
      readonly unitId: string;
    }
  | {
      readonly type: 'unit_waited';
      readonly unitId: string;
    }
  | {
      readonly type: 'terrain_regen';
      readonly unitId: string;
      readonly amount: number;
      readonly hpAfter: number;
    }
  | {
      readonly type: 'turn_changed';
      readonly turn: number;
      readonly activeFaction: Faction;
    }
  | {
      readonly type: 'battle_ended';
      readonly outcome: Exclude<BattleOutcome, 'ongoing'>;
    };

export interface BattleState {
  readonly stageId: string;
  readonly stageName: string;
  readonly width: number;
  readonly height: number;
  readonly turnLimit: number;
  readonly tiles: readonly (readonly string[])[];
  readonly data: GameData;
  readonly units: UnitState[];
  readonly treasureLevels: Readonly<Record<string, number>>;
  weather: WeatherType;
  turn: number;
  activeFaction: Faction;
  outcome: BattleOutcome;
  pendingMove: MoveSnapshot | null;
}

export interface Rng {
  /** Returns float in [0, 1). */
  next(): number;
  /** Returns integer in [0, 99]. */
  nextPercent(): number;
}
