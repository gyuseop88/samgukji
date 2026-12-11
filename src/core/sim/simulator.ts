import type { BattleOutcome, GameData, StageDef } from '../types';
import { createRng } from '../rng';
import { createBattleState, runUtilityFactionTurn } from '../turn/stateMachine';

export interface SingleSimResult {
  readonly outcome: BattleOutcome;
  readonly turns: number;
  readonly survivingAllies: number;
  readonly survivingEnemies: number;
  readonly allyDamageDealt: number;
  readonly enemyDamageDealt: number;
}

export interface StageBalanceReport {
  readonly stageId: string;
  readonly stageName: string;
  readonly runs: number;
  readonly winRate: number;
  readonly avgTurns: number;
  readonly avgSurvivingAllies: number;
  readonly avgSurvivingEnemies: number;
  readonly avgAllyDamage: number;
  readonly verdict: 'Balanced' | 'Too Easy' | 'Too Hard';
}

export function runSingleHeadlessBattle(
  stage: StageDef,
  data: GameData,
  seed: number,
  options?: { applyTrimmedScaling?: boolean },
): SingleSimResult {
  const state = createBattleState(stage, data, options);
  // Set allies to tactical/aggressive AI profiles for headless AI-vs-AI testing
  for (const u of state.units) {
    if (u.faction === 'ally') {
      // Strategist supports/casts, others fight tactically
      if (u.classId === 'strategist') {
        (u as { aiProfile: string }).aiProfile = 'support_healer';
      } else {
        (u as { aiProfile: string }).aiProfile = 'tactical';
      }
    }
  }

  const rng = createRng(seed);
  let allyDamageDealt = 0;
  let enemyDamageDealt = 0;
  let guard = 0;

  while (state.outcome === 'ongoing' && guard < 120) {
    const events = runUtilityFactionTurn(state, rng);
    for (const ev of events) {
      if (ev.type === 'attack_strike' && ev.hit) {
        const atk = state.units.find((u) => u.id === ev.attackerId);
        if (atk?.faction === 'ally') allyDamageDealt += ev.damage;
        else if (atk?.faction === 'enemy') enemyDamageDealt += ev.damage;
      } else if (ev.type === 'skill_hit' && ev.hit) {
        const caster = state.units.find((u) => u.id === ev.casterId);
        if (caster?.faction === 'ally') allyDamageDealt += ev.damage;
        else if (caster?.faction === 'enemy') enemyDamageDealt += ev.damage;
      }
    }
    guard++;
  }

  return {
    outcome: state.outcome,
    turns: state.turn,
    survivingAllies: state.units.filter((u) => u.faction === 'ally' && u.hp > 0).length,
    survivingEnemies: state.units.filter((u) => u.faction === 'enemy' && u.hp > 0).length,
    allyDamageDealt,
    enemyDamageDealt,
  };
}

export function runMonteCarloBalanceSuite(
  stages: readonly StageDef[],
  data: GameData,
  runsPerStage = 40,
  baseSeed = 1000,
): StageBalanceReport[] {
  return stages.map((stage, stageIdx) => {
    let wins = 0;
    let totalTurns = 0;
    let totalAllies = 0;
    let totalEnemies = 0;
    let totalDmg = 0;

    for (let i = 0; i < runsPerStage; i++) {
      const res = runSingleHeadlessBattle(
        stage,
        data,
        baseSeed + stageIdx * 10000 + i,
        { applyTrimmedScaling: true },
      );
      if (res.outcome === 'victory') wins++;
      totalTurns += res.turns;
      totalAllies += res.survivingAllies;
      totalEnemies += res.survivingEnemies;
      totalDmg += res.allyDamageDealt;
    }

    const winRate = wins / Math.max(1, runsPerStage);
    const verdict: StageBalanceReport['verdict'] =
      winRate > 0.92 ? 'Too Easy' : winRate < 0.35 ? 'Too Hard' : 'Balanced';

    return {
      stageId: stage.id,
      stageName: stage.name,
      runs: runsPerStage,
      winRate,
      avgTurns: Number((totalTurns / runsPerStage).toFixed(2)),
      avgSurvivingAllies: Number((totalAllies / runsPerStage).toFixed(2)),
      avgSurvivingEnemies: Number((totalEnemies / runsPerStage).toFixed(2)),
      avgAllyDamage: Math.round(totalDmg / runsPerStage),
      verdict,
    };
  });
}

export function formatBalanceReportMarkdown(reports: readonly StageBalanceReport[]): string {
  const rows = reports.map(
    (r) =>
      `| ${r.stageName} (\`${r.stageId}\`) | ${r.runs}판 | ${Math.round(r.winRate * 100)}% | ${r.avgTurns}턴 | ${r.avgSurvivingAllies}명 | ${r.avgAllyDamage} | **${r.verdict}** |`,
  );

  return [
    '# 자동 밸런싱 시뮬레이션 리포트 (Phase 4 Headless Monte Carlo)',
    '',
    '> 순수 시뮬레이션 코어(`src/core/`)에서 아군 유틸리티 AI vs 적군 유틸리티 AI로 자동 실행한 통계입니다.',
    '',
    '| 스테이지 | 시뮬레이션 횟수 | AI 승률 | 평균 클리어 턴 | 아군 평균 생존 | 아군 평균 누적 피해 | 판정 |',
    '|---|---:|---:|---:|---:|---:|---|',
    ...rows,
    '',
    '- 판정 기준 (AI vs AI 기준): `35% ~ 92%` = Balanced (인간 플레이어 기준 적정 도전감), `> 92%` = Too Easy, `< 35%` = Too Hard.',
  ].join('\n');
}
