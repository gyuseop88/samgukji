/**
 * 50% Trimmed-Mean Enemy Level Scaling (docs/combat-formula.md §5)
 *
 * Excludes highest & lowest extremes from deployed ally levels:
 * - 1..3 allies: 0 excluded each
 * - 4..7 allies: 1 excluded each
 * - 8..11 allies: 2 excluded each
 * - 12..15 allies: 3 excluded each
 * - 16+ allies: floor(N / 4) excluded each
 */
export function computeTrimmedMeanLevel(allyLevels: readonly number[]): number {
  if (allyLevels.length === 0) return 1;
  const sorted = [...allyLevels].sort((a, b) => a - b);
  const n = sorted.length;
  const trim = n < 4 ? 0 : Math.floor(n / 4);
  const slice = sorted.slice(trim, n - trim);
  if (slice.length === 0) {
    return Math.max(1, Math.round(sorted[Math.floor(n / 2)]));
  }
  const sum = slice.reduce((acc, v) => acc + v, 0);
  return Math.max(1, Math.round(sum / slice.length));
}

export function computeScaledEnemyLevel(
  allyLevels: readonly number[],
  levelOffset: number,
): number {
  const base = computeTrimmedMeanLevel(allyLevels);
  return Math.max(1, base + levelOffset);
}
