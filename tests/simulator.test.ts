import { describe, expect, it } from 'vitest';
import {
  buildStageWithCampaignRoster,
  createInitialCampaign,
  formatBalanceReportMarkdown,
  runMonteCarloBalanceSuite,
} from '../src/core';
import { loadAllCampaignStages, loadDefaultGameData } from '../src/core/data/loader';

describe('Phase 4 Headless Monte Carlo Balance Simulator', () => {
  it('runs AI-vs-AI Monte Carlo simulation across all 5 chapters and produces a valid report', () => {
    const data = loadDefaultGameData();
    const rawStages = loadAllCampaignStages();

    const camp = createInitialCampaign();
    const stages = rawStages.map((raw, idx) => {
      camp.roster.forEach((g) => {
        g.level = 5 + idx;
      });
      return buildStageWithCampaignRoster(raw, camp);
    });

    const reports = runMonteCarloBalanceSuite(stages, data, 15, 2026);
    expect(reports.length).toBe(5);
    for (const r of reports) {
      expect(r.runs).toBe(15);
      expect(r.avgTurns).toBeGreaterThan(0);
      expect(r.avgAllyDamage).toBeGreaterThan(0);
    }

    const md = formatBalanceReportMarkdown(reports);
    expect(md).toContain('제5장 낙양 황성 천하 통일전');
  }, 30000);
});
