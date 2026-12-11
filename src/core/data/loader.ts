import type { ClassDef, GameData, SkillDef, StageDef, TerrainDef, TreasureDef } from '../types';
import type { RSceneScript } from '../campaign/types';
import classesRaw from '../../../data/classes.json';
import terrainsRaw from '../../../data/terrains.json';
import skillsRaw from '../../../data/skills.json';
import treasuresRaw from '../../../data/treasures.json';
import testStageRaw from '../../../data/stages/test_12x12.json';
import ch01Raw from '../../../data/stages/ch01_border_gate.json';
import ch02Raw from '../../../data/stages/ch02_river_ambush.json';
import ch03Raw from '../../../data/stages/ch03_wasteland_citadel.json';
import ch04Raw from '../../../data/stages/ch04_canyon_ambush.json';
import ch05Raw from '../../../data/stages/ch05_imperial_capital.json';
import rscenesRaw from '../../../data/campaigns/rscenes.json';

export function buildGameData(
  classes: readonly ClassDef[],
  terrains: readonly TerrainDef[],
  skills: readonly SkillDef[] = [],
  treasures: readonly TreasureDef[] = [],
): GameData {
  return {
    classes: new Map(classes.map((c) => [c.id, c])),
    terrains: new Map(terrains.map((t) => [t.id, t])),
    skills: new Map(skills.map((s) => [s.id, s])),
    treasures: new Map(treasures.map((t) => [t.id, t])),
  };
}

export function loadDefaultGameData(): GameData {
  return buildGameData(
    classesRaw as unknown as ClassDef[],
    terrainsRaw as unknown as TerrainDef[],
    skillsRaw as unknown as SkillDef[],
    treasuresRaw as unknown as TreasureDef[],
  );
}

export function loadTestStage(): StageDef {
  return testStageRaw as unknown as StageDef;
}

const CAMPAIGN_STAGES: readonly StageDef[] = [
  ch01Raw as unknown as StageDef,
  ch02Raw as unknown as StageDef,
  ch03Raw as unknown as StageDef,
  ch04Raw as unknown as StageDef,
  ch05Raw as unknown as StageDef,
];

export function loadCampaignStage(chapterIndex: number): StageDef {
  const clamped = Math.max(0, Math.min(CAMPAIGN_STAGES.length - 1, chapterIndex));
  return CAMPAIGN_STAGES[clamped];
}

export function loadAllCampaignStages(): readonly StageDef[] {
  return CAMPAIGN_STAGES;
}

export function loadRSceneScript(chapterIndex: number): RSceneScript | undefined {
  const scripts = rscenesRaw as unknown as RSceneScript[];
  return scripts.find((s) => s.chapterIndex === chapterIndex);
}
