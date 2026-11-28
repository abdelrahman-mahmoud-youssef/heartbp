import cases from '../../../../../backend/internal/alerts/testdata/evaluation_cases.json';
import data from '../../../../assets/clinical/default_categories.json';
import { clinicalDefaults } from './clinical-data';
import { evaluateReading, rulesFrom, statusOf, type TargetLimits } from './evaluate-reading';

const rules = rulesFrom(clinicalDefaults);

type CaseTargets = {
  systolic_upper_mmhg: number;
  systolic_lower_mmhg?: number;
  diastolic_upper_mmhg: number;
  diastolic_lower_mmhg?: number;
  pulse_lower_bpm?: number;
  pulse_upper_bpm?: number;
};

const limits = (t: CaseTargets | null): TargetLimits | null =>
  t == null
    ? null
    : {
        systolicUpperMmhg: t.systolic_upper_mmhg,
        systolicLowerMmhg: t.systolic_lower_mmhg ?? null,
        diastolicUpperMmhg: t.diastolic_upper_mmhg,
        diastolicLowerMmhg: t.diastolic_lower_mmhg ?? null,
        pulseLowerBpm: t.pulse_lower_bpm ?? null,
        pulseUpperBpm: t.pulse_upper_bpm ?? null,
      };

describe('the shared evaluation case table (heartbp-clinical-safety §10)', () => {
  test('has cases', () => {
    expect(cases.cases.length).toBeGreaterThan(10);
  });

  test.each(cases.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const reading = {
      systolicMmhg: c.reading.systolic_mmhg,
      diastolicMmhg: c.reading.diastolic_mmhg,
      pulseBpm: 'pulse_bpm' in c.reading ? (c.reading.pulse_bpm as number) : null,
    };
    expect(evaluateReading(reading, limits(c.targets as CaseTargets | null), rules)).toEqual(
      c.findings,
    );
  });
});

test('every number the rules use comes from the data file, all pending clinical review', () => {
  expect(clinicalDefaults.severe.systolicAboveMmhg).toBe(data.severe_range.systolic_above_mmhg);
  expect(clinicalDefaults.severe.diastolicAboveMmhg).toBe(data.severe_range.diastolic_above_mmhg);
  for (const section of [data.categories, data.severe_range, data.plausibility, data.trend]) {
    expect(section.clinical_review_status).toBe('pending');
    expect(section.source.length).toBeGreaterThan(0);
  }
  for (const flag of data.red_flags) {
    expect(flag.clinical_review_status).toBe('pending');
    expect(flag.source.length).toBeGreaterThan(0);
  }
});

describe('the status one reading shows', () => {
  const targets: TargetLimits = {
    systolicUpperMmhg: 130,
    systolicLowerMmhg: 100,
    diastolicUpperMmhg: 80,
    diastolicLowerMmhg: 60,
    pulseLowerBpm: null,
    pulseUpperBpm: null,
  };
  const status = (s: number, d: number, t: TargetLimits | null = targets) =>
    statusOf(evaluateReading({ systolicMmhg: s, diastolicMmhg: d, pulseBpm: null }, t, rules));

  test.each([
    ['within', 125, 78, { kind: 'within' }],
    ['above on one measure', 135, 78, { kind: 'above', measures: ['systolic'] }],
    ['above on both measures', 135, 85, { kind: 'above', measures: ['diastolic', 'systolic'] }],
    ['below', 95, 70, { kind: 'below', measures: ['systolic'] }],
    ['the severe range outranks the target result', 190, 85, { kind: 'severe' }],
  ])('%s', (_, s, d, expected) => {
    expect(status(s, d)).toEqual(expected);
  });

  test('with no targets the reading is placed in a general category, never judged against a target', () => {
    expect(status(118, 76, null)).toEqual({ kind: 'category', name: 'normal' });
    expect(status(135, 76, null)).toEqual({ kind: 'category', name: 'stage1' });
    expect(status(150, 95, null)).toEqual({ kind: 'category', name: 'stage2' });
    expect(status(181, 95, null)).toEqual({ kind: 'severe' });
  });
});
