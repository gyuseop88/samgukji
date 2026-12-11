import { describe, expect, it } from 'vitest';
import {
  attackWithUnit,
  createBattleState,
  createRng,
  endFactionTurn,
  moveUnit,
  runSimpleEnemyTurn,
  undoMove,
  waitUnit,
  type StageDef,
} from '../src/core';
import { loadDefaultGameData } from '../src/core/data/loader';

function makeSmallStage(): StageDef {
  const tiles = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => 'plain'));
  tiles[1][1] = 'fortress';
  return {
    id: 'test_turn',
    name: '턴 테스트',
    width: 6,
    height: 6,
    turn_limit: 10,
    tiles,
    units: [
      {
        id: 'ally_1',
        name: '주인공',
        faction: 'ally',
        class_id: 'warlord',
        level: 5,
        x: 1,
        y: 4,
        is_leader: true,
        base_stats: { str: 90, int: 80, ldr: 90, agi: 85, lck: 85 },
      },
      {
        id: 'enemy_1',
        name: '적장',
        faction: 'enemy',
        class_id: 'infantry',
        level: 5,
        x: 1,
        y: 1,
        is_leader: true,
        base_stats: { str: 70, int: 50, ldr: 70, agi: 60, lck: 60 },
      },
    ],
  };
}

describe('Turn State Machine, Undo & Outcome', () => {
  const data = loadDefaultGameData();

  it('restores unit position and moved state cleanly on undoMove', () => {
    const state = createBattleState(makeSmallStage(), data);
    const moveEvents = moveUnit(state, 'ally_1', { x: 2, y: 4 });
    expect(moveEvents.length).toBe(1);
    expect(state.units[0].x).toBe(2);
    expect(state.units[0].moved).toBe(true);

    const undoEvents = undoMove(state);
    expect(undoEvents.length).toBe(1);
    expect(state.units[0].x).toBe(1);
    expect(state.units[0].y).toBe(4);
    expect(state.units[0].moved).toBe(false);
    expect(state.pendingMove).toBeNull();
  });

  it('auto-ends ally turn when all allies finish acting, runs enemy turn, and increments turn', () => {
    const state = createBattleState(makeSmallStage(), data);
    expect(state.turn).toBe(1);
    expect(state.activeFaction).toBe('ally');

    // Damage enemy on fortress to also verify turn-start 20% regen
    state.units[1].hp = 50;

    const events = waitUnit(state, 'ally_1');
    expect(state.activeFaction).toBe('enemy');
    expect(events.some((e) => e.type === 'turn_changed' && e.activeFaction === 'enemy')).toBe(true);
    expect(events.some((e) => e.type === 'terrain_regen' && e.unitId === 'enemy_1')).toBe(true);
    expect(state.units[1].hp).toBeGreaterThan(50);

    // Run enemy turn -> returns control to ally on turn 2
    runSimpleEnemyTurn(state, createRng(123));
    expect(state.activeFaction).toBe('ally');
    expect(state.turn).toBe(2);
    expect(state.units[0].acted).toBe(false);
  });

  it('declares victory when last enemy is defeated', () => {
    const state = createBattleState(makeSmallStage(), data);
    // Move ally adjacent and weaken enemy to 1 HP
    state.units[0].x = 1;
    state.units[0].y = 2;
    state.units[1].hp = 1;

    const events = attackWithUnit(state, 'ally_1', 'enemy_1', createRng(1));
    expect(state.outcome).toBe('victory');
    expect(events.some((e) => e.type === 'battle_ended' && e.outcome === 'victory')).toBe(true);
  });

  it('declares defeat when turn exceeds turnLimit', () => {
    const state = createBattleState(makeSmallStage(), data);
    state.turn = 10;
    endFactionTurn(state); // -> enemy turn 10
    const events = endFactionTurn(state); // -> ally turn 11 (> 10)
    expect(state.outcome).toBe('defeat');
    expect(events.some((e) => e.type === 'battle_ended' && e.outcome === 'defeat')).toBe(true);
  });
});
