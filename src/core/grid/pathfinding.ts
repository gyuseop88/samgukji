import type { BattleState, Coord, Faction, ReachableNode, UnitState } from '../types';
import { getTreasureStatBonuses, getUnitAttackPattern, hasUnitHook } from '../combat/hooks';
import { coordKey, getAttackableCoords, isInBounds } from './range';

const ORTHOGONAL_DIRS: readonly Coord[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
];

export function getUnitAt(state: BattleState, c: Coord): UnitState | undefined {
  return state.units.find((u) => u.hp > 0 && u.x === c.x && u.y === c.y);
}

export function isAdjacentToEnemy(
  state: BattleState,
  c: Coord,
  myFaction: Faction,
): boolean {
  for (const d of ORTHOGONAL_DIRS) {
    const nx = c.x + d.x;
    const ny = c.y + d.y;
    if (!isInBounds({ x: nx, y: ny }, state.width, state.height)) continue;
    const occupant = getUnitAt(state, { x: nx, y: ny });
    if (occupant && occupant.faction !== myFaction) {
      return true;
    }
  }
  return false;
}

export function getUnitMoveStat(state: BattleState, unit: UnitState): number {
  const classDef = state.data.classes.get(unit.classId);
  if (!classDef) return 0;
  const bonus = getTreasureStatBonuses(state, unit);
  return classDef.move + bonus.move;
}

/**
 * Dijkstra / weighted BFS flood-fill with integrated ZOC and treasure move hooks.
 */
export function computeReachableTiles(
  state: BattleState,
  unitId: string,
): Map<string, ReachableNode> {
  const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
  const result = new Map<string, ReachableNode>();
  if (!unit) return result;

  const classDef = state.data.classes.get(unit.classId);
  if (!classDef) return result;

  const maxMove = getUnitMoveStat(state, unit);
  const ignoresZoc = hasUnitHook(state, unit, 'on_move_ignore_zoc');

  const startCoord: Coord = { x: unit.x, y: unit.y };
  const startNode: ReachableNode = {
    coord: startCoord,
    cost: 0,
    remainingMove: maxMove,
    prev: null,
    canStop: true,
    stoppedByZoc: false,
  };
  result.set(coordKey(startCoord), startNode);

  const frontier: ReachableNode[] = [startNode];

  while (frontier.length > 0) {
    frontier.sort((a, b) => b.remainingMove - a.remainingMove);
    const current = frontier.shift()!;

    const recorded = result.get(coordKey(current.coord));
    if (!recorded || recorded.remainingMove > current.remainingMove) {
      continue;
    }

    if (current.remainingMove <= 0) {
      continue;
    }

    for (const d of ORTHOGONAL_DIRS) {
      const nextCoord: Coord = { x: current.coord.x + d.x, y: current.coord.y + d.y };
      if (!isInBounds(nextCoord, state.width, state.height)) continue;

      const terrainId = state.tiles[nextCoord.y]?.[nextCoord.x];
      const terrain = terrainId ? state.data.terrains.get(terrainId) : undefined;
      if (!terrain || !terrain.passable) continue;

      const moveCost = terrain.move_costs[classDef.move_cost_group] ?? 1;
      if (moveCost > current.remainingMove) continue;

      const occupant = getUnitAt(state, nextCoord);
      if (occupant && occupant.faction !== unit.faction) {
        continue;
      }

      let nextRemaining = current.remainingMove - moveCost;
      let stoppedByZoc = false;

      if (!ignoresZoc && isAdjacentToEnemy(state, nextCoord, unit.faction)) {
        nextRemaining = 0;
        stoppedByZoc = true;
      }

      const nextCost = current.cost + moveCost;
      const canStop = !occupant || occupant.id === unit.id;
      const key = coordKey(nextCoord);
      const existing = result.get(key);

      const isBetter =
        !existing ||
        nextRemaining > existing.remainingMove ||
        (nextRemaining === existing.remainingMove && nextCost < existing.cost);

      if (isBetter) {
        const nextNode: ReachableNode = {
          coord: nextCoord,
          cost: nextCost,
          remainingMove: nextRemaining,
          prev: current.coord,
          canStop,
          stoppedByZoc,
        };
        result.set(key, nextNode);
        if (nextRemaining > 0) {
          frontier.push(nextNode);
        }
      }
    }
  }

  return result;
}

export function reconstructPath(
  reachable: Map<string, ReachableNode>,
  target: Coord,
): Coord[] {
  const targetNode = reachable.get(coordKey(target));
  if (!targetNode) return [];

  const path: Coord[] = [];
  let cursor: ReachableNode | undefined = targetNode;
  while (cursor) {
    path.push(cursor.coord);
    cursor = cursor.prev ? reachable.get(coordKey(cursor.prev)) : undefined;
  }
  path.reverse();
  return path;
}

export function computeFactionThreatCoords(
  state: BattleState,
  faction: Faction,
): Set<string> {
  const threatened = new Set<string>();

  for (const unit of state.units) {
    if (unit.hp <= 0 || unit.faction !== faction) continue;
    const pattern = getUnitAttackPattern(state, unit);

    const reachable = computeReachableTiles(state, unit.id);
    for (const node of reachable.values()) {
      if (!node.canStop) continue;
      const atkCoords = getAttackableCoords(
        node.coord,
        pattern,
        state.width,
        state.height,
      );
      for (const c of atkCoords) {
        threatened.add(coordKey(c));
      }
    }
  }

  return threatened;
}
