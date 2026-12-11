import type {
  BattleEvent,
  BattleOutcome,
  BattleState,
  Coord,
  Faction,
  GameData,
  Rng,
  StageDef,
  UnitState,
  WeatherType,
} from '../types';
import { computeMaxHp, computeMaxMp, getTerrainAt } from '../combat/stats';
import { canUnitAttackTarget, executePhysicalAttack } from '../combat/damage';
import { executeSkill } from '../combat/magic';
import { computeScaledEnemyLevel } from '../combat/scaling';
import { computeReachableTiles, reconstructPath } from '../grid/pathfinding';
import { coordKey } from '../grid/range';
import { chooseUtilityAction, executeUtilityEnemyTurn } from '../ai/utilityAi';

export function createBattleState(
  stage: StageDef,
  data: GameData,
  options?: { applyTrimmedScaling?: boolean },
): BattleState {
  const allyLevels = stage.units
    .filter((u) => u.faction === 'ally')
    .map((u) => u.level);

  const units: UnitState[] = stage.units.map((cfg) => {
    const classDef = data.classes.get(cfg.class_id);
    if (!classDef) {
      throw new Error(`Unknown class_id "${cfg.class_id}" for unit "${cfg.id}"`);
    }

    const level =
      options?.applyTrimmedScaling &&
      cfg.faction === 'enemy' &&
      cfg.level_offset !== undefined
        ? computeScaledEnemyLevel(allyLevels, cfg.level_offset)
        : cfg.level;

    const maxHp = computeMaxHp(classDef, level);
    const maxMp = computeMaxMp(classDef, level);
    return {
      id: cfg.id,
      name: cfg.name,
      faction: cfg.faction,
      classId: cfg.class_id,
      portraitId: cfg.portrait_id ?? (cfg.faction === 'ally' ? 'ally_lord' : 'enemy_boss'),
      level,
      isLeader: cfg.is_leader,
      aiProfile: cfg.ai_profile ?? (cfg.is_leader ? 'defend_point' : 'tactical'),
      anchor: { x: cfg.x, y: cfg.y },
      baseStats: { ...cfg.base_stats },
      hooks: cfg.hooks ? [...cfg.hooks] : [],
      treasures: cfg.treasures ? [...cfg.treasures] : [],
      bio: cfg.bio ?? '',
      x: cfg.x,
      y: cfg.y,
      hp: maxHp,
      maxHp,
      mp: maxMp,
      maxMp,
      acted: false,
      moved: false,
    };
  });

  return {
    stageId: stage.id,
    stageName: stage.name,
    width: stage.width,
    height: stage.height,
    turnLimit: stage.turn_limit,
    tiles: stage.tiles,
    data,
    units,
    treasureLevels: stage.treasure_levels ? { ...stage.treasure_levels } : {},
    weather: stage.weather_init ?? 'clear',
    turn: 1,
    activeFaction: 'ally',
    outcome: 'ongoing',
    pendingMove: null,
  };
}

export function getAttackableTargetsForUnit(
  state: BattleState,
  unitId: string,
): UnitState[] {
  const attacker = state.units.find((u) => u.id === unitId && u.hp > 0);
  if (!attacker) return [];
  return state.units.filter((u) => canUnitAttackTarget(state, attacker, u));
}

export function moveUnit(
  state: BattleState,
  unitId: string,
  target: Coord,
): BattleEvent[] {
  if (state.outcome !== 'ongoing') return [];
  const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit || unit.faction !== state.activeFaction || unit.acted || unit.moved) {
    return [];
  }

  const reachable = computeReachableTiles(state, unitId);
  const node = reachable.get(coordKey(target));
  if (!node || !node.canStop) return [];

  const from: Coord = { x: unit.x, y: unit.y };
  const path = reconstructPath(reachable, target);

  state.pendingMove = { unitId: unit.id, from };
  unit.x = target.x;
  unit.y = target.y;
  unit.moved = true;

  return [
    {
      type: 'unit_moved',
      unitId: unit.id,
      path,
    },
  ];
}

export function undoMove(state: BattleState): BattleEvent[] {
  if (!state.pendingMove) return [];
  const { unitId, from } = state.pendingMove;
  const unit = state.units.find((u) => u.id === unitId);
  state.pendingMove = null;
  if (!unit || unit.acted) return [];

  unit.x = from.x;
  unit.y = from.y;
  unit.moved = false;

  return [
    {
      type: 'move_undone',
      unitId: unit.id,
      to: from,
    },
  ];
}

export function waitUnit(state: BattleState, unitId: string): BattleEvent[] {
  if (state.outcome !== 'ongoing') return [];
  const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit || unit.faction !== state.activeFaction || unit.acted) return [];

  unit.moved = true;
  unit.acted = true;
  state.pendingMove = null;

  const events: BattleEvent[] = [{ type: 'unit_waited', unitId: unit.id }];
  checkAndApplyAutoTurnEnd(state, events);
  return events;
}

export function attackWithUnit(
  state: BattleState,
  attackerId: string,
  defenderId: string,
  rng: Rng,
): BattleEvent[] {
  if (state.outcome !== 'ongoing') return [];
  const attacker = state.units.find((u) => u.id === attackerId && u.hp > 0);
  if (!attacker || attacker.faction !== state.activeFaction || attacker.acted) {
    return [];
  }

  const events = executePhysicalAttack(state, attackerId, defenderId, rng);
  if (events.length === 0) return [];

  const outcome = checkBattleOutcome(state);
  if (outcome !== 'ongoing') {
    state.outcome = outcome;
    events.push({ type: 'battle_ended', outcome });
    return events;
  }

  checkAndApplyAutoTurnEnd(state, events);
  return events;
}

export function castSkillWithUnit(
  state: BattleState,
  casterId: string,
  skillId: string,
  targetCoord: Coord,
  rng: Rng,
  desiredWeather?: WeatherType,
): BattleEvent[] {
  if (state.outcome !== 'ongoing') return [];
  const caster = state.units.find((u) => u.id === casterId && u.hp > 0);
  if (!caster || caster.faction !== state.activeFaction || caster.acted) {
    return [];
  }

  const events = executeSkill(state, casterId, skillId, targetCoord, rng, desiredWeather);
  if (events.length === 0) return [];

  const outcome = checkBattleOutcome(state);
  if (outcome !== 'ongoing') {
    state.outcome = outcome;
    events.push({ type: 'battle_ended', outcome });
    return events;
  }

  checkAndApplyAutoTurnEnd(state, events);
  return events;
}

export function checkBattleOutcome(state: BattleState): BattleOutcome {
  const livingAllies = state.units.filter((u) => u.faction === 'ally' && u.hp > 0);
  const livingEnemies = state.units.filter((u) => u.faction === 'enemy' && u.hp > 0);
  const allyLeaderAlive = livingAllies.some((u) => u.isLeader);

  if (livingEnemies.length === 0) {
    return 'victory';
  }
  if (livingAllies.length === 0 || !allyLeaderAlive || state.turn > state.turnLimit) {
    return 'defeat';
  }
  return 'ongoing';
}

function applyTurnStartRegen(state: BattleState, faction: Faction, events: BattleEvent[]): void {
  for (const unit of state.units) {
    if (unit.hp <= 0 || unit.faction !== faction) continue;
    if (unit.hp >= unit.maxHp) continue;
    const terrain = getTerrainAt(state, unit.x, unit.y);
    if (!terrain || terrain.hp_regen_rate <= 0) continue;

    const heal = Math.max(1, Math.floor(unit.maxHp * terrain.hp_regen_rate));
    unit.hp = Math.min(unit.maxHp, unit.hp + heal);
    events.push({
      type: 'terrain_regen',
      unitId: unit.id,
      amount: heal,
      hpAfter: unit.hp,
    });
  }
}

export function endFactionTurn(state: BattleState): BattleEvent[] {
  if (state.outcome !== 'ongoing') return [];
  const events: BattleEvent[] = [];
  state.pendingMove = null;

  const nextFaction: Faction = state.activeFaction === 'ally' ? 'enemy' : 'ally';
  if (nextFaction === 'ally') {
    state.turn += 1;
  }
  state.activeFaction = nextFaction;

  for (const unit of state.units) {
    if (unit.faction === nextFaction && unit.hp > 0) {
      unit.acted = false;
      unit.moved = false;
    }
  }

  const outcome = checkBattleOutcome(state);
  if (outcome !== 'ongoing') {
    state.outcome = outcome;
    events.push({ type: 'battle_ended', outcome });
    return events;
  }

  events.push({
    type: 'turn_changed',
    turn: state.turn,
    activeFaction: nextFaction,
  });

  applyTurnStartRegen(state, nextFaction, events);
  return events;
}

function checkAndApplyAutoTurnEnd(state: BattleState, events: BattleEvent[]): void {
  const hasUnacted = state.units.some(
    (u) => u.faction === state.activeFaction && u.hp > 0 && !u.acted,
  );
  if (!hasUnacted) {
    events.push(...endFactionTurn(state));
  }
}

/**
 * Executes a SINGLE unacted unit of the active faction using Utility AI.
 * Enables smooth sequential unit-by-unit playback in Phaser and AI-vs-AI simulations!
 */
export function stepSingleUtilityUnit(
  state: BattleState,
  rng: Rng,
): { unitId: string; events: BattleEvent[] } | null {
  if (state.outcome !== 'ongoing') return null;
  const actor = state.units.find(
    (u) => u.faction === state.activeFaction && u.hp > 0 && !u.acted,
  );
  if (!actor) return null;

  const events: BattleEvent[] = [];
  const action = chooseUtilityAction(state, actor);

  if (action.moveTile.x !== actor.x || action.moveTile.y !== actor.y) {
    events.push(...moveUnit(state, actor.id, action.moveTile));
  }

  if (action.kind === 'attack') {
    events.push(...attackWithUnit(state, actor.id, action.targetId, rng));
  } else if (action.kind === 'skill') {
    events.push(...castSkillWithUnit(state, actor.id, action.skillId, action.targetCoord, rng));
  } else {
    events.push(...waitUnit(state, actor.id));
  }

  return { unitId: actor.id, events };
}

export function runUtilityFactionTurn(state: BattleState, rng: Rng): BattleEvent[] {
  const faction = state.activeFaction;
  const events: BattleEvent[] = [];
  let safety = 0;
  while (state.outcome === 'ongoing' && state.activeFaction === faction && safety < 40) {
    const step = stepSingleUtilityUnit(state, rng);
    if (!step) break;
    events.push(...step.events);
    safety++;
  }
  return events;
}

export function runUtilityEnemyTurn(state: BattleState, rng: Rng): BattleEvent[] {
  return executeUtilityEnemyTurn(state, rng, {
    moveUnit,
    attackWithUnit,
    castSkillWithUnit,
    waitUnit,
  });
}

/** Backwards-compatible alias for Phase 1 callers */
export function runSimpleEnemyTurn(state: BattleState, rng: Rng): BattleEvent[] {
  return runUtilityEnemyTurn(state, rng);
}
