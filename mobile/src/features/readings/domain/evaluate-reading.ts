import type { Category, ClinicalDefaults } from './clinical-data';
import type { Targets } from './reading';

// The finding set of heartbp-clinical-safety §2, written as the shared case table writes them.
export type Finding =
  | 'withinTarget'
  | 'severeRange'
  | `aboveTarget:${Measure}`
  | `belowTarget:${Measure}`
  | `guidelineCategory:${string}`;

export type Measure = 'systolic' | 'diastolic' | 'pulse';

export type ReadingValues = {
  systolicMmhg: number;
  diastolicMmhg: number;
  pulseBpm: number | null;
};
export type TargetLimits = Omit<Targets, 'id' | 'setBy' | 'effectiveFrom'>;

// One independent rule each (Strategy), the same rules as backend/internal/alerts.
type Rule = (reading: ReadingValues, targets: TargetLimits | null) => Finding | null;

const severeRange =
  (severe: ClinicalDefaults['severe']): Rule =>
  (r) =>
    r.systolicMmhg > severe.systolicAboveMmhg || r.diastolicMmhg > severe.diastolicAboveMmhg
      ? 'severeRange'
      : null;

// A value equal to a limit is within target.
const target =
  (
    measure: Measure,
    value: (r: ReadingValues) => number | null,
    limits: (t: TargetLimits) => [number | null, number | null],
  ): Rule =>
  (r, t) => {
    const v = value(r);
    if (t == null || v == null) return null;
    const [lower, upper] = limits(t);
    if (upper != null && v > upper) return `aboveTarget:${measure}`;
    if (lower != null && v < lower) return `belowTarget:${measure}`;
    return null;
  };

// Only while no targets are set. Rows run from the highest category down and match on systolic or
// diastolic, as the source table's "and/or" columns read.
const guidelineCategory =
  (rows: readonly Category[]): Rule =>
  (r, t) => {
    if (t != null) return null;
    const row = rows.find((c) => matches(c, r));
    return row == null ? null : `guidelineCategory:${row.name}`;
  };

function matches(c: Category, r: ReadingValues): boolean {
  const bounded =
    c.systolic_above_mmhg != null ||
    c.diastolic_above_mmhg != null ||
    c.systolic_at_least_mmhg != null ||
    c.diastolic_at_least_mmhg != null;
  return (
    !bounded ||
    (c.systolic_above_mmhg != null && r.systolicMmhg > c.systolic_above_mmhg) ||
    (c.diastolic_above_mmhg != null && r.diastolicMmhg > c.diastolic_above_mmhg) ||
    (c.systolic_at_least_mmhg != null && r.systolicMmhg >= c.systolic_at_least_mmhg) ||
    (c.diastolic_at_least_mmhg != null && r.diastolicMmhg >= c.diastolic_at_least_mmhg)
  );
}

export function rulesFrom(defaults: ClinicalDefaults): Rule[] {
  return [
    severeRange(defaults.severe),
    target(
      'systolic',
      (r) => r.systolicMmhg,
      (t) => [t.systolicLowerMmhg, t.systolicUpperMmhg],
    ),
    target(
      'diastolic',
      (r) => r.diastolicMmhg,
      (t) => [t.diastolicLowerMmhg, t.diastolicUpperMmhg],
    ),
    target(
      'pulse',
      (r) => r.pulseBpm,
      (t) => [t.pulseLowerBpm, t.pulseUpperBpm],
    ),
    guidelineCategory(defaults.categories),
  ];
}

export function evaluateReading(
  reading: ReadingValues,
  targets: TargetLimits | null,
  rules: readonly Rule[],
): Finding[] {
  const findings = rules.map((rule) => rule(reading, targets)).filter((f) => f != null);
  const offTarget = findings.some(
    (f) => f.startsWith('aboveTarget') || f.startsWith('belowTarget'),
  );
  if (targets != null && !offTarget) findings.push('withinTarget');
  return findings.sort();
}

export type ReadingStatus =
  | { kind: 'severe' }
  | { kind: 'above'; measures: Measure[] }
  | { kind: 'below'; measures: Measure[] }
  | { kind: 'within' }
  | { kind: 'category'; name: string };

// What one reading shows: the severe range first, then the target result, then the guideline category.
export function statusOf(findings: readonly Finding[]): ReadingStatus {
  if (findings.includes('severeRange')) return { kind: 'severe' };
  const above = measures(findings, 'aboveTarget:');
  if (above.length > 0) return { kind: 'above', measures: above };
  const below = measures(findings, 'belowTarget:');
  if (below.length > 0) return { kind: 'below', measures: below };
  const category = findings.find((f) => f.startsWith('guidelineCategory:'));
  if (category != null)
    return { kind: 'category', name: category.slice('guidelineCategory:'.length) };
  return { kind: 'within' };
}

function measures(findings: readonly Finding[], prefix: string): Measure[] {
  return findings.filter((f) => f.startsWith(prefix)).map((f) => f.slice(prefix.length) as Measure);
}
