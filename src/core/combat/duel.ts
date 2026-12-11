import type { BattleState, Rng } from '../types';
import type { DuelExchange, DuelResult, DuelTriggerDef } from '../campaign/types';
import { manhattanDistance } from '../grid/range';

/**
 * Checks whether any untriggered adjacent duel trigger is currently satisfied.
 */
export function findPendingAdjacentDuel(
  state: BattleState,
  triggers: readonly DuelTriggerDef[],
  triggeredIds: ReadonlySet<string>,
): DuelTriggerDef | null {
  for (const tr of triggers) {
    if (triggeredIds.has(tr.id)) continue;
    const a = state.units.find((u) => u.id === tr.unitA && u.hp > 0);
    const b = state.units.find((u) => u.id === tr.unitB && u.hp > 0);
    if (!a || !b) continue;
    if (manhattanDistance({ x: a.x, y: a.y }, { x: b.x, y: b.y }) === 1) {
      return tr;
    }
  }
  return null;
}

/**
 * Deterministic 3-exchange 1:1 Duel (일기토) resolution.
 * Compares STR, AGI, and level; applies decisive battle outcome (loser retreats or takes heavy damage).
 */
export function resolveDuel(
  state: BattleState,
  trigger: DuelTriggerDef,
  rng: Rng,
): DuelResult | null {
  const unitA = state.units.find((u) => u.id === trigger.unitA && u.hp > 0);
  const unitB = state.units.find((u) => u.id === trigger.unitB && u.hp > 0);
  if (!unitA || !unitB) return null;

  let scoreA = unitA.baseStats.str * 1.2 + unitA.baseStats.agi * 0.4 + unitA.level * 3;
  let scoreB = unitB.baseStats.str * 1.2 + unitB.baseStats.agi * 0.4 + unitB.level * 3;

  const exchanges: DuelExchange[] = [];
  const clashNotes = [
    '선제 일합! 칼날이 불꽃을 튀기며 부딪친다!',
    '맹렬한 연격! 빈틈을 파고드는 회심의 일격!',
    '결전의 일섬! 승부가 갈리는 최후의 교차!',
  ];

  for (let round = 1; round <= 3; round++) {
    const rollA = scoreA + rng.nextPercent() * 0.25;
    const rollB = scoreB + rng.nextPercent() * 0.25;
    if (rollA >= rollB) {
      const dmg = Math.max(15, Math.floor((unitA.baseStats.str - unitB.baseStats.ldr * 0.4) * 0.5));
      scoreA += 8;
      exchanges.push({
        round,
        attackerId: unitA.id,
        defenderId: unitB.id,
        damage: dmg,
        note: `${unitA.name} 우세 — ${clashNotes[round - 1]}`,
      });
    } else {
      const dmg = Math.max(15, Math.floor((unitB.baseStats.str - unitA.baseStats.ldr * 0.4) * 0.5));
      scoreB += 8;
      exchanges.push({
        round,
        attackerId: unitB.id,
        defenderId: unitA.id,
        damage: dmg,
        note: `${unitB.name} 우세 — ${clashNotes[round - 1]}`,
      });
    }
  }

  const winner = scoreA >= scoreB ? unitA : unitB;
  const loser = winner.id === unitA.id ? unitB : unitA;

  // In classic Cao Cao-jeon duels, winning an enemy boss duel defeats the enemy outright!
  // If the player's leader loses a duel, reduce HP severely instead of instant unfair game over.
  if (loser.faction === 'enemy') {
    loser.hp = 0;
  } else {
    loser.hp = Math.max(1, Math.floor(loser.hp * 0.35));
  }

  return {
    triggerId: trigger.id,
    unitAId: unitA.id,
    unitBId: unitB.id,
    winnerId: winner.id,
    loserId: loser.id,
    exchanges,
    rewardTreasureId: winner.faction === 'ally' ? trigger.rewardTreasureId : undefined,
  };
}
