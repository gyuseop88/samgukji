import type { AttackPreview, BattleEvent, BattleState, Rng, UnitState } from '../types';
import { getUnitAt } from '../grid/pathfinding';
import { isInAttackRange } from '../grid/range';
import {
  getCategoryBonusMult,
  getHookRatio,
  getUnitAttackPattern,
  hasUnitHook,
} from './hooks';
import { computeEffectiveCombatStats } from './stats';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function calcHitRate(attackerAgi: number, defenderAgi: number): number {
  const ratio = attackerAgi / Math.max(1, defenderAgi);
  if (ratio >= 2.0) return 100;
  if (ratio <= 0.5) return 50;
  if (ratio >= 1.0) {
    return clamp(Math.round(90 + (ratio - 1.0) * 10), 30, 100);
  }
  return clamp(Math.round(50 + ((ratio - 0.5) / 0.5) * 40), 30, 100);
}

function calcDoubleRate(attackerAgi: number, defenderAgi: number): number {
  const ratio = attackerAgi / Math.max(1, defenderAgi);
  if (ratio <= 1.0) return 0;
  return clamp(Math.floor((ratio - 1.0) * 40), 0, 60);
}

function calcCritRate(
  state: BattleState,
  attacker: UnitState,
  attackerMor: number,
  defenderMor: number,
): number {
  if (hasUnitHook(state, attacker, 'on_attack_force_crit')) {
    return 100;
  }
  const ratio = attackerMor / Math.max(1, defenderMor);
  if (ratio <= 1.0) return 5;
  return clamp(Math.floor(5 + (ratio - 1.0) * 35), 5, 50);
}

function calcBasePhysicalDamage(
  attackerAtk: number,
  defenderDef: number,
  attackerLevel: number,
  categoryMult = 1.0,
): number {
  const raw = Math.max(1, Math.floor((attackerAtk - defenderDef) / 2) + attackerLevel + 25);
  return Math.max(1, Math.floor(raw * categoryMult));
}

export function canUnitAttackTarget(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState,
): boolean {
  if (attacker.hp <= 0 || defender.hp <= 0) return false;
  if (attacker.faction === defender.faction) return false;
  const pattern = getUnitAttackPattern(state, attacker);
  return isInAttackRange(
    { x: attacker.x, y: attacker.y },
    { x: defender.x, y: defender.y },
    pattern,
  );
}

export function canDefenderCounter(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState,
): boolean {
  if (hasUnitHook(state, attacker, 'on_attack_no_counter')) {
    return false;
  }
  const pattern = getUnitAttackPattern(state, defender);
  return isInAttackRange(
    { x: defender.x, y: defender.y },
    { x: attacker.x, y: attacker.y },
    pattern,
  );
}

export function findPierceTarget(
  state: BattleState,
  attacker: UnitState,
  defender: UnitState,
): UnitState | null {
  if (!hasUnitHook(state, attacker, 'on_attack_pierce_line')) {
    return null;
  }
  const dx = Math.sign(defender.x - attacker.x);
  const dy = Math.sign(defender.y - attacker.y);
  if (dx === 0 && dy === 0) return null;
  const behind = getUnitAt(state, { x: defender.x + dx, y: defender.y + dy });
  if (behind && behind.faction !== attacker.faction && behind.hp > 0) {
    return behind;
  }
  return null;
}

/**
 * Pure, immutable preview for Combat HUD and AI scoring.
 */
export function previewPhysicalAttack(
  state: BattleState,
  attackerId: string,
  defenderId: string,
): AttackPreview | null {
  const attacker = state.units.find((u) => u.id === attackerId);
  const defender = state.units.find((u) => u.id === defenderId);
  if (!attacker || !defender) return null;
  if (!canUnitAttackTarget(state, attacker, defender)) return null;

  const atkEff = computeEffectiveCombatStats(state, attacker);
  const defEff = computeEffectiveCombatStats(state, defender);
  const atkPattern = getUnitAttackPattern(state, attacker);
  const defClass = state.data.classes.get(defender.classId);
  const atkClass = state.data.classes.get(attacker.classId);

  const rangedImmune =
    atkPattern === 'ranged_bow' && hasUnitHook(state, defender, 'on_ranged_immune');
  const categoryBonusMult = defClass
    ? getCategoryBonusMult(state, attacker, defClass.category)
    : 1.0;

  const expectedDamage = rangedImmune
    ? 0
    : calcBasePhysicalDamage(atkEff.stats.atk, defEff.stats.def, attacker.level, categoryBonusMult);
  const hitRate = rangedImmune ? 0 : calcHitRate(atkEff.stats.agi, defEff.stats.agi);
  const critRate = calcCritRate(state, attacker, atkEff.stats.mor, defEff.stats.mor);
  const doubleRate = rangedImmune ? 0 : calcDoubleRate(atkEff.stats.agi, defEff.stats.agi);

  const canCounter = canDefenderCounter(state, attacker, defender);
  const defPattern = getUnitAttackPattern(state, defender);
  const counterRangedImmune =
    defPattern === 'ranged_bow' && hasUnitHook(state, attacker, 'on_ranged_immune');
  const counterCatMult = atkClass
    ? getCategoryBonusMult(state, defender, atkClass.category)
    : 1.0;

  const counterExpectedDamage =
    canCounter && !counterRangedImmune
      ? calcBasePhysicalDamage(defEff.stats.atk, atkEff.stats.def, defender.level, counterCatMult)
      : 0;
  const counterHitRate =
    canCounter && !counterRangedImmune ? calcHitRate(defEff.stats.agi, atkEff.stats.agi) : 0;
  const counterCritRate = canCounter
    ? calcCritRate(state, defender, defEff.stats.mor, atkEff.stats.mor)
    : 0;

  const canRecounter =
    canCounter && !rangedImmune && hasUnitHook(state, attacker, 'on_counter_recounter');
  const recounterRatio = getHookRatio(state, attacker, 'on_counter_recounter', 0.75);
  const recounterExpectedDamage = canRecounter
    ? Math.max(1, Math.floor(expectedDamage * recounterRatio))
    : 0;

  const pierceTarget = findPierceTarget(state, attacker, defender);

  return {
    attackerId,
    defenderId,
    expectedDamage,
    hitRate,
    critRate,
    doubleRate,
    attackerTerrainMod: atkEff.terrainMod,
    defenderTerrainMod: defEff.terrainMod,
    canCounter,
    counterExpectedDamage,
    counterHitRate,
    counterCritRate,
    canRecounter,
    recounterExpectedDamage,
    pierceTargetId: pierceTarget ? pierceTarget.id : null,
    rangedImmune,
    categoryBonusMult,
  };
}

function resolveSingleStrike(
  attacker: UnitState,
  defender: UnitState,
  baseDamage: number,
  hitRate: number,
  critRate: number,
  flags: {
    isCounter: boolean;
    isDouble: boolean;
    isRecounter?: boolean;
    isChain?: boolean;
    isPierce?: boolean;
  },
  rng: Rng,
  events: BattleEvent[],
): void {
  if (baseDamage <= 0 || hitRate <= 0) {
    events.push({
      type: 'attack_strike',
      attackerId: attacker.id,
      defenderId: defender.id,
      ...flags,
      hit: false,
      crit: false,
      damage: 0,
      defenderHpAfter: defender.hp,
    });
    return;
  }

  const hit = rng.nextPercent() < hitRate;
  if (!hit) {
    events.push({
      type: 'attack_strike',
      attackerId: attacker.id,
      defenderId: defender.id,
      ...flags,
      hit: false,
      crit: false,
      damage: 0,
      defenderHpAfter: defender.hp,
    });
    return;
  }

  const crit = rng.nextPercent() < critRate;
  const damage = Math.max(1, crit ? Math.floor(baseDamage * 1.5) : baseDamage);
  defender.hp = Math.max(0, defender.hp - damage);

  events.push({
    type: 'attack_strike',
    attackerId: attacker.id,
    defenderId: defender.id,
    ...flags,
    hit: true,
    crit,
    damage,
    defenderHpAfter: defender.hp,
  });

  if (defender.hp === 0) {
    events.push({
      type: 'unit_defeated',
      unitId: defender.id,
    });
  }
}

export function executePhysicalAttack(
  state: BattleState,
  attackerId: string,
  defenderId: string,
  rng: Rng,
): BattleEvent[] {
  const preview = previewPhysicalAttack(state, attackerId, defenderId);
  if (!preview) return [];

  const attacker = state.units.find((u) => u.id === attackerId)!;
  const defender = state.units.find((u) => u.id === defenderId)!;
  const events: BattleEvent[] = [];

  // Primary strike
  resolveSingleStrike(
    attacker,
    defender,
    preview.expectedDamage,
    preview.hitRate,
    preview.critRate,
    { isCounter: false, isDouble: false },
    rng,
    events,
  );

  // Pierce strike (장팔사모)
  if (preview.pierceTargetId) {
    const pierceTarget = state.units.find((u) => u.id === preview.pierceTargetId && u.hp > 0);
    if (pierceTarget) {
      const atkEff = computeEffectiveCombatStats(state, attacker);
      const pDefEff = computeEffectiveCombatStats(state, pierceTarget);
      const pDefClass = state.data.classes.get(pierceTarget.classId);
      const pCatMult = pDefClass
        ? getCategoryBonusMult(state, attacker, pDefClass.category)
        : 1.0;
      const pDamage = calcBasePhysicalDamage(
        atkEff.stats.atk,
        pDefEff.stats.def,
        attacker.level,
        pCatMult,
      );
      const pHit = calcHitRate(atkEff.stats.agi, pDefEff.stats.agi);
      const pCrit = calcCritRate(state, attacker, atkEff.stats.mor, pDefEff.stats.mor);
      resolveSingleStrike(
        attacker,
        pierceTarget,
        pDamage,
        pHit,
        pCrit,
        { isCounter: false, isDouble: false, isPierce: true },
        rng,
        events,
      );
    }
  }

  // Optional Double Attack
  if (defender.hp > 0 && preview.doubleRate > 0 && rng.nextPercent() < preview.doubleRate) {
    resolveSingleStrike(
      attacker,
      defender,
      preview.expectedDamage,
      preview.hitRate,
      preview.critRate,
      { isCounter: false, isDouble: true },
      rng,
      events,
    );
  }

  // Counterattack
  if (defender.hp > 0 && preview.canCounter) {
    resolveSingleStrike(
      defender,
      attacker,
      preview.counterExpectedDamage,
      preview.counterHitRate,
      preview.counterCritRate,
      { isCounter: true, isDouble: false },
      rng,
      events,
    );

    // Recounter (자웅일대검)
    if (attacker.hp > 0 && defender.hp > 0 && preview.canRecounter) {
      resolveSingleStrike(
        attacker,
        defender,
        preview.recounterExpectedDamage,
        preview.hitRate,
        preview.critRate,
        { isCounter: false, isDouble: false, isRecounter: true },
        rng,
        events,
      );
    }
  }

  // Chain Attack on Kill (방천화극)
  if (
    defender.hp === 0 &&
    attacker.hp > 0 &&
    hasUnitHook(state, attacker, 'on_kill_chain_attack')
  ) {
    const chainCandidate = state.units.find(
      (u) => u.id !== defender.id && canUnitAttackTarget(state, attacker, u),
    );
    if (chainCandidate) {
      const chainPreview = previewPhysicalAttack(state, attacker.id, chainCandidate.id);
      if (chainPreview) {
        resolveSingleStrike(
          attacker,
          chainCandidate,
          chainPreview.expectedDamage,
          chainPreview.hitRate,
          chainPreview.critRate,
          { isCounter: false, isDouble: false, isChain: true },
          rng,
          events,
        );
      }
    }
  }

  attacker.acted = true;
  attacker.moved = true;
  state.pendingMove = null;

  return events;
}
