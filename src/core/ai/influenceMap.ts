import type { BattleState, Faction, UnitState } from '../types';
import { computeFactionThreatCoords } from '../grid/pathfinding';
import { coordKey, manhattanDistance } from '../grid/range';
import { getTerrainAt, getTerrainModifier } from '../combat/stats';

export interface InfluenceMaps {
  /** Number of enemy threats / estimated danger weight at each tile key. */
  readonly threatMap: ReadonlyMap<string, number>;
  /** Density of opposing units near each tile (for AoE magic scoring). */
  readonly clusterMap: ReadonlyMap<string, number>;
  /** Terrain value score for a given unit class. */
  getTerrainValue(unit: UnitState, x: number, y: number): number;
}

export function computeInfluenceMaps(
  state: BattleState,
  aiFaction: Faction,
): InfluenceMaps {
  const opponentFaction: Faction = aiFaction === 'enemy' ? 'ally' : 'enemy';
  const opponentUnits = state.units.filter((u) => u.hp > 0 && u.faction === opponentFaction);

  const threatMap = new Map<string, number>();
  const threatCoords = computeFactionThreatCoords(state, opponentFaction);
  for (const key of threatCoords) {
    threatMap.set(key, 1.0);
  }

  // Add proximity threat gradient around living opponents
  const clusterMap = new Map<string, number>();
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      let cluster = 0;
      let danger = threatMap.get(coordKey({ x, y })) ?? 0;
      for (const opp of opponentUnits) {
        const d = manhattanDistance({ x, y }, { x: opp.x, y: opp.y });
        if (d <= 1) cluster += 1.0;
        else if (d === 2) cluster += 0.4;
        if (d <= 2) danger += 0.25;
      }
      if (cluster > 0) clusterMap.set(coordKey({ x, y }), cluster);
      if (danger > 0) threatMap.set(coordKey({ x, y }), danger);
    }
  }

  return {
    threatMap,
    clusterMap,
    getTerrainValue(unit: UnitState, x: number, y: number): number {
      const cls = state.data.classes.get(unit.classId);
      if (!cls) return 0;
      const terrain = getTerrainAt(state, x, y);
      if (!terrain) return 0;
      const mod = getTerrainModifier(terrain, cls);
      const regenBonus = terrain.hp_regen_rate > 0 ? 0.35 : 0;
      return (mod - 1.0) * 100 + regenBonus * 40;
    },
  };
}
