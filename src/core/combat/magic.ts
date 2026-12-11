import type {
  AoeShape,
  BattleEvent,
  BattleState,
  Coord,
  Rng,
  SkillDef,
  SkillPreview,
  SkillTargetPreview,
  UnitState,
  WeatherType,
} from '../types';
import { getUnitAt } from '../grid/pathfinding';
import { isInBounds, manhattanDistance } from '../grid/range';
import { getHookMult, hasUnitHook } from './hooks';
import { computeEffectiveCombatStats, getTerrainAt } from './stats';

export function getUnitSkills(state: BattleState, unit: UnitState): SkillDef[] {
  const seen = new Set<string>();
  const list: SkillDef[] = [];

  const addSkillsFromClass = (classId: string) => {
    const cls = state.data.classes.get(classId);
    if (!cls?.learnable_skills) return;
    for (const sid of cls.learnable_skills) {
      if (seen.has(sid)) continue;
      const skill = state.data.skills.get(sid);
      if (skill) {
        seen.add(sid);
        list.push(skill);
      }
    }
  };

  addSkillsFromClass(unit.classId);

  // Heavenly Tome (둔갑천서): copy skills of orthogonally adjacent living allies!
  if (hasUnitHook(state, unit, 'on_skill_copy_adjacent')) {
    for (const ally of state.units) {
      if (ally.hp <= 0 || ally.faction !== unit.faction || ally.id === unit.id) continue;
      if (manhattanDistance({ x: unit.x, y: unit.y }, { x: ally.x, y: ally.y }) === 1) {
        addSkillsFromClass(ally.classId);
      }
    }
  }

  return list;
}

export function getEffectiveSkillMpCost(
  state: BattleState,
  caster: UnitState,
  skill: SkillDef,
): number {
  const mult = getHookMult(state, caster, 'on_skill_mp_reduce', 1.0);
  return Math.max(1, Math.floor(skill.mp_cost * mult));
}

export function isWeatherAllowedForSkill(weather: WeatherType, skill: SkillDef): boolean {
  if (skill.weather_block.includes(weather)) return false;
  if (skill.weather_only.length > 0 && !skill.weather_only.includes(weather)) return false;
  return true;
}

export function isTerrainAllowedForSkill(
  state: BattleState,
  coord: Coord,
  skill: SkillDef,
): boolean {
  if (skill.element === 'divine' || skill.element === 'support') return true;
  const terrain = getTerrainAt(state, coord.x, coord.y);
  if (!terrain) return false;
  return terrain.allowed_magic_elements.includes(skill.element);
}

export function getSkillAoeCoords(
  casterPos: Coord,
  targetPos: Coord,
  shape: AoeShape,
  width: number,
  height: number,
): Coord[] {
  const coords: Coord[] = [];
  const pushIfValid = (x: number, y: number) => {
    if (isInBounds({ x, y }, width, height)) {
      coords.push({ x, y });
    }
  };

  switch (shape) {
    case 'single':
      pushIfValid(targetPos.x, targetPos.y);
      break;
    case 'cross':
      pushIfValid(targetPos.x, targetPos.y);
      pushIfValid(targetPos.x, targetPos.y - 1);
      pushIfValid(targetPos.x + 1, targetPos.y);
      pushIfValid(targetPos.x, targetPos.y + 1);
      pushIfValid(targetPos.x - 1, targetPos.y);
      break;
    case 'square3x3':
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          pushIfValid(targetPos.x + dx, targetPos.y + dy);
        }
      }
      break;
    case 'line6': {
      const dx = Math.sign(targetPos.x - casterPos.x);
      const dy = Math.sign(targetPos.y - casterPos.y);
      if (dx === 0 && dy === 0) break;
      for (let step = 1; step <= 6; step++) {
        pushIfValid(casterPos.x + dx * step, casterPos.y + dy * step);
      }
      break;
    }
    case 'global':
      pushIfValid(casterPos.x, casterPos.y);
      break;
  }

  return coords;
}

export function getSkillCastableTiles(
  state: BattleState,
  caster: UnitState,
  skill: SkillDef,
): Coord[] {
  if (!isWeatherAllowedForSkill(state.weather, skill)) return [];
  const mpCost = getEffectiveSkillMpCost(state, caster, skill);
  if (caster.mp < mpCost) return [];

  if (skill.aoe_shape === 'global') {
    return [{ x: caster.x, y: caster.y }];
  }

  const coords: Coord[] = [];
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const dist = manhattanDistance({ x: caster.x, y: caster.y }, { x, y });
      if (dist < skill.min_range || dist > skill.max_range) continue;
      if (skill.aoe_shape === 'line6') {
        // Orthogonal direction only for 6-tile line
        if (x !== caster.x && y !== caster.y) continue;
      }
      if (!isTerrainAllowedForSkill(state, { x, y }, skill)) continue;
      coords.push({ x, y });
    }
  }
  return coords;
}

function calcMagicDamage(
  state: BattleState,
  caster: UnitState,
  target: UnitState,
  skill: SkillDef,
): { damage: number; hitRate: number; reducedByTreasure: boolean } {
  const casterEff = computeEffectiveCombatStats(state, caster);
  const targetEff = computeEffectiveCombatStats(state, target);
  const targetClass = state.data.classes.get(target.classId);

  const baseMagic = Math.max(
    1,
    Math.floor((casterEff.stats.spi - targetEff.stats.spi) / 3) + caster.level + 25,
  );

  const weatherMult =
    skill.element === 'water' && state.weather === 'storm' ? 1.15 : 1.0;
  const classMult = targetClass?.magic_damage_taken_mult ?? 1.0;
  const treasureReduceMult = getHookMult(state, target, 'on_damage_magic_reduce', 1.0);
  const reducedByTreasure =
    hasUnitHook(state, target, 'on_damage_magic_reduce') && treasureReduceMult < 1.0;

  const damage = Math.max(
    1,
    Math.floor(baseMagic * skill.power_ratio * weatherMult * classMult * treasureReduceMult),
  );

  let hitRate = skill.accuracy;
  if (!skill.always_hit) {
    const spiDelta = Math.floor((casterEff.stats.spi - targetEff.stats.spi) / 8);
    hitRate = Math.max(20, Math.min(100, skill.accuracy + spiDelta));
  }

  return { damage, hitRate, reducedByTreasure };
}

function calcHealAmount(state: BattleState, caster: UnitState, skill: SkillDef): number {
  const casterEff = computeEffectiveCombatStats(state, caster);
  return Math.max(20, Math.floor((casterEff.stats.spi * 0.4 + caster.level * 3 + 20) * skill.power_ratio));
}

export function previewSkill(
  state: BattleState,
  casterId: string,
  skillId: string,
  targetCoord: Coord,
): SkillPreview | null {
  const caster = state.units.find((u) => u.id === casterId && u.hp > 0);
  const skill = state.data.skills.get(skillId);
  if (!caster || !skill) return null;

  if (!isWeatherAllowedForSkill(state.weather, skill)) return null;
  const mpCost = getEffectiveSkillMpCost(state, caster, skill);
  if (caster.mp < mpCost) return null;

  const dist = manhattanDistance({ x: caster.x, y: caster.y }, targetCoord);
  if (skill.aoe_shape !== 'global') {
    if (dist < skill.min_range || dist > skill.max_range) return null;
    if (skill.aoe_shape === 'line6' && targetCoord.x !== caster.x && targetCoord.y !== caster.y) {
      return null;
    }
    if (!isTerrainAllowedForSkill(state, targetCoord, skill)) return null;
  }

  const affectedCoords = getSkillAoeCoords(
    { x: caster.x, y: caster.y },
    targetCoord,
    skill.aoe_shape,
    state.width,
    state.height,
  );

  const targets: SkillTargetPreview[] = [];

  for (const c of affectedCoords) {
    const u = getUnitAt(state, c);
    if (!u || u.hp <= 0) continue;

    if (skill.kind === 'damage') {
      if (u.faction === caster.faction) continue;
      if (!isTerrainAllowedForSkill(state, c, skill)) continue;
      const calc = calcMagicDamage(state, caster, u, skill);
      targets.push({
        targetId: u.id,
        expectedAmount: calc.damage,
        hitRate: calc.hitRate,
        reducedByTreasure: calc.reducedByTreasure,
      });
    } else if (skill.kind === 'heal') {
      if (u.faction !== caster.faction) continue;
      targets.push({
        targetId: u.id,
        expectedAmount: calcHealAmount(state, caster, skill),
        hitRate: 100,
        reducedByTreasure: false,
      });
    } else if (skill.kind === 'refresh') {
      if (u.faction !== caster.faction || u.id === caster.id || !u.acted) continue;
      targets.push({
        targetId: u.id,
        expectedAmount: 1,
        hitRate: 100,
        reducedByTreasure: false,
      });
    }
  }

  return {
    casterId,
    skillId,
    targetCoord,
    mpCost,
    affectedCoords,
    targets,
  };
}

export function executeSkill(
  state: BattleState,
  casterId: string,
  skillId: string,
  targetCoord: Coord,
  rng: Rng,
  desiredWeather?: WeatherType,
): BattleEvent[] {
  const preview = previewSkill(state, casterId, skillId, targetCoord);
  if (!preview) return [];

  const caster = state.units.find((u) => u.id === casterId)!;
  const skill = state.data.skills.get(skillId)!;

  // Require at least one valid target for non-weather skills
  if (skill.kind !== 'weather' && preview.targets.length === 0) {
    return [];
  }

  caster.mp = Math.max(0, caster.mp - preview.mpCost);
  const events: BattleEvent[] = [
    {
      type: 'skill_cast',
      casterId: caster.id,
      skillId: skill.id,
      element: skill.element,
      targetCoord,
      affectedCoords: preview.affectedCoords,
      mpSpent: preview.mpCost,
    },
  ];

  if (skill.kind === 'weather') {
    const nextWeather: WeatherType =
      desiredWeather ?? (state.weather === 'clear' ? 'storm' : 'clear');
    state.weather = nextWeather;
    events.push({
      type: 'weather_changed',
      weather: nextWeather,
      casterId: caster.id,
    });
  } else if (skill.kind === 'damage') {
    for (const tp of preview.targets) {
      const target = state.units.find((u) => u.id === tp.targetId);
      if (!target || target.hp <= 0) continue;
      const hit = skill.always_hit || rng.nextPercent() < tp.hitRate;
      if (!hit) {
        events.push({
          type: 'skill_hit',
          casterId: caster.id,
          targetId: target.id,
          skillId: skill.id,
          hit: false,
          damage: 0,
          targetHpAfter: target.hp,
        });
        continue;
      }
      target.hp = Math.max(0, target.hp - tp.expectedAmount);
      events.push({
        type: 'skill_hit',
        casterId: caster.id,
        targetId: target.id,
        skillId: skill.id,
        hit: true,
        damage: tp.expectedAmount,
        targetHpAfter: target.hp,
      });
      if (target.hp === 0) {
        events.push({ type: 'unit_defeated', unitId: target.id });
      }
    }
  } else if (skill.kind === 'heal') {
    for (const tp of preview.targets) {
      const target = state.units.find((u) => u.id === tp.targetId);
      if (!target || target.hp <= 0) continue;
      const before = target.hp;
      target.hp = Math.min(target.maxHp, target.hp + tp.expectedAmount);
      events.push({
        type: 'unit_healed',
        casterId: caster.id,
        targetId: target.id,
        skillId: skill.id,
        amount: target.hp - before,
        hpAfter: target.hp,
      });
    }
  } else if (skill.kind === 'refresh') {
    for (const tp of preview.targets) {
      const target = state.units.find((u) => u.id === tp.targetId);
      if (!target || target.hp <= 0) continue;
      target.acted = false;
      target.moved = false;
      events.push({
        type: 'unit_refreshed',
        casterId: caster.id,
        targetId: target.id,
        skillId: skill.id,
      });
    }
  }

  caster.acted = true;
  caster.moved = true;
  state.pendingMove = null;
  return events;
}
