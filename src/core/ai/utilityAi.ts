import type { AiProfile, BattleEvent, BattleState, Coord, Rng, UnitState } from '../types';
import { previewPhysicalAttack } from '../combat/damage';
import { getSkillCastableTiles, getUnitSkills, previewSkill } from '../combat/magic';
import { computeReachableTiles } from '../grid/pathfinding';
import { coordKey, manhattanDistance } from '../grid/range';
import { computeInfluenceMaps } from './influenceMap';

interface AiWeights {
  readonly wDmg: number;
  readonly wKill: number;
  readonly wCounter: number;
  readonly wTerrain: number;
  readonly wThreat: number;
  readonly wAdvance: number;
  readonly wHeal: number;
  readonly wAnchorPenalty: number;
}

const PROFILE_WEIGHTS: Readonly<Record<AiProfile, AiWeights>> = {
  aggressive: {
    wDmg: 1.4,
    wKill: 130,
    wCounter: 0.25,
    wTerrain: 0.3,
    wThreat: 4,
    wAdvance: 14,
    wHeal: 0.5,
    wAnchorPenalty: 0,
  },
  tactical: {
    wDmg: 1.2,
    wKill: 110,
    wCounter: 0.85,
    wTerrain: 0.9,
    wThreat: 14,
    wAdvance: 10,
    wHeal: 0.8,
    wAnchorPenalty: 0,
  },
  defend_point: {
    wDmg: 1.1,
    wKill: 120,
    wCounter: 0.7,
    wTerrain: 1.2,
    wThreat: 10,
    wAdvance: 1.5,
    wHeal: 0.8,
    wAnchorPenalty: 35,
  },
  support_healer: {
    wDmg: 1.0,
    wKill: 95,
    wCounter: 1.0,
    wTerrain: 0.8,
    wThreat: 22,
    wAdvance: 6,
    wHeal: 2.0,
    wAnchorPenalty: 4,
  },
};

export type AiPlannedAction =
  | {
      readonly kind: 'attack';
      readonly moveTile: Coord;
      readonly targetId: string;
      readonly score: number;
    }
  | {
      readonly kind: 'skill';
      readonly moveTile: Coord;
      readonly skillId: string;
      readonly targetCoord: Coord;
      readonly score: number;
    }
  | {
      readonly kind: 'wait';
      readonly moveTile: Coord;
      readonly score: number;
    };

export function chooseUtilityAction(
  state: BattleState,
  unit: UnitState,
): AiPlannedAction {
  const weights = PROFILE_WEIGHTS[unit.aiProfile] ?? PROFILE_WEIGHTS.tactical;
  const maps = computeInfluenceMaps(state, unit.faction);
  const opponents = state.units.filter((u) => u.hp > 0 && u.faction !== unit.faction);
  const reachable = computeReachableTiles(state, unit.id);
  const skills = getUnitSkills(state, unit);

  const origX = unit.x;
  const origY = unit.y;
  let best: AiPlannedAction = {
    kind: 'wait',
    moveTile: { x: origX, y: origY },
    score: Number.NEGATIVE_INFINITY,
  };

  const evalPositionalScore = (tile: Coord): number => {
    const terrainScore = maps.getTerrainValue(unit, tile.x, tile.y) * weights.wTerrain;
    const threatPenalty = (maps.threatMap.get(coordKey(tile)) ?? 0) * weights.wThreat;
    const anchorDist = manhattanDistance(tile, unit.anchor);
    const anchorPenalty = anchorDist * weights.wAnchorPenalty;

    let nearestOppDist = 20;
    for (const opp of opponents) {
      const d = manhattanDistance(tile, { x: opp.x, y: opp.y });
      if (d < nearestOppDist) nearestOppDist = d;
    }
    const advanceScore = (20 - nearestOppDist) * weights.wAdvance;

    return terrainScore + advanceScore - threatPenalty - anchorPenalty;
  };

  for (const node of reachable.values()) {
    if (!node.canStop) continue;
    const tile = node.coord;

    unit.x = tile.x;
    unit.y = tile.y;

    const posScore = evalPositionalScore(tile);

    // Candidate 1: Wait at tile
    if (posScore > best.score) {
      best = { kind: 'wait', moveTile: tile, score: posScore };
    }

    // Candidate 2: Physical attacks from tile
    for (const opp of opponents) {
      const preview = previewPhysicalAttack(state, unit.id, opp.id);
      if (!preview) continue;

      const killBonus = preview.expectedDamage >= opp.hp ? weights.wKill : 0;
      const noCounterBonus = preview.canCounter ? 0 : 18;
      const actionScore =
        posScore +
        preview.expectedDamage * (preview.hitRate / 100) * weights.wDmg +
        killBonus +
        noCounterBonus -
        preview.counterExpectedDamage * (preview.counterHitRate / 100) * weights.wCounter;

      if (actionScore > best.score) {
        best = { kind: 'attack', moveTile: tile, targetId: opp.id, score: actionScore };
      }
    }

    // Candidate 3: Skills (damage or heal) from tile
    for (const skill of skills) {
      if (skill.kind === 'weather' || skill.kind === 'refresh') continue;
      const castableTiles = getSkillCastableTiles(state, unit, skill);
      for (const targetCoord of castableTiles) {
        const sp = previewSkill(state, unit.id, skill.id, targetCoord);
        if (!sp || sp.targets.length === 0) continue;

        let utility = posScore;
        if (skill.kind === 'damage') {
          let totalExpectedDmg = 0;
          let killCount = 0;
          for (const tp of sp.targets) {
            const tUnit = state.units.find((u) => u.id === tp.targetId);
            totalExpectedDmg += tp.expectedAmount * (tp.hitRate / 100);
            if (tUnit && tp.expectedAmount >= tUnit.hp) {
              killCount += 1;
            }
          }
          // Bonus for hitting multiple targets with AoE
          const clusterBonus = sp.targets.length > 1 ? sp.targets.length * 16 : 0;
          utility += totalExpectedDmg * weights.wDmg + killCount * weights.wKill + clusterBonus;
        } else if (skill.kind === 'heal') {
          let totalUsefulHeal = 0;
          for (const tp of sp.targets) {
            const ally = state.units.find((u) => u.id === tp.targetId);
            if (!ally) continue;
            const missing = ally.maxHp - ally.hp;
            if (missing < ally.maxHp * 0.25) continue; // Don't waste MP healing near-full allies
            const leaderMult = ally.isLeader ? 1.4 : 1.0;
            totalUsefulHeal += Math.min(missing, tp.expectedAmount) * leaderMult;
          }
          if (totalUsefulHeal <= 0) continue;
          utility += totalUsefulHeal * weights.wHeal;
        }

        if (utility > best.score) {
          best = {
            kind: 'skill',
            moveTile: tile,
            skillId: skill.id,
            targetCoord,
            score: utility,
          };
        }
      }
    }
  }

  unit.x = origX;
  unit.y = origY;
  return best;
}

export interface EnemyActionExecutors {
  moveUnit: (state: BattleState, unitId: string, target: Coord) => BattleEvent[];
  attackWithUnit: (state: BattleState, attackerId: string, defenderId: string, rng: Rng) => BattleEvent[];
  castSkillWithUnit: (
    state: BattleState,
    casterId: string,
    skillId: string,
    targetCoord: Coord,
    rng: Rng,
  ) => BattleEvent[];
  waitUnit: (state: BattleState, unitId: string) => BattleEvent[];
}

export function executeUtilityEnemyTurn(
  state: BattleState,
  rng: Rng,
  exec: EnemyActionExecutors,
): BattleEvent[] {
  if (state.outcome !== 'ongoing' || state.activeFaction !== 'enemy') {
    return [];
  }

  const events: BattleEvent[] = [];
  const enemies = state.units.filter((u) => u.faction === 'enemy' && u.hp > 0 && !u.acted);

  for (const enemy of enemies) {
    if (state.outcome !== 'ongoing' || state.activeFaction !== 'enemy') break;
    if (enemy.hp <= 0 || enemy.acted) continue;

    const action = chooseUtilityAction(state, enemy);
    if (action.moveTile.x !== enemy.x || action.moveTile.y !== enemy.y) {
      events.push(...exec.moveUnit(state, enemy.id, action.moveTile));
    }

    if (action.kind === 'attack') {
      events.push(...exec.attackWithUnit(state, enemy.id, action.targetId, rng));
    } else if (action.kind === 'skill') {
      events.push(...exec.castSkillWithUnit(state, enemy.id, action.skillId, action.targetCoord, rng));
    } else {
      events.push(...exec.waitUnit(state, enemy.id));
    }
  }

  return events;
}
