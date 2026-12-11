import type {
  BattleState,
  ClassDef,
  CombatStats,
  StatGrade,
  TerrainDef,
  UnitState,
} from '../types';
import { getTreasureStatBonuses } from './hooks';

const GRADE_BASE: Readonly<Record<StatGrade, number>> = {
  S: 80,
  A: 70,
  B: 60,
  C: 40,
};

const GRADE_GROWTH: Readonly<Record<StatGrade, number>> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

const GRADE_THRESHOLD: Readonly<Record<StatGrade, number>> = {
  S: 90,
  A: 70,
  B: 50,
  C: 70,
};

function calcSingleStat(
  generalStat: number,
  grade: StatGrade,
  level: number,
): number {
  const thresholdBonus = generalStat >= GRADE_THRESHOLD[grade] ? 1 : 0;
  const growth = GRADE_GROWTH[grade] + thresholdBonus;
  return Math.floor(generalStat / 2) + GRADE_BASE[grade] + (level - 1) * growth;
}

export function computeMaxHp(classDef: ClassDef, level: number): number {
  return classDef.base_hp + (level - 1) * classDef.hp_per_level;
}

export function computeMaxMp(classDef: ClassDef, level: number): number {
  const baseMp = classDef.base_mp ?? 20;
  const perLevel = classDef.mp_per_level ?? 2;
  return baseMp + (level - 1) * perLevel;
}

export function computeBaseCombatStats(
  unit: UnitState,
  classDef: ClassDef,
  state?: BattleState,
): CombatStats {
  const bonus = state
    ? getTreasureStatBonuses(state, unit)
    : { atk: 0, spi: 0, def: 0, agi: 0, mor: 0, move: 0 };

  return {
    atk: calcSingleStat(unit.baseStats.str, classDef.stat_grades.atk, unit.level) + bonus.atk,
    spi: calcSingleStat(unit.baseStats.int, classDef.stat_grades.spi, unit.level) + bonus.spi,
    def: calcSingleStat(unit.baseStats.ldr, classDef.stat_grades.def, unit.level) + bonus.def,
    agi: calcSingleStat(unit.baseStats.agi, classDef.stat_grades.agi, unit.level) + bonus.agi,
    mor: calcSingleStat(unit.baseStats.lck, classDef.stat_grades.mor, unit.level) + bonus.mor,
  };
}

export function getTerrainAt(
  state: BattleState,
  x: number,
  y: number,
): TerrainDef | undefined {
  const id = state.tiles[y]?.[x];
  return id ? state.data.terrains.get(id) : undefined;
}

export function getTerrainModifier(
  terrain: TerrainDef | undefined,
  classDef: ClassDef,
): number {
  if (!terrain) return 1.0;
  const override = terrain.affinity_overrides[classDef.terrain_affinity_group];
  return override !== undefined ? override : terrain.base_stat_modifier;
}

export function getTerrainModifierLabel(modifier: number): string {
  const pct = Math.round(modifier * 100);
  if (pct >= 120) return `${pct}% ★`;
  if (pct >= 110) return `${pct}% ◎`;
  if (pct >= 100) return `${pct}% ○`;
  if (pct >= 90) return `${pct}% △`;
  return `${pct}% X`;
}

export function computeEffectiveCombatStats(
  state: BattleState,
  unit: UnitState,
): { stats: CombatStats; terrainMod: number } {
  const classDef = state.data.classes.get(unit.classId);
  if (!classDef) {
    throw new Error(`Unknown classId: ${unit.classId}`);
  }
  const base = computeBaseCombatStats(unit, classDef, state);
  const terrain = getTerrainAt(state, unit.x, unit.y);
  const terrainMod = getTerrainModifier(terrain, classDef);

  return {
    terrainMod,
    stats: {
      atk: Math.floor(base.atk * terrainMod),
      spi: Math.floor(base.spi * terrainMod),
      def: Math.floor(base.def * terrainMod),
      agi: Math.floor(base.agi * terrainMod),
      mor: Math.floor(base.mor * terrainMod),
    },
  };
}
