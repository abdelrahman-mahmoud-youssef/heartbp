const STEP = 10;

// Whole steps of 10 mmHg around the data and the target line, so the axis labels stay round.
export function chartScale(values: readonly number[]): { low: number; high: number } {
  const low = Math.floor((Math.min(...values) - STEP) / STEP) * STEP;
  const high = Math.ceil((Math.max(...values) + STEP) / STEP) * STEP;
  return { low: Math.max(0, low), high };
}

export function fraction(value: number, { low, high }: { low: number; high: number }): number {
  return Math.min(1, Math.max(0, (value - low) / (high - low)));
}
