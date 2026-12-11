import type { AttackPattern, BattleState, TreasureDef, TreasureHookDef, UnitState } from '../types';

export function getUnitTreasures(state: BattleState, unit: UnitState): TreasureDef[] {
  const result: TreasureDef[] = [];
  for (const tid of unit.treasures) {
    const def = state.data.treasures.get(tid);
    if (def) result.push(def);
  }
  return result;
}

export function getUnitHooks(state: BattleState, unit: UnitState): TreasureHookDef[] {
  const hooks: TreasureHookDef[] = unit.hooks.map((type) => ({ type }));
  for (const treasure of getUnitTreasures(state, unit)) {
    hooks.push(...treasure.hooks);
  }
  return hooks;
}

export function hasUnitHook(state: BattleState, unit: UnitState, hookType: string): boolean {
  return getUnitHooks(state, unit).some((h) => h.type === hookType);
}

export function getHookMult(
  state: BattleState,
  unit: UnitState,
  hookType: string,
  defaultMult = 1.0,
): number {
  let result = defaultMult;
  for (const h of getUnitHooks(state, unit)) {
    if (h.type === hookType && h.mult !== undefined) {
      result *= h.mult;
    }
  }
  return result;
}

export function getHookRatio(
  state: BattleState,
  unit: UnitState,
  hookType: string,
  defaultRatio: number,
): number {
  for (const h of getUnitHooks(state, unit)) {
    if (h.type === hookType && h.ratio !== undefined) {
      return h.ratio;
    }
  }
  return defaultRatio;
}

export function getUnitAttackPattern(
  state: BattleState,
  unit: UnitState,
): AttackPattern {
  for (const h of getUnitHooks(state, unit)) {
    if (h.type === 'on_attack_override_pattern' && h.pattern) {
      return h.pattern;
    }
  }
  const cls = state.data.classes.get(unit.classId);
  return cls?.attack_pattern ?? 'melee_4';
}

export function getCategoryBonusMult(
  state: BattleState,
  attacker: UnitState,
  defenderCategory: string,
): number {
  let mult = 1.0;
  for (const h of getUnitHooks(state, attacker)) {
    if (
      h.type === 'on_attack_bonus_vs_category' &&
      h.category === defenderCategory &&
      h.mult !== undefined
    ) {
      mult *= h.mult;
    }
  }
  return mult;
}

export interface AggregatedTreasureBonuses {
  atk: number;
  spi: number;
  def: number;
  agi: number;
  mor: number;
  move: number;
}

export function getTreasureStatBonuses(
  state: BattleState,
  unit: UnitState,
): AggregatedTreasureBonuses {
  const totals: AggregatedTreasureBonuses = {
    atk: 0,
    spi: 0,
    def: 0,
    agi: 0,
    mor: 0,
    move: 0,
  };
  for (const t of getUnitTreasures(state, unit)) {
    const lv = Math.max(1, state.treasureLevels[t.id] ?? 1);
    const extra = (lv - 1) * 3;
    if (t.stat_bonuses.atk) totals.atk += t.stat_bonuses.atk + extra;
    if (t.stat_bonuses.spi) totals.spi += t.stat_bonuses.spi + extra;
    if (t.stat_bonuses.def) totals.def += t.stat_bonuses.def + extra;
    if (t.stat_bonuses.agi) totals.agi += t.stat_bonuses.agi + extra;
    if (t.stat_bonuses.mor) totals.mor += t.stat_bonuses.mor + extra;
    if (t.stat_bonuses.move) totals.move += t.stat_bonuses.move;
  }
  return totals;
}
