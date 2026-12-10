import cases from '../../../../../backend/internal/assistant/testdata/parity_cases.json';
import { clinicalDefaults } from '@/features/readings/domain/clinical-data';
import type { Average } from '@/features/readings/domain/summary';

import { readingInsights, type Insight } from './insights';

const snake = (a: Average) => ({
  systolic_mmhg: a.systolicMmhg,
  diastolic_mmhg: a.diastolicMmhg,
  count: a.count,
});

function wire(insight: Insight) {
  switch (insight.kind) {
    case 'timeOfDay':
      return {
        kind: insight.kind,
        higher: insight.higher,
        morning: snake(insight.morning),
        evening: snake(insight.evening),
      };
    case 'weekend':
      return {
        kind: insight.kind,
        higher: insight.higher,
        weekend: snake(insight.weekend),
        weekdays: snake(insight.weekdays),
      };
    case 'afterMissedDose':
      return {
        kind: insight.kind,
        after_missed: snake(insight.afterMissed),
        after_taken: snake(insight.afterTaken),
      };
    case 'trend':
      return {
        kind: insight.kind,
        direction: insight.direction,
        earlier: snake(insight.earlier),
        later: snake(insight.later),
      };
  }
}

test('the shared vectors exist', () => {
  expect(cases.insights.length).toBeGreaterThan(0);
});

test.each(cases.insights.map((c) => [c.name, c] as const))(
  'insights match the Go port: %s',
  (_, c) => {
    const got = readingInsights(
      c.readings.map((r) => ({
        systolicMmhg: r.systolic_mmhg,
        diastolicMmhg: r.diastolic_mmhg,
        measuredAt: new Date(r.measured_at),
      })),
      c.doses.map((d) => ({ scheduledLocal: d.scheduled_local, status: d.status as 'taken' })),
      new Date(c.now),
      clinicalDefaults.insights,
    );
    expect(got.map(wire)).toEqual(c.expected);
  },
);
