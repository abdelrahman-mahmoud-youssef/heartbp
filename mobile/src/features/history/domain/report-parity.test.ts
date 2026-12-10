import cases from '../../../../../backend/internal/assistant/testdata/parity_cases.json';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';
import { evaluateReading, rulesFrom, statusOf } from '@/features/readings/domain/evaluate-reading';

import { summarizeReport, type ReportPeriod, type ReportReading } from './report';

const rules = rulesFrom(clinicalDefaults);

type CaseTargets = (typeof cases.summaries)[number]['targets'];

const limits = (t: CaseTargets) =>
  t == null
    ? null
    : {
        systolicUpperMmhg: t.systolic_upper_mmhg,
        systolicLowerMmhg: null,
        diastolicUpperMmhg: t.diastolic_upper_mmhg,
        diastolicLowerMmhg: null,
        pulseLowerBpm: t.pulse_lower_bpm,
        pulseUpperBpm: t.pulse_upper_bpm,
      };

const one = (r: ReportReading | null) =>
  r == null
    ? null
    : {
        systolic_mmhg: r.systolicMmhg,
        diastolic_mmhg: r.diastolicMmhg,
        measured_at: r.measuredAt.toISOString().replace('.000Z', 'Z'),
      };

test('the shared vectors exist', () => {
  expect(cases.summaries.length).toBeGreaterThan(0);
});

test.each(cases.summaries.map((c) => [c.name, c] as const))(
  'the report summary matches the Go port: %s',
  (_, c) => {
    const targets = limits(c.targets);
    const readings = c.readings.map((r) => {
      const values = {
        systolicMmhg: r.systolic_mmhg,
        diastolicMmhg: r.diastolic_mmhg,
        pulseBpm: ('pulse_bpm' in r ? r.pulse_bpm : null) ?? null,
      };
      return {
        ...values,
        measuredAt: new Date(r.measured_at),
        note: null,
        status: statusOf(evaluateReading(values, targets, rules)),
      };
    });
    const s = summarizeReport({
      readings,
      targets: targets == null ? null : { ...targets, setBy: 'patient' },
      medications: [],
      schedules: [],
      doses: [],
      today: c.today,
      days: c.days as ReportPeriod,
    });
    expect({
      from: s.from,
      to: s.to,
      count: s.readings.length,
      average:
        s.average == null
          ? null
          : {
              systolic_mmhg: s.average.systolicMmhg,
              diastolic_mmhg: s.average.diastolicMmhg,
              count: s.average.count,
            },
      average_pulse_bpm: s.averagePulseBpm,
      highest: one(s.highest),
      lowest: one(s.lowest),
      results: s.results,
    }).toEqual(c.expected);
  },
);
