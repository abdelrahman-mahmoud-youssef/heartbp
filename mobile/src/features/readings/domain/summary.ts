import type { ClinicalDefaults } from './clinical-data';
import type { Finding } from './evaluate-reading';

const DAY_MS = 24 * 60 * 60_000;

export type Average = { systolicMmhg: number; diastolicMmhg: number; count: number };

type Dated = { measuredAt: Date };

// Round half away from zero, the one rounding rule for mmHg and bpm (heartbp-clinical-safety §6).
export const roundMeasure = (v: number) => Math.sign(v) * Math.round(Math.abs(v));

const within = <T extends Dated>(readings: readonly T[], now: Date, days: number) => {
  const from = now.getTime() - days * DAY_MS;
  return readings.filter((r) => r.measuredAt.getTime() >= from && r.measuredAt <= now);
};

export function averageSince(
  readings: readonly (Dated & { systolicMmhg: number; diastolicMmhg: number })[],
  now: Date,
  days: number,
): Average | null {
  const recent = within(readings, now, days);
  if (recent.length === 0) return null;
  const mean = (pick: (r: (typeof recent)[number]) => number) =>
    roundMeasure(recent.reduce((total, r) => total + pick(r), 0) / recent.length);
  return {
    systolicMmhg: mean((r) => r.systolicMmhg),
    diastolicMmhg: mean((r) => r.diastolicMmhg),
    count: recent.length,
  };
}

// Pending clinical review: the window, the count and the categories are the data file's trend
// section, which has no published source.
export function showsTrend(
  readings: readonly (Dated & { findings: readonly Finding[] })[],
  now: Date,
  trend: ClinicalDefaults['trend'],
): boolean {
  const counted = within(readings, now, trend.windowDays).filter((r) =>
    r.findings.some(
      (f) =>
        f.startsWith('aboveTarget:') ||
        trend.categoriesWithoutTargets.some((c) => f === `guidelineCategory:${c}`),
    ),
  );
  return counted.length >= trend.minReadings;
}
